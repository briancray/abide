import { realpathSync } from 'node:fs' // bun exposes no realpath of its own
import { relative } from 'node:path' // bun exposes no path helpers of its own

import { buildsOf } from '#server/buildsOf.ts'
import { type Placement, placement } from '#server/placement.ts'

import type { PlacedSource } from './appLayout.ts'
import { checkedShadow } from './checkedShadow.ts'
import type { AppChecker } from './compileApp.ts'
import { Diagnostics } from './Diagnostics.ts'
import { KeptChecker } from './KeptChecker.ts'
import { routedOf } from './Lowering.ts'
import { type AbideFile, parseAbide } from './parseAbide.ts'
import { projectShadow } from './projectShadow.ts'
import { type ReadSource, readSources } from './readSources.ts'
import { type ShadowMapping, shadowMappings } from './shadowMappings.ts'

/** What moves the types of a `.abide`: any source of the app a checker reads. */
export const TYPED_FILE = /\.(?:ts|abide)$/

/** What the checker answered of one `.abide`, for the text it was asked with, and where the app places it. */
type Answered = Pick<
    ReadSource<PlacedSource>,
    'text' | 'file' | 'answer' | 'kind' | 'route'
>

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
        let read: Answered | Error
        try {
            read = await this.checker.run((checker) =>
                this.answered(checker, path, content),
            )
        } catch (thrown) {
            // What failed is not kept: every ask after it would be answered with the one failure.
            this.answers = undefined
            throw thrown
        }
        if (read instanceof Error) throw read
        const { file, answer } = read
        const projection = projectShadow(file)
        const lowered = checkedShadow(
            file,
            answer,
            routedOf(read),
            componentName(path, projection.text),
        )
        return {
            text: lowered.text,
            mappings: shadowMappings(
                lowered.origins,
                projection.origins,
                content,
            ),
        }
    }

    /** Told that the file at `path` has moved, by whoever heard it before this app's own watcher. */
    moved(path: string): void {
        // A native build's manifest is no source of the checker's, and what it types is any of them.
        if (TYPED_FILE.test(path))
            this.checker.told(this.realRoot + path.slice(this.root.length))
        else this.checker.saw(undefined)
    }

    close(): Promise<void> {
        return this.checker.close()
    }

    /**
     * What the checker reads of the file: the app's one read of every file, or one of its own.
     *
     * A FILE THE PARSER REFUSES IS HANDED BACK, not thrown: a throw drops the checker
     * (`KeptChecker.run`), and one that does not parse is what an editor holds between keystrokes.
     */
    private async answered(
        checker: AppChecker,
        path: string,
        content: string,
    ): Promise<Answered | Error> {
        this.answers ??= readApp(checker)
        const answers = this.answers
        const kept = (await answers).get(path)
        if (kept?.text === content) return kept
        // A file no page reaches, or one an editor holds ahead of the disk.
        let file: AbideFile
        try {
            file = parseAbide(content)
            projectShadow(file)
        } catch (thrown) {
            return thrown as Error
        }
        const answer = await checker.session.reads(path, file)
        const { kind, route } = await placedIn(checker, path)
        const own = { text: content, file, answer, kind, route }
        ;(await answers).set(path, own)
        return own
    }
}

/** Every `.abide` the app's builds hold, answered; one that is refused is left for its own ask. */
async function readApp(checker: AppChecker): Promise<Map<string, Answered>> {
    const sources = new Map<string, PlacedSource>()
    for (const build of buildsOf(checker.root))
        for (const source of (await checker.layout(build)).sources)
            sources.set(source.path, source)
    const answers = new Map<string, Answered>()
    for (const source of await readSources(
        checker.session,
        [...sources.values()],
        new Diagnostics(checker.root, true),
    ))
        answers.set(source.path, source)
    return answers
}

/** 23.19 — where the app places the file at `path`: a mounted one where its mount does. */
async function placedIn(checker: AppChecker, path: string): Promise<Placement> {
    for (const build of buildsOf(checker.root))
        for (const source of (await checker.layout(build)).sources)
            if (source.path === path) return source
    return placement(relative(checker.root, path))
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
