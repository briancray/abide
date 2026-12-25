import { realpathSync } from 'node:fs' // bun exposes no realpath of its own

import { buildsOf } from '#server/buildsOf.ts'
import { placement } from '#server/placement.ts'

import { appRootOf } from './appRootOf.ts'
import { checkedShadow } from './checkedShadow.ts'
import type { CheckerAnswer } from './CheckerAnswer.ts'
import type { AppChecker } from './compileApp.ts'
import { Diagnostics } from './Diagnostics.ts'
import { KeptChecker } from './KeptChecker.ts'
import type { Routed } from './Lowering.ts'
import { type AbideFile, parseAbide } from './parseAbide.ts'
import { projectShadow } from './projectShadow.ts'
import { type ParsedSource, readSources } from './readSources.ts'
import { type ShadowMapping, shadowMappings } from './shadowMappings.ts'

/** What the checker answered of one `.abide`, for the text it was asked with. */
type Answered = { text: string; file: AbideFile; answer: CheckerAnswer }

/**
 * An app as abide's content mapper answers for it: its checker, kept while TypeScript runs, and what
 * it read of each `.abide`. 38.346.
 *
 * EVERY FILE IS READ ON THE FIRST ASK, in one snapshot, because TypeScript asks for a program's files
 * one at a time and a snapshot each is 20 ms a file.
 */
export class MappedApp {
    private readonly checker: KeptChecker
    private answers: Promise<Map<string, Answered>> | undefined

    private readonly root: string
    private readonly realRoot: string

    constructor(root: string) {
        this.root = root
        // The checker names every file at its real path, as `openChecker` does.
        this.realRoot = realpathSync(root)
        this.checker = new KeptChecker(this.realRoot, () => {
            this.answers = undefined
        })
    }

    /** The `.abide` at `fileName`, holding `content`, as the module TypeScript types. */
    async mapped(
        fileName: string,
        content: string,
    ): Promise<{ text: string; mappings: ShadowMapping[] }> {
        const path = realpathSync(fileName)
        const { file, answer } = await this.checker.run((checker) =>
            this.answered(checker, path, content),
        )
        const projection = projectShadow(file)
        const lowered = checkedShadow(
            file,
            answer,
            routedOf(path),
            componentName(path, projection.text),
        )
        return {
            text: lowered.text,
            mappings: shadowMappings(lowered.origins, projection.origins),
        }
    }

    /** Told that the file at `path` has moved, by whoever heard it before this app's own watcher. */
    moved(path: string): void {
        // A native build's manifest is no source of the checker's, and what it types is any of them.
        if (/\.(?:ts|abide)$/.test(path))
            this.checker.told(this.realRoot + path.slice(this.root.length))
        else this.checker.saw(undefined)
    }

    close(): Promise<void> {
        return this.checker.close()
    }

    /** What the checker reads of the file: the app's one read of every file, or one of its own. */
    private async answered(
        checker: AppChecker,
        path: string,
        content: string,
    ): Promise<Answered> {
        this.answers ??= readApp(checker)
        const answers = this.answers
        const kept = (await answers).get(path)
        if (kept?.text === content) return kept
        // A file no page reaches, or one an editor holds ahead of the disk.
        const file = parseAbide(content)
        const answer = await checker.session.reads(path, file)
        const own = { text: content, file, answer }
        ;(await answers).set(path, own)
        return own
    }
}

/** Every `.abide` the app's builds hold, answered; one that is refused is left for its own ask. */
async function readApp(checker: AppChecker): Promise<Map<string, Answered>> {
    const sources = new Map<string, ParsedSource>()
    for (const build of buildsOf(checker.root))
        for (const source of (await checker.layout(build)).sources)
            sources.set(source.path, source)
    const answers = new Map<string, Answered>()
    for (const { path, text, file, answer } of await readSources(
        checker.session,
        [...sources.values()],
        new Diagnostics(checker.root, true),
    ))
        answers.set(path, { text, file, answer })
    return answers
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

/**
 * What the exported component is called, which is what an editor shows on the name that imports it:
 * the file's name where that is a component's and the file says it nowhere else.
 */
function componentName(path: string, projection: string): string {
    const base = path.slice(path.lastIndexOf('/') + 1, -'.abide'.length)
    return /^[A-Z][A-Za-z0-9]*$/.test(base) &&
        !new RegExp(`\\b${base}\\b`).test(projection)
        ? base
        : '__component'
}
