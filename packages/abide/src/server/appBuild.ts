// THE BUILD OF THE APP UNDER A ROOT, ON DISK: where it lives (38.27), what is in it, whether there
// is one, and making one where there is not (38.100). `abide build` writes it, and a served build,
// `createApp`, the test preload and the CLI's own reads take it — every one through here, so the
// layout is spelled once and "is there a build" has one answer.
//
// THE COMPILATION IS THE MARKER. A build removes it before writing anything and writes it last, so a
// build that failed partway leaves no build — a served build builds again and says why, rather than
// booting what is left (38.100).
//
// 42.16 — UNDER `bun test`, THE BUILD IS ONE PER STATE OF THE APP'S SOURCES: its directory is named
// after a hash of what made it, so a build either matches the sources or does not exist, and every
// test process — every `--parallel` worker, every spawned child — reuses the one that does. Eight
// workers each building their own copy of a 1.3 s build waited 7–10 s apiece.

import { type Dirent, readdirSync } from 'node:fs' // bun has no directory listing of its own
import { mkdir, rename, rm, utimes, writeFile } from 'node:fs/promises' // bun exposes no directory creation, rename, removal, mtime write or exclusive create of its own
import { dirname } from 'node:path' // bun exposes no path helpers of its own

import type { Build } from '#shared/BUILDS.ts'

import { ABIDE_DIRECTORY } from './ABIDE_DIRECTORY.ts'
import type { Compilation } from './abideModules.ts'
import type { AppSources } from './answerRequest.ts'
import { buildDirectory } from './buildDirectory.ts'
import { defaultBuild } from './buildsOf.ts'
import { isDirectory } from './isDirectory.ts'
import { isRunning } from './isRunning.ts'
import type { Manifest } from './manifestOf.ts'
import { namesUnder } from './namesUnder.ts'
import { packageDirectory } from './packageDirectory.ts'
import { skipped } from './placement.ts'
import { ran } from './ran.ts'
import { builtSources, serveApp, type ServedApp } from './servedApp.ts'
import { writeWhole } from './writeWhole.ts'

/** What builds the app under `root` into `out`, as `build` carries it: spawned, or the CLI's own. */
export type Builder = (
    root: string,
    out: string,
    build: Build,
) => Promise<unknown>

/** Where each part of one build in `out` is. */
export type BuildFiles = {
    /** 38.269 — the build's own directory in `out`, named for it: two builds never write one file. */
    directory: string
    /** The compilation — every `.abide` compiled, and the build's tables — and the marker. */
    compilation: string
    /** 38.5 — beside the bundle rather than in it: everything under `client` is the browser's. */
    manifest: string
    /** The browser bundle, each file beside its precompressed copies (38.5). */
    client: string
    /** 38.18 — every `public` directory, each file at its address. */
    published: string
}

// The unbundled build, spawned rather than imported: the compiler is not reachable from the server
// seam, and `abide build` compiles an executable on top of it that nothing here runs.
const UNBUNDLED_BUILD = `${ABIDE_DIRECTORY}src/compiler/unbundledBuild.ts`
const POLL_MS = 50
// 42.22 — the test builds kept, by when a process last asked for one. More than one, so a suite
// still running on the sources as they were keeps its build while an edit makes the next.
const KEPT_BUILDS = 4

// One lookup per app per test process, however many files in it call `createApp`.
const TEST_BUILDS = new Map<string, Promise<string>>()

export function buildFiles(out: string, build: Build): BuildFiles {
    const directory = `${out}/${build}`
    return {
        directory,
        compilation: `${directory}/compilation.json`,
        manifest: `${directory}/manifest.json`,
        client: `${directory}/client`,
        published: `${directory}/public`,
    }
}

/**
 * The files a build into `out` writes, its previous marker removed first — so that from here until
 * `markBuild`, `out` holds no build.
 */
export async function unmarkedBuild(
    out: string,
    build: Build,
): Promise<BuildFiles> {
    const files = buildFiles(out, build)
    await rm(files.compilation, { force: true })
    return files
}

/** Ends a build: its compilation, written whole and last, is what says there is one. */
export function markBuild(
    files: BuildFiles,
    compilation: Compilation,
): Promise<void> {
    return writeWhole(files.compilation, JSON.stringify(compilation))
}

/** What `build` in `out` holds beside its compilation: the manifest, and every file it serves. */
export async function builtFiles(
    out: string,
    build: Build,
): Promise<{
    manifest: Manifest
    client: Map<string, string>
    published: Map<string, string>
}> {
    const files = buildFiles(out, build)
    return {
        manifest: (await Bun.file(files.manifest).json()) as Manifest,
        client: pathsUnder(files.client),
        published: pathsUnder(files.published),
    }
}

