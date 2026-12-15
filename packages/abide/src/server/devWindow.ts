// 38.258 — `abide dev --native`'s WINDOW: the one the native app's executable opens (`openWindow`),
// in a process of its own, on the app `abide dev` serves. Its own process because the window takes
// the main thread for AppKit's wait (`appKitLoop`) and the listener needs bun's loop on its own; the
// listener spawns this once, and it outlives every app it replaces, so a save reloads the page and
// leaves the window, its frame and its menu bar extra where they are.
//
// THE LAUNCHER'S THREAD IS A STAND-IN. A built app's holds the app, the session and the updater; here
// the app is the listener's, nothing is remembered and nothing is installed, so what the window
// asks is answered as an app outside a `.app` with one start already made would answer it.

import { DEV_LAUNCHER_ADDRESS, DEV_WINDOW_ADDRESS } from '#shared/ADDRESSES.ts'
import { isDevelopRole } from '#shared/menuItem.ts'
import { messageOf } from '#shared/messageOf.ts'

import { DEV_WINDOW_HEADER } from './DEV_WINDOW_HEADER.ts'
import { reportUnexpected } from './hooks.ts'
import { requestNotificationPermission } from './nativeNotifications.ts'
import { menuBarIcon, openWindow, windowChannel } from './runNative.ts'
import type { DevWindow } from './serveDev.ts'

const given = JSON.parse(Bun.env.ABIDE_DEV_WINDOW ?? '') as DevWindow

if (Bun.isMainThread)
    await openWindow(
        given.name,
        given.version,
        await menuBarIcon(new Map(given.icons)),
    )
else {
    const { tell, listen } = windowChannel()
    listen((message) => {
        if (message.kind === 'call') {
            const answering =
                message.name === 'hasPage'
                    ? fetch(message.address, { method: 'HEAD' }).then(
                          (answered) => answered.ok,
                          () => false,
                      )
                    : message.name === 'notifications'
                      ? requestNotificationPermission()
                      : isDevelopRole(message.name)
                        ? // 38.304 — the listener holds the app, so it does what the Develop menu asks.
                          fetch(
                              `${given.origin}${DEV_WINDOW_ADDRESS}/develop/${message.name}`,
                              {
                                  method: 'POST',
                                  headers: {
                                      [DEV_WINDOW_HEADER]: given.credential,
                                  },
                              },
                          ).then(
                              (answered) => answered.text(),
                              (thrown: unknown) => messageOf(thrown),
                          )
                        : message.name === 'installCommandLine' ||
                            message.name === 'registerMcp' ||
                            message.name === 'login'
                          ? // 38.285, 38.286, 38.297 — the command line and its login are the built app's.
                            Promise.resolve(
                                'This is abide dev’s window: the command line is the built app’s — run abide build --native, and pick this in the app it writes.',
                            )
                          : // `forget` has nothing remembered to forget, and `check` no update to check.
                            Promise.resolve(undefined)
            void answering.then((value) =>
                tell({ kind: 'answer', call: message.call, value }),
            )
        } else if (message.kind === 'report') reportUnexpected(message.error)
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
    tell({ kind: 'shown', address: `${given.origin}/` })
    tell({
        kind: 'navigate',
        address: `${given.origin}${DEV_WINDOW_ADDRESS}/${given.credential}`,
    })
}
