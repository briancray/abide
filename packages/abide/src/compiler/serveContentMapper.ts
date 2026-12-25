import { dirname } from 'node:path' // bun exposes no path helpers of its own

import {
    BRIDGED_FILE,
    BRIDGED_LANGUAGES,
    bridgedFileOf,
    bridgedManifestPath,
} from '#server/bridgedFileOf.ts'
import { messageOf } from '#shared/messageOf.ts'

import { appRootOf } from './appRootOf.ts'
import { framed, framedMessages } from './framedMessages.ts'
import { MappedApp } from './MappedApp.ts'

type Message = {
    id?: number | string | undefined
    method?: string | undefined
    params?: unknown
}

/**
 * 38.346 — the content mapper TypeScript runs for `.abide` under `--runExternalCode`: each file
 * TypeScript hands it, answered as the module `abide check` types it as (`MappedApp`), until stdin
 * ends. A `.swift` or `.rs` file is answered as the declaration its native build wrote (38.350).
 * Nothing else is printed: stdout is the protocol.
 *
 * One message at a time, in order — TypeScript waits on each.
 */
export async function serveContentMapper(
    input: AsyncIterable<Uint8Array>,
    write: (bytes: Uint8Array) => void,
): Promise<void> {
    const projects = new Projects()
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
                send({
                    id: message.id,
                    result: await answer(projects, message),
                })
            } catch (error) {
                send({
                    id: message.id,
                    error: { code: INTERNAL_ERROR, message: messageOf(error) },
                })
            }
        }
    } finally {
        await projects.close()
    }
}

/** JSON-RPC's code for an error the server met answering. */
const INTERNAL_ERROR = -32603

async function answer(projects: Projects, message: Message): Promise<unknown> {
    if (message.method === 'initialize')
        return { positionEncoding: 'utf-16', diagnosticSource: 'abide' }
    if (message.method === 'transform') {
        const { fileName, content, projectHandle } = message.params as {
            fileName: string
            content: string
            projectHandle: string
        }
        if (BRIDGED_FILE.test(fileName)) return bridged(fileName)
        const app = projects.appFor(projectHandle, fileName)
        return { ...(await app.mapped(fileName, content)), extension: '.ts' }
    }
    if (message.method === 'openProject') {
        const { configFileName, projectHandle } = message.params as {
            configFileName: string
            projectHandle: string
        }
        // An inferred project has no config, and so no app to look beside.
        const root =
            configFileName === '' ? undefined : appRootOf(configFileName)
        projects.roots.set(projectHandle, root)
        const texts = await typedTexts(root)
        if (root !== undefined) projects.identified(root, texts)
        return {
            configIdentity: identityOf(texts),
            watchedFiles: [...texts.keys()],
        }
    }
    if (message.method === 'closeProject') {
        const { projectHandle } = message.params as { projectHandle: string }
        await projects.closeProject(projectHandle)
    }
    return null
}

/** The projects TypeScript has open, and the app each one's files are read in. */
class Projects {
    /** Each open project's handle, to the root of the app its config stands in. */
    readonly roots = new Map<string, string | undefined>()
    private readonly apps = new Map<string, MappedApp>()
    private readonly texts = new Map<string, Map<string, string>>()

    /**
     * Records what the app at `root` stands at. TypeScript asks for every file again the moment it
     * has moved, which is ahead of the app's own watcher: answered from before the move, the answer
     * would be kept under the new identity.
     */
    identified(root: string, texts: Map<string, string>): void {
        const before = this.texts.get(root)
        this.texts.set(root, texts)
        const app = this.apps.get(root)
        if (app === undefined) return
        for (const [path, text] of texts)
            if (before?.get(path) !== text) app.moved(path)
        for (const path of before?.keys() ?? [])
            if (!texts.has(path)) app.moved(path)
    }

    /** The app `fileName` is read in: its project's, so a package's file is typed as the app has it. */
    appFor(projectHandle: string, fileName: string): MappedApp {
        const root =
            this.roots.get(projectHandle) ??
            appRootOf(fileName) ??
            dirname(fileName)
        let app = this.apps.get(root)
        if (app === undefined) {
            app = new MappedApp(root)
            this.apps.set(root, app)
        }
        return app
    }

    async closeProject(projectHandle: string): Promise<void> {
        const root = this.roots.get(projectHandle)
        this.roots.delete(projectHandle)
        if (root === undefined) return
        for (const open of this.roots.values()) if (open === root) return
        const app = this.apps.get(root)
        this.apps.delete(root)
        await app?.close()
    }

    async close(): Promise<void> {
        for (const app of this.apps.values()) await app.close()
    }
}

/**
 * 38.351 — what a file is typed as is decided by the app around it, and a bridged file's by its
 * native build, so each is watched and its text's hash kept here, in one order.
 */
async function typedTexts(
    root: string | undefined,
): Promise<Map<string, string>> {
    const texts = new Map<string, string>()
    if (root === undefined) return texts
    const paths: string[] = []
    for (const { built } of Object.values(BRIDGED_LANGUAGES))
        paths.push(bridgedManifestPath(root, built))
    for (const path of TYPED_FILES.scanSync({ cwd: root, absolute: true }))
        if (!path.includes('/node_modules/')) paths.push(path)
    paths.sort()
    const hashes = await Promise.all(
        paths.map(async (path) => {
            const file = Bun.file(path)
            return (await file.exists())
                ? String(Bun.hash(await file.bytes()))
                : ''
        }),
    )
    for (let at = 0; at < paths.length; at += 1)
        texts.set(paths[at] as string, hashes[at] as string)
    return texts
}

/**
 * 38.351 — the project's identity: TypeScript keeps no file mapped under another one, and asks again
 * when a watched file is written.
 */
function identityOf(texts: Map<string, string>): string {
    if (texts.size === 0) return ''
    let written = ''
    for (const [path, text] of texts) written += `${path}:${text};`
    return String(Bun.hash(written))
}

/** What a `.abide`'s types can come from, below the app's root. */
const TYPED_FILES = new Bun.Glob('**/*.{ts,abide}')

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