/**
 * `wanted`, the build in `out`, served to this process's imports, with the sources an `App` is booted
 * over — or `undefined` where `out` holds no such build and `build` made none.
 *
 * 38.6 — what a served build boots: no compiler is loaded, and every `.abide` the app imports is
 * answered out of what the build compiled. 38.100 — AN APP NOBODY BUILT IS BUILT, by `build`,
 * rather than refused; `undefined` builds nothing, for a reader aimed at a build already there.
 * 42.23 — `wanted` defaults to the build `createApp` boots given none.
 */
export async function servedBuild(
    root: string,
    out: string,
    build: Builder | undefined,
    wanted: Build = defaultBuild(root),
): Promise<(ServedApp & { load: () => Promise<AppSources> }) | undefined> {
    const marker = buildFiles(out, wanted).compilation
    let compilation = await markedCompilation(marker)
    if (build !== undefined && compilation === undefined) {
        await build(root, out, wanted)
        compilation = await markedCompilation(marker)
    }
    if (compilation === undefined) return undefined
    // Read beside the table's import rather than after it; a boot that never loads drops it.
    const files = builtFiles(out, wanted)
    files.catch(() => {})
    const served = await serveApp(root, compilation)
    return {
        ...served,
        load: async () =>
            builtSources({
                table: served.table,
                handlers: served.table.handlers,
                ...(await files),
            }),
    }
}

/**
 * The compilation the build in `out` marked itself with, or `undefined` where there is none.
 *
 * A FRESH HANDLE each read: one taken before a build wrote the file reads it as empty.
 */
async function markedCompilation(
    marker: string,
): Promise<Compilation | undefined> {
    const file = Bun.file(marker)
    return (await file.exists())
        ? ((await file.json()) as Compilation)
        : undefined
}

/** The unbundled build of the app under `root` into `out`, as `build` carries it, in a process of its own. */
export async function spawnedBuild(
    root: string,
    out: string,
    build: Build,
): Promise<void> {
    await ran([
        process.execPath,
        UNBUNDLED_BUILD,
        '--root',
        root,
        '--out',
        out,
        `--${build}`,
    ]).catch((thrown: Error) => {
        throw new Error(
            `abide: could not build the app under ${root}.\n${thrown.message}`,
        )
    })
}

/** The hash of each root's sources this process took, by root. */
const TEST_HASHES = new Map<string, Promise<string>>()

/**
 * Where this process reads the build of the app under `root` from: its `buildDirectory`, or — `fresh`,
 * which `bun test` is (42.16) — the build of its sources as they stand, made if no process has.
 */
export async function processBuild(
    root: string,
    fresh = process.env.NODE_ENV === 'test',
    build: Build = defaultBuild(root),
): Promise<string> {
    if (!fresh) return buildDirectory(root)
    let built = TEST_BUILDS.get(`${build}:${root}`)
    if (built === undefined) {
        // UNDER `node_modules`, so a bare import in the built modules resolves as it does from the
        // app, and so it is ignored wherever `node_modules` is.
        // One hash of the sources per root, whichever build asks first: both builds are made of them.
        let hashed = TEST_HASHES.get(root)
        if (hashed === undefined) {
            hashed = sourceHash(root)
            TEST_HASHES.set(root, hashed)
        }
        built = hashed.then((key) =>
            sharedBuild(
                `${packageDirectory(root)}/node_modules/.cache/abide`,
                `build-${build}-${key}`,
                (out) => spawnedBuild(root, out, build),
            ),
        )
        TEST_BUILDS.set(`${build}:${root}`, built)
    }
    return built
}

/** Every file under `directory`, by the name below it to its path. */
function pathsUnder(directory: string): Map<string, string> {
    const paths = new Map<string, string>()
    for (const name of namesUnder(directory))
        paths.set(name, `${directory}/${name}`)
    return paths
}

/**
 * `builds/key`, made by `build` in exactly one process however many ask at once.
 *
 * THE FIRST TO CREATE `key.lock` BUILDS — an exclusive create is atomic, so one process wins — into
 * a staging directory renamed into place, so nothing reads a half-written build. The rest wait for
 * it, and take the lock over if the process holding it has ended.
 */
export async function sharedBuild(
    builds: string,
    key: string,
    build: (out: string) => Promise<void>,
): Promise<string> {
    const out = `${builds}/${key}`
    const lock = `${out}.lock`
    await mkdir(builds, { recursive: true })
    for (;;) {
        if (await isDirectory(out)) {
            const now = new Date()
            await utimes(out, now, now)
            await sweep(builds, key)
            return out
        }
        if (await claim(lock)) {
            try {
                if (!(await isDirectory(out))) await buildInto(out, build)
            } finally {
                await rm(lock, { force: true })
            }
            await sweep(builds, key)
            return out
        }
        if (await holderEnded(lock)) await rm(lock, { force: true })
        else await Bun.sleep(POLL_MS)
    }
}

