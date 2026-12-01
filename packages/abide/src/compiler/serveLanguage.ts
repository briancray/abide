import { existsSync } from 'node:fs' // bun exposes no sync existence check of its own
import { dirname } from 'node:path' // bun exposes no path helpers of its own

import { realOrAsGiven } from '#server/realOrAsGiven.ts'
import { messageOf } from '#shared/messageOf.ts'

import { checkSource, lowerApp } from './checkApp.ts'
import { citedClauses } from './citedClauses.ts'
import { type Diagnosis, diagnosisAt, formatDiagnosis } from './Diagnostics.ts'
import { DOCS_SITE } from './DOCS_SITE.ts'
import { formatAbide } from './formatAbide.ts'
import { IDENTIFIER_PART, isNamedAlone } from './isNamedAlone.ts'
import { KeptChecker } from './KeptChecker.ts'
import { lineOf, offsetOf } from './lineOf.ts'
import {
    completionAt,
    type Inspection,
    type LoweredFile,
    type Place,
} from './LoweredFile.ts'
import { nearest } from './nearest.ts'

// 38.11 — `abide lsp`: THE `.abide` LANGUAGE SERVER, OVER STDIO. It is `abide check` (38.3) asked
// about one open document at a time, so the squiggle an editor draws and the line CI fails on are
// one finding rather than two implementations that agree most of the time.
//
// WHAT IT SPEAKS is the part of the protocol a diagnostic needs: the handshake, a document opened,
// changed and closed, and `publishDiagnostics` back. The document is synced whole (`Full`), so what
// is checked is exactly the editor's text, saved or not. A hover, a jump to a definition, a
// completion, the references to a name and a rename of it are asked of the lowering that check
// registered (`LoweredFile`), so they answer about the same text.
//
// THE APP IS THE DOCUMENT'S. An editor starts this at the root of whatever it has open, which in a
// monorepo is not an app at all, so each document is checked against the root of the NEAREST
// package above it (`appRootOf`) — with one checker per app, kept for the session.
// `--root` pins every document to one.
//
// THE EDITOR'S SPELLING STOPS HERE. An app opened through a link (`/tmp` is one on macOS) is
// checked at its real path, the one bun resolves every import to (`openChecker`), so a path is
// made real on its way in (`placed`) and spelled under the link again on its way out (`spelled`).
//
// ONE CHECK AT A TIME. The checker holds one snapshot, and two checks interleaving would each
// register the other's text for a moment; a burst of keystrokes collapses onto the last one.

type Message = {
    id?: number | string | undefined
    method?: string | undefined
    params?: unknown
}

type Document = { uri: string; text: string; version: number }

const SETTLE_MS = 150
const HEADER_END = '\r\n\r\n'
const ENCODER = new TextEncoder()

/** The protocol's `DiagnosticSeverity`. */
const SEVERITY: Record<Diagnosis['category'], number> = {
    error: 1,
    warning: 2,
    message: 3,
    suggestion: 4,
}

