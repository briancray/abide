// 11.88, 16.126 TO 16.133, 19.33 AND 19.34 — A `Blob` IS AN ARG: sent as a form, read as it
// arrives onto disk, handed over as a `File`, keyed by which one it is, and kept off every surface
// that cannot carry one.

import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs' // bun has no sync mkdtemp/readdir/rm of its own

import { spooledForm } from '#server/spooledForm.ts'
import { ARGS_PART } from '#shared/ARGS_PART.ts'
import { canonicalKey } from '#shared/reactive/argsContract.ts'
import { rpcRequest } from '#shared/rpcRequest.ts'
import { validateJson } from '#shared/validateJson.ts'

import {
    appFixture,
    buildApp,
    builtHandlers,
    rpcFiles,
    serveApp,
} from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const HANDLERS = `import { readdirSync } from 'node:fs'

import { rpc } from '@abide/abide/server'

const spooled = () => readdirSync(Bun.env.TMPDIR as string).filter((name) => name.startsWith('abide-upload-')).length

export const keep = rpc.POST(async ({ name, archive }: { name: string; archive: File }) => ({
    name,
    file: archive.name,
    type: archive.type,
    text: await archive.text(),
    isFile: archive instanceof File,
    spooled: spooled(),
}))

export const many = rpc.POST(async ({ files }: { files: File[] }) => files.map((file) => file.name))

export const noted = rpc.POST(async ({ note, attachment }: { note: string; attachment?: File }) => ({
    note,
    attached: attachment === undefined ? null : attachment.name,
}))

export const capped = rpc.POST(async ({ archive }: { archive: File }) => archive.size, { maxBodySize: 1024 })
`

const RPC = '/files'
const SPOOL = mkdtempSync(`${Bun.env.TMPDIR ?? '/tmp'}/abide-spool-`)
let base = ''
let stop = (): void => {}

beforeAll(async () => {
    ;({ base, stop } = await serveApp(
        { 'index.abide': '<main>home</main>', ...rpcFiles('files', HANDLERS) },
        { ...process.env, TMPDIR: SPOOL },
    ))
})

afterAll(() => {
    stop()
    removeTemporaryModules()
    rmSync(SPOOL, { recursive: true, force: true })
})

/** The upload files still in the app's temporary directory, once its removals have had a moment. */
async function spooledAfter(): Promise<number> {
    for (let tries = 0; tries < 50; tries += 1) {
        const left = readdirSync(SPOOL).filter((name) =>
            name.startsWith('abide-upload-'),
        ).length
        if (left === 0) return 0
        await Bun.sleep(20)
    }
    return readdirSync(SPOOL).length
}

// 16.126, 16.127, 16.129, 16.130 — THE CALL GOES AS A FORM, ARRIVES AS A `File` THE HANDLER READS FROM
// DISK, AND THE DISK IS CLEARED ONCE IT IS ANSWERED. THE REVERT: drop the `stops.push` in
// `spooledForm`'s `partOf`; the upload is still on disk after the answer (1 left, not 0).
test('a call whose args hold a File hands the handler one, spooled while it runs and removed once answered — 16.126, 16.127, 16.129, 16.130', async () => {
    const request = rpcRequest('POST', `${RPC}/keep`, {
        name: 'library',
        archive: new File(['hello'], 'library.sqlite', {
            type: 'application/x-sqlite3',
        }),
    })
    expect(request.body).toBeInstanceOf(FormData)
    const answer = await Bun.fetch(`${base}${request.url}`, request.init)
    expect(await answer.json()).toEqual({
        name: 'library',
        file: 'library.sqlite',
        type: 'application/x-sqlite3',
        text: 'hello',
        isFile: true,
        spooled: 1,
    })
    expect(await spooledAfter()).toBe(0)
})

test('a File anywhere in the args is laid back where it stood — 16.126, 16.127', async () => {
    const request = rpcRequest('POST', `${RPC}/many`, {
        files: [new File(['a'], 'a.txt'), new File(['b'], 'résumé.txt')],
    })
    const answer = await Bun.fetch(`${base}${request.url}`, request.init)
    expect(await answer.json()).toEqual(['a.txt', 'résumé.txt'])
})

