// AN APP BUILT AND SERVED BY THE CLI, as an author runs it — for the files whose contract only
// holds across the real process boundary: a browser's call, a cookie, a response streamed off the
// served build. The app is a temporary module, so `removeTemporaryModules` takes it away.

import { expect } from 'bun:test'

import { spawned } from '@abide/harness/gate'

import type { Compilation } from '#server/abideModules.ts'
import { buildFiles, servedBuild, spawnedBuild } from '#server/appBuild.ts'
import { buildDirectory } from '#server/buildDirectory.ts'
import type { MountRow } from '#server/mountHandlers.ts'

import { temporaryModule } from './temporaryModule.ts'

export const BIN = Bun.fileURLToPath(
    new URL('../bin/abide.ts', import.meta.url),
)

// The unbundled build alone, which `abide build` compiles an executable on top of: what a test
// serving an app needs, at a fraction of the time and none of the hundred megabytes.
export const UNBUNDLED_BUILD = Bun.fileURLToPath(
    new URL('../src/compiler/unbundledBuild.ts', import.meta.url),
)

// The shell and the package every fixture needs, under `files`. No tsconfig: an app without one is
// typed against the default project (38.30), which is the path an author starting out takes.
export function appFixture(files: Record<string, string>): string {
    return temporaryModule({
        'package.json': JSON.stringify({
            name: 'fixture',
            type: 'module',
            imports: { '#src/*': './*' },
        }),
        ...files,
    })
}

/** The one stylesheet a build of `app` wrote, as text. */
export async function builtStylesheet(app: string): Promise<string> {
    const { client } = buildFiles(buildDirectory(app), 'web')
    const sheets = [...new Bun.Glob('*.css').scanSync(client)]
    expect(sheets.length).toBe(1)
    return Bun.file(`${client}/${sheets[0]}`).text()
}

// The unbundled build of `app` into `out`. `flags` are laid after the script's own.
export function buildApp(
    app: string,
    out = buildDirectory(app),
    flags: string[] = [],
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
    return spawned(
        ['bun', UNBUNDLED_BUILD, '--root', app, '--out', out, ...flags],
        { deadline: 110_000 },
    )
}

// `files` run by a `bun test` of its own, each test under the gate's kind of deadline: bun's 5 s times
// the work on a loaded machine rather than ending a hang.
export function bunTest(
    files: string[],
    options?: Parameters<typeof spawned>[1],
): ReturnType<typeof spawned> {
    return spawned(['bun', 'test', '--timeout=100000', ...files], {
        deadline: 110_000,
        ...options,
    })
}

// `abide` with no command on a built app (38.53), on a port the OS picks — answered once it has
// printed where. Its input is closed, which leaves it serving (38.55). `flags` are laid after the
// command's own.
export async function startApp(
    app: string,
    env: Record<string, string | undefined> = process.env,
    out = buildDirectory(app),
    flags: string[] = [],
): Promise<{ base: string; stop: () => void }> {
    const server = Bun.spawn(
        ['bun', BIN, '--root', app, '--out', out, '--port', '0', ...flags],
        // THE ENVIRONMENT AS IT STANDS, which a spawn does not take by default: bun hands a child
        // the one this process started with, so a test that set a variable would not reach it.
        { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe', env },
    )
    // `SIGKILL`, which no handler takes: the served app catches `SIGTERM` to stop the app (37.11), and a
    // test that failed with the app mid-stop would leave the process serving.
    return {
        base: await addressOf(server),
        stop: () => server.kill('SIGKILL'),
    }
}

// The origin `abide` or `abide dev` printed. Read rather than assumed — and a boot that fails
// says so here rather than leaving every request after it to time out against a socket nothing is on.
// `told` is the child's stderr, for a caller already reading it. A `'pipe'` nobody reads does not
// stall the child: bun drains it into memory itself — 32 MB written to stderr by a handler under
// `startApp` was answered all the same.
export async function addressOf(
    child: Bun.Subprocess,
    told: () => Promise<string> = () =>
        new Response(child.stderr as ReadableStream<Uint8Array>).text(),
): Promise<string> {
    let seen = ''
    for await (const chunk of child.stdout as ReadableStream<Uint8Array>) {
        seen += new TextDecoder().decode(chunk)
        // ENDED, not just begun: a color code (`FORCE_COLOR`) or a chunk boundary right after the
        // port would otherwise land in the origin — an escape `new URL` refuses, or a port cut short.
        const found = /http:\/\/[^\s\x1b/]+(?=[\s\x1b/])/.exec(seen)
        if (found) return new URL(found[0]).origin
    }
    throw new Error(`abide printed no address: ${seen}${await told()}`)
}

// A one-shot script run to its end, answered with the last line it printed, parsed: the scripts a
// test spawns as a client say what they saw as one line of JSON, after whatever else they log. One
// that exits otherwise than 0 is a failure whatever it printed.
export async function lastLinePrinted<Parsed>(
    command: string[],
    options?: Parameters<typeof spawned>[1],
): Promise<Parsed> {
    const ran = await spawned(command, options)
    if (ran.exitCode !== 0)
        throw new Error(
            `\`${command.join(' ')}\` exited ${ran.exitCode}: ${ran.stdout}${ran.stderr}`,
        )
    return JSON.parse(ran.stdout.trim().split('\n').at(-1) as string) as Parsed
}

// Both, for a file that only needs the app running. `env` is the server's alone: a flag a file
// sets on `process.env` outlives the file, and reaches every app served after it in that worker.
export async function serveApp(
    files: Record<string, string>,
    env: Record<string, string | undefined> = process.env,
    flags: string[] = [],
): Promise<{ app: string; base: string; stop: () => void }> {
    const app = appFixture(files)
    // 38.267 — the build the shell serves under `--macos` is the one built under it.
    const built = await buildApp(
        app,
        undefined,
        flags.filter((flag) => flag === '--macos'),
    )
    if (built.exitCode !== 0)
        throw new Error(`abide build failed: ${built.stderr}`)
    return { app, ...(await startApp(app, env, undefined, flags)) }
}

// WHAT A BUILD KEPT, read as the served build reads it: each `.abide` compiled and each rpc file's
// face, by its path below the app.
export async function builtCompilation(
    app: string,
    out = buildDirectory(app),
): Promise<Compilation> {
    return (await Bun.file(
        buildFiles(out, 'web').compilation,
    ).json()) as Compilation
}

// The handler table a build wrote, served to this process as `abide` serves it.
export async function builtHandlers(
    app: string,
    out = buildDirectory(app),
): Promise<MountRow[]> {
    return (await servedBuild(app, out, spawnedBuild))?.table.handlers ?? []
}

// 16.2 — a module of handlers sharing state, as rpc files: the module under the directory's
// `lib`, and one file per `export const` re-exporting that binding as its default, so the values the
// handlers share stay one module's.
export function rpcFiles(
    directory: string,
    module: string,
): Record<string, string> {
    // `''` is the app's root.
    const at = directory === '' ? '' : `${directory}/`
    const files: Record<string, string> = { [`${at}lib/handlers.ts`]: module }
    for (const [, name] of module.matchAll(/^export const (\w+)/gm))
        files[`${at}${name}.rpc.ts`] =
            `import { ${name} } from './lib/handlers.ts'\n\nexport default ${name}\n`
    return files
}