/** Answers the language server protocol read from `input` until the client exits. */
export async function serveLanguage(
    root: string | undefined,
    input: ReadableStream<Uint8Array>,
    write: (bytes: Uint8Array) => void,
): Promise<void> {
    const documents = new Map<string, Document>()
    // Each open document's uri by its path: a client percent-encodes as it likes, so `[id].abide` has
    // more than one spelling as a uri and one as a path.
    const uris = new Map<string, string>()
    const timers = new Map<string, ReturnType<typeof setTimeout>>()
    const checkers = new Map<string, KeptChecker>()
    // Each app's real root, to the root the editor reached it by.
    const links = new Map<string, string>()
    let queue: Promise<void> = Promise.resolve()

    // The document at `uri`, in its app's real spelling; `undefined` where no app holds it.
    const placed = (uri: string): { app: string; path: string } | undefined => {
        const path = Bun.fileURLToPath(uri)
        const given = root ?? appRootOf(path)
        if (given === undefined) return undefined
        const app = realOrAsGiven(given)
        if (app !== given) links.set(app, given)
        return {
            app,
            path: path.startsWith(`${given}/`)
                ? `${app}${path.slice(given.length)}`
                : path,
        }
    }

    // `path`, real, under the root the editor reached its app by.
    const spelled = (path: string): string => {
        for (const [app, given] of links)
            if (path.startsWith(`${app}/`))
                return `${given}${path.slice(app.length)}`
        return path
    }

    const send = (message: object): void => {
        const body = ENCODER.encode(
            JSON.stringify({ jsonrpc: '2.0', ...message }),
        )
        write(ENCODER.encode(`Content-Length: ${body.length}${HEADER_END}`))
        write(body)
    }

    const publish = (uri: string, found: Diagnosis[], text: string): void => {
        const diagnostics: object[] = []
        const lines = text.split('\n')
        for (const diagnosis of found) {
            const line = Math.max(diagnosis.line - 1, 0)
            const character = Math.max(diagnosis.column - 1, 0)
            diagnostics.push({
                range: {
                    start: { line, character },
                    end: {
                        line,
                        character:
                            character +
                            wordLength(lines[line] ?? '', character),
                    },
                },
                severity: SEVERITY[diagnosis.category],
                source: 'abide',
                ...codeOf(diagnosis),
                message: diagnosis.message,
            })
        }
        send({
            method: 'textDocument/publishDiagnostics',
            params: { uri, diagnostics },
        })
    }

    // The text the editor holds for a file, where it holds one.
    const held = (path: string): string | undefined =>
        documents.get(uris.get(path) ?? '')?.text

    // An app's checker, kept for the session — and TOLD WHAT MOVED ON DISK, or it answers every
    // check from the text it read when it opened: an export added to a `lib` module the page
    // imports is "no exported member" until the editor restarts this (`KeptChecker`).
    const checkerOf = (app: string): KeptChecker => {
        let checker = checkers.get(app)
        if (checker === undefined) {
            checker = new KeptChecker(app, () => {
                // What an open page says may be decided by the file that moved.
                for (const uri of documents.keys())
                    if (placed(uri)?.app === app) check(uri)
            })
            checkers.set(app, checker)
        }
        return checker
    }

    // An app with no page open is checked again only when one opens, and its checker is a process
    // holding the whole program — closed rather than kept, or every app the editor ever visited
    // keeps one for the session. Queued behind the checks, so none is in flight when it closes.
    const closeIfUnopened = async (app: string): Promise<void> => {
        for (const uri of documents.keys()) if (placed(uri)?.app === app) return
        const checker = checkers.get(app)
        checkers.delete(app)
        await checker?.close()
    }

    const run = async (uri: string): Promise<void> => {
        const document = documents.get(uri)
        if (document === undefined) return
        const version = document.version
        // A `.abide` belonging to no app has nothing to be checked against.
        const at = placed(uri)
        if (at === undefined) return
        const { app, path } = at
        let found: Diagnosis[]
        try {
            found = await checkerOf(app).run((checker) =>
                checkSource(checker, path, document.text, held),
            )
        } catch (thrown) {
            // The checker's own failure, not the page's: the next check opens another.
            found = [
                diagnosisAt(path, undefined, 0, 'error', messageOf(thrown)),
            ]
        }
        // A newer text has arrived while this one was checked, and will be published.
        if (documents.get(uri)?.version !== version) return
        publish(uri, found, document.text)
    }

    const check = (uri: string): void => {
        clearTimeout(timers.get(uri))
        timers.set(
            uri,
            setTimeout(() => {
                timers.delete(uri)
                queue = queue.then(() => run(uri))
            }, SETTLE_MS),
        )
    }

    const inspect = (params: unknown): Promise<Inspection | undefined> =>
        ask(params, (lowered, text, offset) => lowered?.inspect(text, offset))

    // 38.116 — asked after every page of the app is lowered, which is what a page this one never
    // imports needs to be among the references.
    const references = (params: unknown) =>
        ask(
            params,
            (lowered, text, offset) => lowered?.references(text, offset),
            true,
        )

    // A QUESTION ABOUT A DOCUMENT IS ASKED OF THE LOWERING ITS CHECK REGISTERED (`LoweredFile`), of
    // the text the editor shows: a check still settling runs now rather than after the answer, and
    // the question is answered in the queue, after that check. A lowering of another text answers
    // nothing at an offset into this one, save the props a tag being typed offers (38.117).
    const ask = <Answer>(
        params: unknown,
        question: (
            lowered: LoweredFile | undefined,
            text: string,
            offset: number,
        ) => Promise<Answer | undefined> | undefined,
        everyPage = false,
    ): Promise<Answer | undefined> => {
        const { textDocument, position } = params as {
            textDocument: { uri: string }
            position: { line: number; character: number }
        }
        const uri = textDocument.uri
        if (timers.has(uri)) {
            clearTimeout(timers.get(uri))
            timers.delete(uri)
            queue = queue.then(() => run(uri))
        }
        const answered = queue.then(async () => {
            const document = documents.get(uri)
            const at = placed(uri)
            if (document === undefined || at === undefined) return undefined
            // Through `run`, as a check is: a checker that threw — its process gone — is dropped.
            return checkerOf(at.app).run(async (checker) => {
                if (everyPage) await lowerApp(checker, held)
                return question(
                    checker.session.lowered(at.path),
                    document.text,
                    offsetOf(document.text, position),
                )
            })
        })
        queue = answered.then(
            () => {},
            () => {},
        )
        return answered.catch(() => undefined)
    }

    const handle = async (message: Message): Promise<boolean> => {
        const params = message.params as Record<string, unknown> | undefined
        switch (message.method) {
            case 'initialize':
                send({
                    id: message.id,
                    result: {
                        capabilities: {
                            textDocumentSync: 1,
                            hoverProvider: true,
                            definitionProvider: true,
                            referencesProvider: true,
                            renameProvider: { prepareProvider: true },
                            documentFormattingProvider: true,
                            completionProvider: {
                                triggerCharacters: ['.', '<', '#', ':', '/'],
                            },
                        },
                        serverInfo: { name: 'abide' },
                    },
                })
                return true
            case 'shutdown':
                await queue
                send({ id: message.id, result: null })
                return true
            case 'exit':
                return false
            case 'textDocument/didOpen': {
                const opened = params?.textDocument as Document
                // A document with no file behind it — `untitled:` — belongs to no app, and has no
                // path for one to be found from.
                if (
                    !opened.uri.startsWith('file:') ||
                    !opened.uri.endsWith('.abide')
                )
                    return true
                documents.set(opened.uri, {
                    uri: opened.uri,
                    text: opened.text,
                    version: opened.version,
                })
                const at = placed(opened.uri)
                if (at !== undefined) uris.set(at.path, opened.uri)
                check(opened.uri)
                return true
            }
            case 'textDocument/didChange': {
                const changed = params?.textDocument as Document
                const document = documents.get(changed.uri)
                const changes = params?.contentChanges as { text: string }[]
                const last = changes[changes.length - 1]
                if (document === undefined || last === undefined) return true
                document.text = last.text
                document.version = changed.version
                check(changed.uri)
                return true
            }
            case 'textDocument/hover': {
                const found = await inspect(params)
                send({
                    id: message.id,
                    result:
                        found === undefined
                            ? null
                            : {
                                  contents: {
                                      kind: 'markdown',
                                      value: `\`\`\`ts\n${found.signature}\n\`\`\`${
                                          found.documentation === ''
                                              ? ''
                                              : `\n\n${found.documentation}`
                                      }`,
                                  },
                              },
                })
                return true
            }
            // 38.98 — the protocol's `CompletionItemKind` is the checker's own numbering.
            case 'textDocument/completion': {
                const trigger = (
                    params?.context as
                        { triggerCharacter?: string | undefined } | undefined
                )?.triggerCharacter
                const found = await ask(params, (lowered, text, offset) =>
                    completionAt(lowered, text, offset, trigger),
                )
                const items: object[] = []
                for (const entry of found?.entries ?? [])
                    items.push({
                        label: entry.name,
                        kind: entry.kind,
                        sortText: entry.sortText,
                        filterText: entry.filterText,
                        insertText: entry.insertText,
                        detail: entry.detail,
                        labelDetails: entry.labelDetails,
                    })
                send({
                    id: message.id,
                    result:
                        found === undefined
                            ? null
                            : { isIncomplete: found.isIncomplete, items },
                })
                return true
            }
            case 'textDocument/definition': {
                const found = await inspect(params)
                const locations: object[] = []
                for (const place of found?.definitions ?? [])
                    locations.push(locationOf(spelled(place.path), place))
                send({ id: message.id, result: locations })
                return true
            }
            case 'textDocument/references': {
                const found = await references(params)
                const declarations = (
                    params?.context as
                        { includeDeclaration?: boolean | undefined } | undefined
                )?.includeDeclaration
                const locations: object[] = []
                for (const place of found?.occurrences ?? [])
                    if (declarations !== false || !place.declaration)
                        locations.push(locationOf(spelled(place.path), place))
                send({ id: message.id, result: locations })
                return true
            }
            case 'textDocument/prepareRename': {
                const found = await references(params)
                send(
                    found === undefined
                        ? { id: message.id, result: null }
                        : !found.renamable
                          ? refusedRename(message.id, found.written)
                          : {
                                id: message.id,
                                result: {
                                    range: rangeOf(found.name),
                                    placeholder: found.written,
                                },
                            },
                )
                return true
            }
            // A rename is every reference given the new name — and a shorthand the half it renames,
            // with the other written out beside it.
            case 'textDocument/rename': {
                const renamed = params?.newName as string
                if (!isNamedAlone(renamed)) {
                    send({
                        id: message.id,
                        error: {
                            code: -32602,
                            message: `\`${renamed}\` is not a name.`,
                        },
                    })
                    return true
                }
                const found = await references(params)
                if (found !== undefined && !found.renamable) {
                    send(refusedRename(message.id, found.written))
                    return true
                }
                const changes: Record<string, object[]> = {}
                for (const place of found?.occurrences ?? []) {
                    const uri = Bun.pathToFileURL(spelled(place.path)).href
                    const newText =
                        place.shorthand === 'local'
                            ? `${found?.written}: ${renamed}`
                            : place.shorthand === 'property'
                              ? `${renamed}: ${found?.written}`
                              : renamed
                    const edits = changes[uri] ?? []
                    edits.push({ range: rangeOf(place), newText })
                    changes[uri] = edits
                }
                send({
                    id: message.id,
                    result: found === undefined ? null : { changes },
                })
                return true
            }
            case 'textDocument/formatting': {
                // 38.130 — the text the editor holds, formatted as `abide format` formats a file:
                // one edit replacing the whole of it, none where nothing moves.
                const uri = (params?.textDocument as { uri: string }).uri
                const document = documents.get(uri)
                if (document === undefined) {
                    send({ id: message.id, result: null })
                    return true
                }
                const path = Bun.fileURLToPath(uri)
                const text = document.text
                const formatted = await formatAbide(path, text)
                // Shown rather than published: a publish would replace what the check reported.
                for (const finding of formatted.findings)
                    send({
                        method: 'window/showMessage',
                        params: {
                            type: 2,
                            message: formatDiagnosis(finding, dirname(path)),
                        },
                    })
                send({
                    id: message.id,
                    result:
                        formatted.text === text
                            ? []
                            : [
                                  {
                                      range: rangeOf({
                                          path,
                                          start: { line: 1, column: 1 },
                                          end: lineOf(text, text.length),
                                      }),
                                      newText: formatted.text,
                                  },
                              ],
                })
                return true
            }
            case 'textDocument/didClose': {
                const closed = params?.textDocument as { uri: string }
                if (!documents.delete(closed.uri)) return true
                clearTimeout(timers.get(closed.uri))
                timers.delete(closed.uri)
                publish(closed.uri, [], '')
                const at = placed(closed.uri)
                if (at !== undefined) {
                    uris.delete(at.path)
                    queue = queue.then(() => closeIfUnopened(at.app))
                }
                return true
            }
        }
        // A request this server does not answer is still answered, so the client does not wait.
        if (message.id !== undefined && message.method !== undefined)
            send({
                id: message.id,
                error: {
                    code: -32601,
                    message: `${message.method} is not served`,
                },
            })
        return true
    }

    // CHUNKS ARE COLLECTED, AND JOINED ONCE A MESSAGE IS WHOLE: joining each chunk onto what is
    // pending copies a message once per chunk it arrives in, which is quadratic in its size.
    let buffer: Uint8Array = new Uint8Array(0)
    const pending: Uint8Array[] = []
    let pendingLength = 0
    // What `buffer` must hold before a join is worth making: the message's whole length once its
    // header has been read, and anything at all until then.
    let wanted = 0
    const decoder = new TextDecoder()
    for await (const chunk of input) {
        pending.push(chunk)
        pendingLength += chunk.length
        if (buffer.length + pendingLength < wanted) continue
        buffer = joined(buffer, pending, pendingLength)
        pending.length = 0
        pendingLength = 0
        for (;;) {
            const header = decoder.decode(buffer.subarray(0, 256))
            const end = header.indexOf(HEADER_END)
            if (end === -1) {
                wanted = 0
                break
            }
            const length = Number(/Content-Length: (\d+)/i.exec(header)?.[1])
            const start = end + HEADER_END.length
            wanted = start + length
            if (buffer.length < wanted) break
            const message = JSON.parse(
                decoder.decode(buffer.subarray(start, wanted)),
            ) as Message
            buffer = buffer.subarray(wanted)
            wanted = 0
            if (!(await handle(message))) {
                await closeAll(checkers)
                return
            }
        }
    }
    await closeAll(checkers)
}

