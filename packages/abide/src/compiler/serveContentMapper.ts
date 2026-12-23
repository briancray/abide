import { API } from 'typescript/async'

import {
    BRIDGED_FILE,
    BRIDGED_LANGUAGES,
    bridgedFileOf,
    bridgedManifestPath,
} from '#server/bridgedFileOf.ts'
import { placement } from '#server/placement.ts'
import { messageOf } from '#shared/messageOf.ts'

import { appRootOf } from './appRootOf.ts'
import { framed, framedMessages } from './framedMessages.ts'
import { lowerForTypeScript } from './lowerForTypeScript.ts'
import type { Routed } from './Lowering.ts'
import { parseAbide } from './parseAbide.ts'
import { projectShadow } from './projectShadow.ts'

type Message = {
    id?: number | string | undefined
    method?: string | undefined
    params?: unknown
}

/**
 * 38.346 — the content mapper TypeScript runs for `.abide` under `--runExternalCode`: each file
 * TypeScript hands it, answered as the module `lowerForTypeScript` makes of its text, until stdin
 * ends. A `.swift` or `.rs` file is answered as the declaration its native build wrote (38.350).
 * Nothing else is printed: stdout is the protocol.
 *
 * One message at a time, in order — a transform is a parse and a walk, and TypeScript waits on each.
 */
export async function serveContentMapper(
    input: AsyncIterable<Uint8Array>,
    write: (bytes: Uint8Array) => void,
): Promise<void> {
    // A PARSER, NOT A PROGRAM: the projection is parsed to be walked, never checked here
    const api = new API({ cwd: process.cwd() })
    const send = (message: object): void => {
        for (const part of framed(message)) write(part)
    }
    try {
        for await (const received of framedMessages(input)) {
            const message = received as Message
            if (message.method === 'exit') break
            // a notification asks for no answer
            if (message.id === undefined) continue
            try {
                send({ id: message.id, result: await answer(api, message) })
            } catch (error) {
                send({
                    id: message.id,
                    error: { code: INTERNAL_ERROR, message: messageOf(error) },
                })
            }
        }
    } finally {
        await api.close()
    }
}

/** JSON-RPC's code for an error the server met answering. */
const INTERNAL_ERROR = -32603

async function answer(api: API, message: Message): Promise<unknown> {
    if (message.method === 'initialize')
        return { positionEncoding: 'utf-16', diagnosticSource: 'abide' }
    if (message.method === 'transform') {
        const { fileName, content } = message.params as {
            fileName: string
            content: string
        }
        return BRIDGED_FILE.test(fileName)
            ? bridged(fileName)
            : await transform(api, fileName, content)
    }
    if (message.method === 'openProject') {
        const { configFileName } = message.params as { configFileName: string }
        return await openedProject(configFileName)
    }
    return null
}

/**
 * 38.351 — a bridged file's types are its native build's, not its text's, so what those builds wrote
 * is the project's identity: TypeScript keeps no file mapped under another one, and asks again when
 * a watched file is written.
 */
async function openedProject(
    configFileName: string,
): Promise<{ configIdentity: string; watchedFiles: string[] }> {
    // An inferred project has no config, and so no app to look beside.
    const root = configFileName === '' ? undefined : appRootOf(configFileName)
    const watchedFiles: string[] = []
    let written = ''
    if (root !== undefined)
        for (const { built } of Object.values(BRIDGED_LANGUAGES)) {
            const path = bridgedManifestPath(root, built)
            watchedFiles.push(path)
            const manifest = Bun.file(path)
            written += `${built}:${(await manifest.exists()) ? Bun.hash(await manifest.bytes()) : ''};`
        }
    return { configIdentity: written, watchedFiles }
}

/**
 * 38.350 — the module an import of the `.swift` or `.rs` file at `path` is typed as.
 *
 * NOTHING IS REPORTED HERE of a file no build bridged: a tsconfig's `include` hands over every such
 * file under `src`, a `Package.swift` and an iOS app's sources among them, and only an import of one
 * is a mistake — which TypeScript reports there, as a name the module does not export.
 */
function bridged(path: string): {
    text: string
    extension: '.ts'
    mappings: []
} {
    const file = bridgedFileOf(path)
    return {
        text: file instanceof Error ? 'export {}\n' : file.declaration,
        extension: '.ts',
        mappings: [],
    }
}

async function transform(
    api: API,
    fileName: string,
    content: string,
): Promise<{ text: string; extension: '.ts'; mappings: unknown[] }> {
    const projection = projectShadow(parseAbide(content))
    const parsed = await api.createSourceFile(`${fileName}.ts`, projection.text)
    try {
        const lowered = lowerForTypeScript(
            projection,
            parsed.sourceFile,
            content,
            routedOf(fileName),
        )
        return {
            text: lowered.text,
            extension: '.ts',
            mappings: lowered.mappings,
        }
    } finally {
        await parsed.dispose()
    }
}

/** 23.9 — the route a page or a layout at `path` answers at, which types its `route.params`. */
function routedOf(path: string): Routed | undefined {
    const root = appRootOf(path)
    if (root === undefined || !path.startsWith(`${root}/`)) return undefined
    const placed = placement(path.slice(root.length + 1))
    return placed.route !== undefined &&
        (placed.kind === 'page' || placed.kind === 'layout')
        ? { route: placed.route, kind: placed.kind }
        : undefined
}
