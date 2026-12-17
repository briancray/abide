// 16.129 — A `multipart/form-data` BODY READ AS IT ARRIVES, each file part written to a temporary
// file and handed on as a `File` read from there, so an upload of gigabytes holds a chunk in memory
// rather than itself. `request.formData()` reads the whole body first, which is the one thing this
// is for not doing. A text part is a form's field or a call's args (16.127), and is held as text.
//
// 16.130 — EACH FILE IS REMOVED WHEN THE REQUEST'S SCOPE ENDS: registered as it is opened, so a body
// refused halfway (a ceiling, a malformed part) leaves nothing behind either.
//
// 16.55 — the ceiling is counted chunk by chunk, as `bodyWithin` counts it.

import type { Failed } from '#shared/Failed.ts'
import { randomToken } from '#shared/randomToken.ts'
import { refuse } from '#shared/refuse.ts'
import { withoutTrailingSlash } from '#shared/withoutTrailingSlash.ts'

import { overCeiling } from './overCeiling.ts'
import { currentRequestScope } from './requestScope.ts'

/** The longest a part's headers may run before the body is refused as malformed. */
const LONGEST_HEADERS = 16 * 1024

const CRLF = Buffer.from('\r\n')
const HEADERS_END = Buffer.from('\r\n\r\n')
const CLOSE = Buffer.from('--')

/**
 * `request`'s `multipart/form-data` body as a `FormData`, each file part a `File` read from a
 * temporary file, or a refusal: 413 past `ceiling`, 400 where it is not a form.
 */
export async function spooledForm(
    request: Request,
    boundary: string,
    ceiling: number,
): Promise<FormData | Failed<'HttpError', undefined>> {
    const form = new FormData()
    // The body's first delimiter has no CRLF before it, so one is laid in front and every
    // delimiter is the same `\r\n--boundary`.
    const delimiter = Buffer.from(`\r\n--${boundary}`)
    let held: Buffer = CRLF
    let state: 'preamble' | 'delimited' | 'headers' | 'body' | 'done' =
        'preamble'
    let part: Part | undefined
    let size = 0
    if (request.body === null) return malformed()
    for await (const chunk of request.body) {
        size += chunk.byteLength
        // Leaving the loop cancels the stream, so the rest is never read.
        if (size > ceiling) {
            await part?.sink?.end()
            return overCeiling(ceiling)
        }
        // A view of the chunk where nothing is held over, rather than a copy of every one.
        held =
            held.length === 0
                ? Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
                : Buffer.concat([held, chunk])
        for (;;) {
            if (state === 'preamble') {
                const at = held.indexOf(delimiter)
                if (at === -1) {
                    held = held.subarray(
                        Math.max(0, held.length - delimiter.length + 1),
                    )
                    break
                }
                held = held.subarray(at + delimiter.length)
                state = 'delimited'
            } else if (state === 'delimited') {
                if (held.length < 2) break
                if (held.subarray(0, 2).equals(CLOSE)) {
                    state = 'done'
                    held = held.subarray(held.length)
                    break
                }
                if (!held.subarray(0, 2).equals(CRLF)) return malformed()
                held = held.subarray(2)
                state = 'headers'
            } else if (state === 'headers') {
                const at = held.indexOf(HEADERS_END)
                if (at === -1) {
                    if (held.length > LONGEST_HEADERS) return malformed()
                    break
                }
                part = partOf(held.subarray(0, at).toString('utf8'))
                if (part === undefined) return malformed()
                held = held.subarray(at + HEADERS_END.length)
                state = 'body'
            } else if (state === 'body') {
                const current = part as Part
                const at = held.indexOf(delimiter)
                if (at === -1) {
                    // Everything but what could be the start of a delimiter split across chunks.
                    const safe = held.length - delimiter.length + 1
                    if (safe > 0) {
                        write(current, held.subarray(0, safe))
                        held = held.subarray(safe)
                    }
                    break
                }
                write(current, held.subarray(0, at))
                await finish(current, form)
                part = undefined
                held = held.subarray(at + delimiter.length)
                state = 'delimited'
            } else break
        }
    }
    if (state !== 'done') {
        await part?.sink?.end()
        return malformed()
    }
    return form
}

/** One part being read: its name, and where its bytes go — a file for a file part, text otherwise. */
type Part = {
    name: string
    filename: string | undefined
    type: string
    path: string | undefined
    sink: Bun.FileSink | undefined
    text: string
    decoder: TextDecoder | undefined
}

/** The part a header block opens, or `undefined` where it names no `form-data` field. */
function partOf(headers: string): Part | undefined {
    let disposition: string | undefined
    let type = ''
    for (const line of headers.split('\r\n')) {
        const colon = line.indexOf(':')
        if (colon === -1) continue
        const header = line.slice(0, colon).trim().toLowerCase()
        const value = line.slice(colon + 1).trim()
        if (header === 'content-disposition') disposition = value
        else if (header === 'content-type') type = value
    }
    if (disposition === undefined) return undefined
    const name = parameterOf(disposition, 'name')
    if (name === undefined) return undefined
    const filename = parameterOf(disposition, 'filename')
    if (filename === undefined)
        return {
            name,
            filename,
            type,
            path: undefined,
            sink: undefined,
            text: '',
            decoder: new TextDecoder(),
        }
    const path = `${withoutTrailingSlash(Bun.env.TMPDIR ?? '/tmp')}/abide-upload-${randomToken(16, 'hex')}`
    // 16.130 — filed before a byte is written, so every way out of the request removes it.
    currentRequestScope()?.stops.push(() => {
        void Bun.file(path)
            .delete()
            .catch(() => {})
    })
    return {
        name,
        filename,
        type,
        path,
        sink: Bun.file(path).writer({ highWaterMark: 1024 * 1024 }),
        text: '',
        decoder: undefined,
    }
}

/**
 * A `Content-Disposition` parameter, quoted as a browser writes it: `"`, CR and LF percent-encoded
 * (HTML's multipart/form-data encoding), which this reverses and nothing else.
 */
function parameterOf(
    disposition: string,
    parameter: string,
): string | undefined {
    const found = new RegExp(`(?:^|;)\\s*${parameter}="([^"]*)"`, 'i').exec(
        disposition,
    )
    if (found === null) return undefined
    return (found[1] as string).replace(/%(22|0D|0A)/gi, (escaped) =>
        decodeURIComponent(escaped),
    )
}

function write(part: Part, bytes: Uint8Array): void {
    if (bytes.length === 0) return
    if (part.sink !== undefined) part.sink.write(bytes)
    else
        part.text += (part.decoder as TextDecoder).decode(bytes, {
            stream: true,
        })
}

async function finish(part: Part, form: FormData): Promise<void> {
    if (part.sink === undefined) {
        form.append(
            part.name,
            part.text + (part.decoder as TextDecoder).decode(),
        )
        return
    }
    await part.sink.end()
    form.append(
        part.name,
        new File([Bun.file(part.path as string)], part.filename as string, {
            type: part.type,
        }),
    )
}

function malformed(): Failed<'HttpError', undefined> {
    return refuse(400, 'The request body is not a form.')
}