/** `head` with every chunk of `rest` after it, copied once — `head` itself where nothing follows. */
function joined(
    head: Uint8Array,
    rest: Uint8Array[],
    restLength: number,
): Uint8Array {
    if (rest.length === 1 && head.length === 0) return rest[0] as Uint8Array
    const out = new Uint8Array(head.length + restLength)
    out.set(head)
    let at = head.length
    for (const chunk of rest) {
        out.set(chunk, at)
        at += chunk.length
    }
    return out
}

async function closeAll(checkers: Map<string, KeptChecker>): Promise<void> {
    await Promise.all([...checkers.values()].map((checker) => checker.close()))
}

/**
 * The app a file at `path` belongs to: the root 38.25 finds from the nearest package above it.
 *
 * That package's `src` where it has one, and the package itself where it does not — the same root
 * `abide dev` run in that package would find. `undefined` where no package lies above the file.
 */
function appRootOf(path: string): string | undefined {
    const manifest = nearest(dirname(path), 'package.json')
    if (manifest === undefined) return undefined
    const at = dirname(manifest)
    return existsSync(`${at}/src`) ? `${at}/src` : at
}

const WORD = new RegExp(`^${IDENTIFIER_PART.source}+`, 'u')

/**
 * How much of a line the finding at `character` underlines: the word that starts there, or one
 * character where none does.
 */