// 16.127 — A PART MAY ONLY FILL THE HOLE A FILE LEFT. THE REVERT: drop the `!== null` test in
// `argsOfParts`; the part replaces the name the args gave, and `/name` reaches validation, 422.
test('a part naming a place the args did not leave for a file is refused 400 — 16.127', async () => {
    const send = async (pointer: string) => {
        const form = new FormData()
        form.set(ARGS_PART, JSON.stringify({ name: 'library', archive: null }))
        form.set(pointer, new File(['x'], 'x.bin'))
        return (
            await Bun.fetch(`${base}${RPC}/keep`, {
                method: 'POST',
                body: form,
            })
        ).status
    }
    expect(await send('/name')).toBe(400)
    expect(await send('/nowhere/at/all')).toBe(400)
    expect(await send('/archive')).toBe(200)
})

// 16.128, 16.133 — A FORM POSTED WITH NO SCRIPT carries its file input as a `File`, and one left empty
// as nothing. THE REVERT: drop `.filter(isChosen)` from `collapsed`; the empty input arrives as a
// nameless `File` and `attached` is `''`.
test("a form's file input reaches the handler as a File, and one left empty as absent — 16.128, 16.133", async () => {
    const send = async (attachment: File) => {
        const form = new FormData()
        form.set('note', 'hi')
        form.set('attachment', attachment)
        const answer = await Bun.fetch(`${base}${RPC}/noted`, {
            method: 'POST',
            headers: { accept: 'application/json' },
            body: form,
        })
        return answer.json()
    }
    expect(await send(new File(['a'], 'a.txt'))).toEqual({
        note: 'hi',
        attached: 'a.txt',
    })
    expect(await send(new File([], ''))).toEqual({ note: 'hi', attached: null })
})

// 16.55 — THE CEILING HOLDS OVER A FORM, a declared length refused before a byte is read and an
// undeclared one as it streams.
test('a form over maxBodySize is refused 413, declared or streamed — 16.55', async () => {
    const declared = rpcRequest('POST', `${RPC}/capped`, {
        archive: new File(['x'.repeat(4096)], 'big.bin'),
    })
    expect(
        (await Bun.fetch(`${base}${declared.url}`, declared.init)).status,
    ).toBe(413)
    const boundary = 'abide-test-boundary'
    const text = `--${boundary}\r\nContent-Disposition: form-data; name="args"\r\n\r\n{"archive":null}\r\n--${boundary}\r\nContent-Disposition: form-data; name="/archive"; filename="big.bin"\r\n\r\n${'x'.repeat(4096)}\r\n--${boundary}--\r\n`
    const streamed = await Bun.fetch(`${base}${RPC}/capped`, {
        method: 'POST',
        headers: {
            'content-type': `multipart/form-data; boundary=${boundary}`,
        },
        body: new ReadableStream<Uint8Array>({
            start(controller) {
                controller.enqueue(new TextEncoder().encode(text))
                controller.close()
            },
        }),
    })
    expect(streamed.status).toBe(413)
    expect(await spooledAfter()).toBe(0)
})

