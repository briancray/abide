// 38.258 — `abide dev`'s WINDOW: the one the native app's executable opens (`openWindow`),
// in a process of its own, on the app `abide dev` serves. Its own process because the window takes
// the main thread for its toolkit's wait (`appKitLoop` on the Mac) and the listener needs bun's loop
// on its own; the listener spawns this once, and it outlives every app it replaces, so a save
// reloads the page and leaves the window, its frame and its menu bar extra where they are.
//
// THE LAUNCHER'S THREAD IS A STAND-IN. A built app's holds the app, the session and the updater; here
// the app is the listener's, nothing is remembered and nothing is installed, so what the window
// asks is answered as an app outside a `.app` with one start already made would answer it.

import {
    DEV_DEVELOP_ADDRESS,
    DEV_LAUNCHER_ADDRESS,
    DEV_WINDOW_ADDRESS,
} from '#shared/ADDRESSES.ts'
import { BUILDS, isNativeBuild, NATIVE_SYSTEMS } from '#shared/BUILDS.ts'
import { messageOf } from '#shared/messageOf.ts'
import { DEV_MENU_BAR_ICONS } from '#shared/NATIVE_FILES.ts'

import { DEV_WINDOW_HEADER } from './DEV_WINDOW_HEADER.ts'
import { reportUnexpected } from './hooks.ts'
import { openedAddress } from './menuBar.ts'
import { menuBarIcon } from './menuBarIcon.ts'
import type { DevWindow } from './serveDev.ts'
import {
    openWindow,
    SHARED_WINDOW_CALLS,
    type WindowCall,
    type WindowCalls,
    windowChannel,
} from './windowThread.ts'

const given = JSON.parse(Bun.env.ABIDE_DEV_WINDOW ?? '') as DevWindow

if (Bun.isMainThread)
    await openWindow(
        given.name,
        given.version,
        await menuBarIcon(new Map(given.icons), DEV_MENU_BAR_ICONS),
    )
else {
    // 38.301 — the listener holds the app, so it does what the Develop menu asks.
    const develop = (message: WindowCall): Promise<unknown> =>
        fetch(`${given.origin}${DEV_DEVELOP_ADDRESS}/${message.name}`, {
            method: 'POST',
            headers: { [DEV_WINDOW_HEADER]: given.credential },
        }).then(
            (answered) => answered.text(),
            (thrown: unknown) => messageOf(thrown),
        )
    // The native build of this machine, which is the one `abide dev` opened a window for.
    const made = BUILDS.find(
        (build) =>
            isNativeBuild(build) &&
            NATIVE_SYSTEMS[build].process === process.platform,
    )
    // 38.282, 38.283, 38.294 — the command line and its login are the built app's.
    const builtOnly = async (): Promise<string> =>
        `This is abide dev’s window: the command line is the built app’s — run abide build --${made}, and pick this in the app it writes.`
    // `forget` has nothing remembered to forget, and `check` no update to check.
    const nothing = async (): Promise<undefined> => undefined
    const calls: WindowCalls = {
        ...SHARED_WINDOW_CALLS,
        clearData: develop,
        pullInstalled: develop,
        pullProduction: develop,
        showData: develop,
        installCommandLine: builtOnly,
        registerMcp: builtOnly,
        login: builtOnly,
        forget: nothing,
        check: nothing,
    }
    const { tell, listen } = windowChannel()
    const shown = `${given.origin}/`
    listen(calls, (message) => {
        if (message.kind === 'report') reportUnexpected(message.error)
        // 38.355.
        else if (message.kind === 'opened')
            tell({
                kind: 'navigate',
                address: openedAddress(message.url, shown),
            })
        // The listener hears the process end and ends `abide dev` with it.
        else if (message.kind === 'quit') process.exit(0)
    })
    tell({
        kind: 'open',
        options: given.options,
        base: `${given.origin}${DEV_LAUNCHER_ADDRESS}`,
        background: null,
        updates: false,
        develop: given.develop,
    })
    tell({ kind: 'shown', address: shown })
    tell({
        kind: 'navigate',
        address: `${given.origin}${DEV_WINDOW_ADDRESS}/${given.credential}`,
    })
}
