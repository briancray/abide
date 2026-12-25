import { type FSWatcher, type Stats, statSync, watch } from 'node:fs' // bun exposes no file watcher of its own, nor a synchronous stat that tells a file gone from empty

import { buildDirectory } from '#server/buildDirectory.ts'

import { type AppChecker, openChecker } from './compileApp.ts'

/**
 * An app's checker kept for as long as a server runs, opened when first asked for and told what its
 * watchers see move.
 *
 * `abide dev` and `abide lsp` keep one each, because spawning a checker is most of what a compile
 * costs. WHAT KEEPING ONE TAKES is here rather than in either: one whose project moved
 * (`AppChecker.current`) is closed and another opened, and one a question threw from is dropped —
 * the checker's own process dying is a throw too, and a session nobody can tell apart from a dead
 * one is not one to keep. `heard` is told every move after the checker is, so what it schedules
 * reads a checker that already knows.
 */
export class KeptChecker {
    readonly root: string
    private readonly heard: () => void
    private readonly watchers: FSWatcher[] = []
    private readonly watched = new Set<string>()
    // WHAT EACH WATCHED FILE STOOD AT when last heard: its modification time and its size. A watcher
    // reports a file read as well as one written — a build reading every file under `public` is a
    // move of each on macOS — so an event that leaves a file standing where it stood is not a move.
    // A file not heard before is a move only where it changed since its directory was watched: a read
    // leaves its change time alone, and a write or a create — an install's, its modification time
    // kept from the package — moves it. So nothing is read ahead of the first event.
    private readonly stood = new Map<string, string>()
    // 38.255 — WHAT ABIDE WRITES IS NOT A MOVE: the build directory stands inside the root where the
    // root is the package itself, and a compile writing `.abide/types/config.d.ts` there was heard as
    // a change, replacing the worker a moment after every fresh start. 38.275 — nor one in a
    // directory the caller does not serve, which the caller names.
    private readonly ignored: string[]
    private checker: Promise<AppChecker> | undefined
    private readonly open: (root: string) => Promise<AppChecker>

    constructor(
        root: string,
        heard: () => void,
        open: (root: string) => Promise<AppChecker> = openChecker,
        ignored: string[] = [],
    ) {
        this.root = root
        this.heard = heard
        this.open = open
        this.ignored = [buildDirectory(root), ...ignored]
        this.watch(root, true)
    }

    /** A checker on the project as it stands: the one kept where it still is, or a fresh one. */
    async live(): Promise<AppChecker> {
        const kept = this.checker
        if (kept !== undefined) {
            const checker = await kept.catch(() => undefined)
            if (checker?.current()) return checker
            if (this.checker === kept) await this.drop()
        }
        this.checker ??= this.open(this.root)
        return this.checker
    }

    /** `question` asked of a live checker; a throw drops it, so the next question opens another. */
    async run<Answer>(
        question: (checker: AppChecker) => Promise<Answer>,
    ): Promise<Answer> {
        try {
            return await question(await this.live())
        } catch (thrown) {
            await this.drop()
            throw thrown
        }
    }

    /** Watches `directory` too — a linked package's, outside the root — once for the session. */
    watch(directory: string, recursive = false): void {
        if (this.watched.has(directory)) return
        this.watched.add(directory)
        const since = Date.now()
        this.watchers.push(
            watch(directory, { recursive }, (_event, filename) => {
                const path =
                    filename === null ? undefined : `${directory}/${filename}`
                if (
                    path !== undefined &&
                    this.ignored.some(
                        (directory) =>
                            path === directory ||
                            path.startsWith(`${directory}/`),
                    )
                )
                    return
                if (path !== undefined && !this.moved(path, since)) return
                this.saw(path)
            }),
        )
    }

    /**
     * Whether `path` stands anywhere but where it stood when last heard — or, heard for the first
     * time, whether it changed after `since` — recording where it does.
     */
    private moved(path: string, since: number): boolean {
        const stat = statOf(path)
        const now = standing(stat)
        const stood = this.stood.get(path)
        this.stood.set(path, now)
        if (stood !== undefined) return stood !== now
        return stat === undefined || stat.ctimeMs >= since
    }

    /** Told of a write at `path` ahead of the watchers, whose own event for it is then no move. */
    told(path: string): void {
        if (this.moved(path, 0)) this.saw(path)
    }

    /** Records a move at `path`, or one nobody could place, then tells `heard`. */
    saw(path: string | undefined): void {
        void this.checker?.then(
            (checker) => checker.saw(path),
            () => {},
        )
        this.heard()
    }

    /** Stops watching and closes the checker. */
    async close(): Promise<void> {
        for (const watcher of this.watchers) watcher.close()
        this.watchers.length = 0
        await this.drop()
    }

    private async drop(): Promise<void> {
        const dropped = this.checker
        this.checker = undefined
        try {
            await (await dropped)?.close()
        } catch {
            // Already gone, which is what closing it was for.
        }
    }
}

function statOf(path: string): Stats | undefined {
    try {
        return statSync(path)
    } catch {
        return undefined
    }
}

/** Where a file stands: its modification time and size, a directory, or gone. */
function standing(stat: Stats | undefined): string {
    if (stat === undefined) return 'gone'
    return stat.isDirectory() ? 'directory' : `${stat.mtimeMs}:${stat.size}`
}
