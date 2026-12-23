// 38.70 — THE WINDOW'S HALF OF THE NATIVE APP, apart from `runNative` so `abide dev --macos`'s window
// (`devWindow`) loads it without the built app's launcher: the main thread's `openWindow`, the launcher's
// thread's end of it (`windowChannel`), and the messages the two threads post — `ToWindow` and
// `ToLauncher`, each message to the window followed by a wake, since the main thread hears nothing
// until one.

import type { DevelopRole } from '#shared/menuItem.ts'
import { MENU_BAR_ICONS, type MenuBarIcons } from '#shared/NATIVE_FILES.ts'

import { answerCall } from './answerCall.ts'
import { openWakePort } from './appKitLoop.ts'
import { reportUnexpected } from './hooks.ts'
import type { Launcher } from './launcherOptions.ts'
import type { MenuBarIcon } from './menuBarExtra.ts'
import { requestNotificationPermission } from './nativeNotifications.ts'
import type { Staged } from './NativeUpdater.ts'
import { type LauncherThread, openNativeWindow } from './openNativeWindow.ts'
import { wakeWindow } from './wakeWindow.ts'

/** What the launcher's thread tells the window. */
export type ToWindow =
    | {
          kind: 'open'
          options: Launcher
          base: string
          background: [number, number, number] | null
          updates: boolean
          /** 38.301 — `abide dev`'s Develop menu, and whether it pulls from production. */
          develop: { production: boolean } | undefined
      }
    | { kind: 'navigate'; address: string }
    | { kind: 'shown'; address: string | undefined }
    | { kind: 'staged'; staged: Staged | undefined }
    /** 38.352 — why the last update read was refused, or that one since was not. */
    | { kind: 'refused'; reason: string | undefined }
    /** 38.292, 38.294, 38.330 — what `APP_URL` offers: the login item's label, and whether updates are read. */
    | { kind: 'offered'; login: string | undefined; updates: boolean }
    | { kind: 'answer'; call: number; value: unknown }
    | { kind: 'ended'; code: number }

/** What the window tells the launcher's thread; the first is where to wake it. */
type ToLauncher =
    | { kind: 'wake'; port: number }
    | {
          kind: 'call'
          call: number
          name:
              | 'check'
              | 'forget'
              | 'hasPage'
              | 'notifications'
              | 'installCommandLine'
              | 'registerMcp'
              | 'login'
              | DevelopRole
          address: string
      }
    | { kind: 'background'; color: [number, number, number] }
    | { kind: 'report'; error: unknown }
    | { kind: 'nudge' }
    | { kind: 'quit'; reopen: boolean }

/** A call the window asks the launcher's thread, by name. */
export type WindowCall = Extract<ToLauncher, { kind: 'call' }>

/**
 * How a host answers each call the window asks: every name, so a call added to `ToLauncher` fails
 * to typecheck in whichever host — the built app here, `abide dev`'s in `devWindow` — forgot it.
 */
export type WindowCalls = Record<
    WindowCall['name'],
    (message: WindowCall) => Promise<unknown>
>

/** What every host answers alike. */
export const SHARED_WINDOW_CALLS = {
    hasPage: (message: WindowCall) =>
        fetch(message.address, { method: 'HEAD' }).then(
            (answered) => answered.ok,
            () => false,
        ),
    // 38.190.
    notifications: () => requestNotificationPermission(),
} satisfies Partial<WindowCalls>

/**
 * The main thread: starts the launcher's thread on this same entry, opens the window on what it
 * answers, and from then on is AppKit's. `abide dev --macos`'s window (`devWindow`) is this too,
 * over a launcher's thread of its own.
 */