// 16.129 — AN UPLOAD IS NOT HELD IN MEMORY. 256 MB in 1 MB chunks, each made fresh so a reader that
// kept them would keep all of them. THE REVERT: read the body with `request.formData()` in
// `spooledForm`; the process grows by twice the upload (537 MB measured) where it grows by under 64.
test('a file part is written to disk as it arrives rather than held — 16.129', async () => {
    const CHUNK = 1024 * 1024
    const CHUNKS = 256
    const boundary = 'abide-spool-boundary'
    const encoder = new TextEncoder()
    let sent = 0
    const request = new Request('http://local/', {
        method: 'POST',
        headers: {
            'content-type': `multipart/form-data; boundary=${boundary}`,
        },
        body: new ReadableStream<Uint8Array>({
            pull(controller) {
                if (sent === 0)
                    controller.enqueue(
                        encoder.encode(
                            `--${boundary}\r\nContent-Disposition: form-data; name="/archive"; filename="big.bin"\r\n\r\n`,
                        ),
                    )
                if (sent === CHUNKS) {
                    controller.enqueue(
                        encoder.encode(`\r\n--${boundary}--\r\n`),
                    )
                    controller.close()
                    return
                }
                controller.enqueue(new Uint8Array(CHUNK).fill(sent % 251))
                sent += 1
            },
        }),
    })
    const previous = Bun.env.TMPDIR
    Bun.env.TMPDIR = SPOOL
    Bun.gc(true)
    const before = process.memoryUsage().rss
    try {
        const form = await spooledForm(request, boundary, Infinity)
        Bun.gc(true)
        const grown = process.memoryUsage().rss - before
        const file = (form as FormData).get('/archive') as File
        expect(file.size).toBe(CHUNK * CHUNKS)
        expect(grown).toBeLessThan(64 * 1024 * 1024)
    } finally {
        // An unset variable is deleted again: assigned `undefined`, it holds the text "undefined",
        // which every child spawned after this reads as its temporary directory.
        if (previous === undefined) Reflect.deleteProperty(Bun.env, 'TMPDIR')
        else Bun.env.TMPDIR = previous
        for (const name of readdirSync(SPOOL))
            if (name.startsWith('abide-upload-'))
                rmSync(`${SPOOL}/${name}`, { force: true })
    }
})

// 11.88 — TWO FILES ARE TWO KEYS, whatever they hold, and one file is one. THE REVERT: write a
// `Blob` as `{}` in `canonical`; the two files share one key and 1.8 joins the second to the first.
test('a Blob in args is keyed by which one it is — 11.88', () => {
    const one = new File(['same'], 'same.txt')
    const other = new File(['same'], 'same.txt')
    expect(canonicalKey({ file: one })).toBe(canonicalKey({ file: one }))
    expect(canonicalKey({ file: one })).not.toBe(canonicalKey({ file: other }))
})

test('a binary member takes a Blob and nothing else — 19.34', () => {
    const schema = {
        type: 'object',
        properties: { archive: { type: 'string', format: 'binary' } },
    }
    expect(validateJson(schema, { archive: new File(['x'], 'x') })).toBeNull()
    expect(validateJson<{ archive: File }>(schema, { archive: 'x' })).toEqual({
        archive: ['must be a file'],
    })
})

// 19.33, 16.37, 16.131 — WHAT THE BUILD READS OFF A FILE ARG: its schema, its surfaces, and the verb
// that cannot carry one. THE REVERTS: drop `isBlob` from `schemaOf` (the member derives `{}` and the
// GET builds); drop `fileAt` from `offSurfaces` (`cli` reads true).
test('a file arg derives as binary, keeps off the shell, and refuses a GET — 19.33, 16.37, 16.131', async () => {
    const posted = appFixture({
        'index.abide': '<p>home</p>',
        'store/put.rpc.ts': `import { rpc } from '@abide/abide/server'\n\nexport default rpc.POST(async ({ archive }: { archive: File }) => archive.size)\n`,
    })
    const built = await buildApp(posted)
    expect(built.stderr).toBe('')
    const [handler] = await builtHandlers(posted)
    expect(handler?.cli).toBe(false)
    expect(handler?.args).toEqual({
        type: 'object',
        properties: { archive: { type: 'string', format: 'binary' } },
        required: ['archive'],
        additionalProperties: false,
    })
    const read = appFixture({
        'index.abide': '<p>home</p>',
        'store/get.rpc.ts': `import { rpc } from '@abide/abide/server'\n\nexport default rpc(async ({ archive }: { archive: File }) => archive.size)\n`,
    })
    const refused = await buildApp(read)
    expect(refused.exitCode).not.toBe(0)
    expect(refused.stderr).toContain('`archive`')
    expect(refused.stderr).toContain('RULEBOOK 16.131')
}, 60_000)
