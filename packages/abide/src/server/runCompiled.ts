// 38.50 — A COMPILED APP'S COMMAND LINE: `abide`'s list (`commands.ts`), over the app the executable
// holds rather than one on disk, and spoken under the name it was started by — one of several
// `--target` names is `ledger-linux-x64`, and that is what a reader types.

import { basename } from 'node:path' // bun has no path utilities of its own

import { appOf } from './appOf.ts'
import { type Host, runCommands } from './commands.ts'
import { launcherDataDirectory, publicUrl } from './config.ts'
import {
    type AppHandle,
    type AppOrigin,
    bootApp,
    bootEntered,
    enterApp,
} from './createApp.ts'
import { sendWindowSeal } from './heldSeals.ts'
import type { ExecutableRelease } from './hostUpdates.ts'
import {
    launchedServer,
    rememberedConnect,
    rememberedSeal,
    servedNow,
} from './NativeSession.ts'
import { opened } from './opened.ts'
import { type BuildParts, builtSources } from './servedApp.ts'
import { UNVERSIONED } from './UNVERSIONED.ts'

/** What an executable's entry hands its runner of the app it holds. */
export type ExecutableOrigin = AppOrigin & {
    /** 38.278 — whether the app's builds answer differently, read as `abide build` wrote it. */
    split: boolean
}

/**
 * `native` is whether the executable is the native app's: its commands reach the app its window
 * serves, or the one it connected to (38.277).
 */
export async function runCompiled(
    origin: ExecutableOrigin,
    parts: BuildParts,
    // 38.56 — every specifier a script `run` may import out of the executable: abide's own entries
    // and the app's `.abide` modules, each to the module it holds.
    specifiers: Record<string, () => Promise<Record<string, unknown>>>,
    native: boolean,
    release?: ExecutableRelease,
): Promise<void> {
    // REGISTERED AT START AND LOADED ON FIRST IMPORT: an app module a script never names never
    // runs its top level, as it would not under `abide run`.
    Bun.plugin({
        name: 'abide:compiled-specifiers',
        setup(build) {
            for (const [name, load] of Object.entries(specifiers))
                build.module(name, async () => ({
                    exports: await load(),
                    loader: 'object',
                }))
        },
    })
    const load = () => builtSources(parts)
    // 38.277 — THE NATIVE APP IS ENTERED ONCE, before what its window remembers is read: that is under
    // `ABIDE_DATA_DIR` as its `onConfig` sets it. A boot after boots in what this entered.
    let entered: Promise<void> | undefined
    const enter = (): Promise<void> => (entered ??= enterApp(origin))
    // 38.49 — THE APP IT HOLDS, whatever the flags say.
    const app: AppHandle = {
        package: origin.package,
        handlers: async () => parts.handlers,
        boot: native
            ? async () => {
                  await enter()
                  return bootEntered(load)
              }
            : async () => bootApp(origin, load),
        build: origin.build,
        split: origin.split,
        publicUrl: async () => {
            await enter()
            return publicUrl()
        },
    }
    const host: Host = {
        name: basename(process.execPath, '.exe'),
        version: origin.package.version ?? UNVERSIONED,
        app: () => app,
        reach: native
            ? async () => {
                  await enter()
                  return reachedNatively(launcherDataDirectory())
              }
            : undefined,
        source: undefined,
        release,
    }
    const code = await runCommands(host, Bun.argv.slice(2))
    if (code !== undefined) process.exit(code)
}

// 38.281 — how long the app opened for a command has to start serving: a boot, not a build.
const LAUNCH_TIMEOUT_MILLISECONDS = 30_000

/**
 * What a command of the native app's executable reaches, its window's data under `directory`: the app
 * its launcher connected to last (38.277), else the server it serves (38.280) — the app opened in the
 * background where it serves none (38.281) — else, from a Mac executable outside a `.app`, nothing,
 * and the build is booted here. The server it serves is sent the seal its window is signed in with (38.361).
 */
export async function reachedNatively(
    directory: string,
): Promise<string | undefined> {
    const connected = await rememberedConnect(directory)
    if (connected !== undefined) return connected
    const bundle = appOf(process.execPath)
    // The Mac's executable outside a `.app` is a headless one, with no app to open; on Linux and
    // Windows the executable is the native app itself, opened as its own process with no command.
    const opening =
        bundle !== undefined
            ? // `-g`: opened in the background, its window not brought to the front.
              () => opened(bundle, ['-g'])
            : process.platform === 'darwin'
              ? undefined
              : () =>
                    Bun.spawn([process.execPath], {
                        stdio: ['ignore', 'ignore', 'ignore'],
                        detached: true,
                    }).unref()
    const served =
        opening === undefined
            ? await servedNow(directory)
            : await launchedServer(
                  directory,
                  opening,
                  LAUNCH_TIMEOUT_MILLISECONDS,
              )
    if (served !== undefined)
        sendWindowSeal(served, () => rememberedSeal(directory))
    return served
}