function wordLength(line: string, character: number): number {
    const word = WORD.exec(line.slice(character))?.[0]
    return word === undefined ? 1 : word.length
}

/** A `Place` at `path`, lines and columns from 1, as the protocol's `Location`, from 0. */
function locationOf(path: string, place: Place): object {
    return { uri: Bun.pathToFileURL(path).href, range: rangeOf(place) }
}

/** A `Place`'s span, lines and columns from 1, as the protocol's `Range`, from 0. */
function rangeOf(place: Place): object {
    return {
        start: {
            line: place.start.line - 1,
            character: place.start.column - 1,
        },
        end: { line: place.end.line - 1, character: place.end.column - 1 },
    }
}

/** 38.116 — a rename refused, for a name declared where no author writes. */
function refusedRename(id: Message['id'], name: string): object {
    return {
        id,
        error: {
            code: -32803,
            message: `\`${name}\` is declared in a library, and a library is not renamed.`,
        },
    }
}

/**
 * The protocol's `code` for a finding: the checker's own number, or the clause an abide finding
 * cites, with the rulebook's page for it.
 *
 * 38.118.
 */
function codeOf(diagnosis: Diagnosis): {
    code?: number | string | undefined
    codeDescription?: { href: string } | undefined
} {
    if (diagnosis.code !== 0) return { code: diagnosis.code }
    const [clause] = citedClauses(diagnosis.message)
    return clause === undefined
        ? {}
        : {
              code: clause,
              codeDescription: { href: `${DOCS_SITE}/rulebook#${clause}` },
          }
}