async function buildInto(
    out: string,
    build: (out: string) => Promise<void>,
): Promise<void> {
    const staging = `${out}.tmp-${process.pid}`
    await rm(staging, { recursive: true, force: true })
    try {
        await build(staging)
        await rename(staging, out)
    } catch (thrown) {
        await rm(staging, { recursive: true, force: true })
        // TWO HOLDERS, where one took over a lock the other had just taken over: the first rename
        // stands, and it is the same build.
        if (await isDirectory(out)) return
        throw thrown
    }
}

/**
 * A hash of everything a build of the app under `root` is made from.
 *
 * The app's files, its package's manifest and tsconfig and the lockfile above them, the framework's
 * own source, and `root` itself, since a build carries the paths it was made at.
 */
export async function sourceHash(root: string): Promise<string> {
    const app = packageDirectory(root)
    const paths = [
        ...filesUnder(root),
        ...filesUnder(`${ABIDE_DIRECTORY}src`),
        ...filesUnder(`${ABIDE_DIRECTORY}bin`),
        `${app}/package.json`,
        `${app}/tsconfig.json`,
        // Its `[serve.static] plugins` are in the client build (`appPlugins`).
        `${app}/bunfig.toml`,
    ]
    const lockfile = await lockfileAbove(app)
    if (lockfile !== undefined) paths.push(lockfile)
    const contents = await Promise.all(
        paths.map((path) =>
            Bun.file(path)
                .bytes()
                .catch(() => undefined),
        ),
    )
    const hasher = new Bun.CryptoHasher('sha256')
    hasher.update(root)
    for (let at = 0; at < paths.length; at += 1) {
        const bytes = contents[at]
        if (bytes === undefined) continue
        hasher.update(paths[at] as string)
        hasher.update(bytes)
    }
    return hasher.digest('hex').slice(0, 16)
}

// Sorted, so the hash does not depend on the order a directory lists in. A walk that prunes as
// `placement`'s walks do (`skipped`): dot entries, `node_modules` and what a toolchain wrote are
// never entered — none is the app's source, and a cargo `target/` alone is thousands of files.
function filesUnder(directory: string): string[] {
    const found: string[] = []
    const walk = (at: string, below: string): void => {
        let entries: Dirent[]
        try {
            entries = readdirSync(at, { withFileTypes: true })
        } catch (thrown) {
            // A directory that is not there holds nothing; anything else is a failure to report.
            if ((thrown as NodeJS.ErrnoException).code === 'ENOENT') return
            throw thrown
        }
        for (const entry of entries) {
            const path = below === '' ? entry.name : `${below}/${entry.name}`
            if (skipped(entry.name, path)) continue
            if (entry.isDirectory()) walk(`${at}/${entry.name}`, path)
            else found.push(`${directory}/${path}`)
        }
    }
    walk(directory, '')
    return found.sort()
}

async function lockfileAbove(directory: string): Promise<string | undefined> {
    for (let at = directory; ; at = dirname(at)) {
        for (const name of ['bun.lock', 'bun.lockb'])
            if (await Bun.file(`${at}/${name}`).exists()) return `${at}/${name}`
        if (dirname(at) === at) return undefined
    }
}

async function claim(lock: string): Promise<boolean> {
    try {
        await writeFile(lock, String(process.pid), { flag: 'wx' })
        return true
    } catch (thrown) {
        if ((thrown as { code?: string | undefined }).code === 'EEXIST')
            return false
        throw thrown
    }
}

async function holderEnded(lock: string): Promise<boolean> {
    const text = await Bun.file(lock)
        .text()
        .catch(() => undefined)
    // Gone is not ended: the holder finished, and the next pass finds its build.
    if (text === undefined) return false
    // Empty is a holder between creating the lock and writing its pid.
    return text !== '' && !isRunning(Number(text))
}

/** Removes every build but `kept` and the most recently used after it, and what an ended process left half-made. */
async function sweep(builds: string, kept: string): Promise<void> {
    const removals: Promise<void>[] = []
    const finished: { name: string; usedAt: number }[] = []
    for (const name of new Bun.Glob('*').scanSync({
        cwd: builds,
        onlyFiles: false,
    })) {
        if (name === kept || name.endsWith('.lock')) continue
        const staged = /\.tmp-(\d+)$/.exec(name)
        if (staged !== null) {
            if (!isRunning(Number(staged[1])))
                removals.push(
                    rm(`${builds}/${name}`, { recursive: true, force: true }),
                )
            continue
        }
        const found = await Bun.file(`${builds}/${name}`)
            .stat()
            .catch(() => undefined)
        if (found !== undefined) finished.push({ name, usedAt: found.mtimeMs })
    }
    finished.sort((left, right) => right.usedAt - left.usedAt)
    for (let at = KEPT_BUILDS - 1; at < finished.length; at++)
        removals.push(
            rm(`${builds}/${(finished[at] as { name: string }).name}`, {
                recursive: true,
                force: true,
            }),
        )
    await Promise.all(removals)
}