export async function openWindow(
    appName: string,
    version: string,
    icon: MenuBarIcon | undefined,
): Promise<void> {
    const thread = new Worker(Bun.main)
    const tell = (message: ToLauncher): void => thread.postMessage(message)
    tell({ kind: 'wake', port: openWakePort() })
    // Each call's answer, by the number it was posted with.
    const answers = new Map<number, (value: unknown) => void>()
    let calls = 0
    const call = <Answer>(
        name: WindowCall['name'],
        address = '',
    ): Promise<Answer> =>
        new Promise((answered) => {
            calls += 1
            answers.set(calls, answered as (value: unknown) => void)
            tell({ kind: 'call', call: calls, name, address })
        })
    let navigate: ((address: string) => void) | undefined
    const launcher: LauncherThread = {
        shown: undefined,
        updates: undefined,
        login: undefined,
        develop: undefined,
        onOffered: () => {},
        forget: () => call('forget'),
        hasPage: (address) => call('hasPage', address),
        requestNotifications: () => call('notifications'),
        perform: (role) => call(role),
        rememberBackground: (color) => tell({ kind: 'background', color }),
        quit: (reopen) => tell({ kind: 'quit', reopen }),
        report: (error) =>
            tell({
                kind: 'report',
                error:
                    error instanceof Error ? error : new Error(String(error)),
            }),
    }
    await new Promise<void>((resolve, reject) => {
        // A launcher's thread that fails before the window opens ends the process with its error.
        thread.onerror = (event) =>
            reject(event.error ?? new Error(event.message))
        thread.onmessage = ({ data }: MessageEvent<ToWindow>) => {
            if (data.kind === 'open') {
                launcher.develop = data.develop
                if (data.updates)
                    launcher.updates = {
                        staged: undefined,
                        refused: undefined,
                        // 38.330 — until the launcher's thread has read what `APP_URL` offers.
                        offered: false,
                        check: () => call('check'),
                        nudge: () => tell({ kind: 'nudge' }),
                        onStaged: () => {},
                        onRefused: () => {},
                    }
                navigate = openNativeWindow(
                    appName,
                    version,
                    data.options,
                    data.base,
                    data.background,
                    launcher,
                    icon,
                )
                resolve()
            } else if (data.kind === 'navigate') navigate?.(data.address)
            else if (data.kind === 'shown') launcher.shown = data.address
            else if (data.kind === 'offered') {
                launcher.login = data.login
                if (launcher.updates !== undefined)
                    launcher.updates.offered = data.updates
                launcher.onOffered()
            } else if (
                data.kind === 'staged' &&
                launcher.updates !== undefined
            ) {
                launcher.updates.staged = data.staged
                launcher.updates.onStaged()
            } else if (
                data.kind === 'refused' &&
                launcher.updates !== undefined
            ) {
                launcher.updates.refused = data.reason
                launcher.updates.onRefused()
            } else if (data.kind === 'answer') {
                answers.get(data.call)?.(data.value)
                answers.delete(data.call)
            } else if (data.kind === 'ended') process.exit(data.code)
        }
    })
}

/**
 * 38.166 — what the menu bar extra is drawn from: the first of `icons` the app publishes — the public
 * `/icon-menubar.png` as a template the platform tints, else `/icon.png` as it is — else nothing.
 */
export async function menuBarIcon(
    published: Map<string, string>,
    icons: MenuBarIcons = MENU_BAR_ICONS,
): Promise<MenuBarIcon | undefined> {
    for (const [address, template] of icons) {
        const path = published.get(address.slice(1))
        if (path !== undefined)
            return { bytes: await Bun.file(path).bytes(), template }
    }
    return undefined
}

/**
 * The launcher's thread's end of the window: `tell` posts and wakes it, and `listen` answers each
 * call from `calls` (`answerCall`) and hands `hear` the rest — what the window asked before anything
 * listened, first. `abide dev --macos`'s window (`devWindow`) speaks the same.
 */
export function windowChannel(): {
    tell: (message: ToWindow) => void
    listen: (
        calls: WindowCalls,
        hear: (message: Exclude<ToLauncher, { kind: 'wake' | 'call' }>) => void,
    ) => void
} {
    // A native app outlives a fault in it: it is reported, and the window stays.
    process.on('unhandledRejection', reportUnexpected)
    process.on('uncaughtException', reportUnexpected)
    const parent = globalThis as unknown as {
        postMessage(message: ToWindow): void
        onmessage: ((event: MessageEvent<ToLauncher>) => void) | null
    }
    // What the window asks before this thread can answer, heard once it can.
    const heard: Exclude<ToLauncher, { kind: 'wake' }>[] = []
    let hear = (message: (typeof heard)[number]): void =>
        void heard.push(message)
    let wakePort = 0
    parent.onmessage = ({ data }) => {
        if (data.kind === 'wake') wakePort = data.port
        else hear(data)
    }
    const tell = (message: ToWindow): void => {
        parent.postMessage(message)
        if (wakePort !== 0) wakeWindow(wakePort)
    }
    // 38.180 — a worker's `process.exit` ends the worker alone: the process ends with it, however it
    // came — the app's own, or a quit.
    process.on('exit', (code) => tell({ kind: 'ended', code }))
    return {
        tell,
        listen(calls, given) {
            hear = (message) => {
                if (message.kind === 'call')
                    void answerCall(calls, message, tell)
                else given(message)
            }
            for (const message of heard.splice(0)) hear(message)
        },
    }
}
