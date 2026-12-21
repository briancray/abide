import { API } from 'typescript/async'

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
 * ends. Nothing else is printed: stdout is the protocol.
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
        return await transform(api, fileName, content)
    }
    if (message.method === 'openProject') return {}
    return null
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
