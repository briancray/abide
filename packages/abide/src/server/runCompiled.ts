// 38.50 — A COMPILED APP'S COMMAND LINE: `abide`'s list (`commands.ts`), over the app the executable
// holds rather than one on disk, and spoken under the name it was started by — a `--platforms` build
// is `ledger-linux-x64`, and that is what a reader types.

import { type Host, runCommands } from './commands.ts'
import { launcherDataDirectory } from './config.ts'
import {
    type AppHandle,
    type AppOrigin,
    bootApp,
    bootEntered,
    enterApp,
} from './createApp.ts'
import { rememberedConnect } from './NativeSession.ts'
import { type BuildParts, builtSources } from './servedApp.ts'
import { UNVERSIONED } from './UNVERSIONED.ts'

/** What an executable's entry hands its runner of the app it holds. */
export type ExecutableOrigin = AppOrigin & {
    /** 38.281 — whether the app's two builds answer differently, read as `abide build` wrote it. */
    split: boolean
}

/**
 * `native` is whether the executable is the native app's: its commands reach the app its window
 * serves, or the one it connected to (38.280).
 */
export async function runCompiled(
    origin: ExecutableOrigin,
    parts: BuildParts,
    // 38.56 — every specifier a script `run` may import out of the executable: abide's own entries
    // and the app's `.abide` modules, each to the module it holds.
    specifiers: Record<string, () => Promise<Record<string, unknown>>>,
    native: boolean,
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
    // 38.280 — THE NATIVE APP IS ENTERED ONCE, before what its window remembers is read: that is under
    // `APP_DATA_DIR` as its `onConfig` sets it. A boot after boots in what this entered.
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
    }
    const host: Host = {
        name: process.execPath.slice(process.execPath.lastIndexOf('/') + 1),
        version: origin.package.version ?? UNVERSIONED,
        app: () => app,
        reach: native
            ? async () => {
                  await enter()
                  return rememberedConnect(launcherDataDirectory())
              }
            : undefined,
        source: undefined,
    }
    const code = await runCommands(host, Bun.argv.slice(2))
    if (code !== undefined) process.exit(code)
}
