// 38.70 — THE WINDOW'S HALF OF THE NATIVE APP, apart from `runNative` so `abide dev`'s window
// (`devWindow`) loads it without the built app's launcher: the main thread's `openWindow`, the launcher's
// thread's end of it (`windowChannel`), and the messages the two threads post — `ToWindow` and
// `ToLauncher`, each message to the window followed by a wake, since the main thread hears nothing
// until one.
//
// ONE PROTOCOL, A HOST PER PLATFORM: the window is AppKit's on macOS, GTK's on Linux and Win32's on
// Windows, each loaded by its platform alone — every one of them binds its system's libraries as it
// is imported, which another platform does not have.

import type { DevelopRole } from '#shared/menuItem.ts'

import { answerCall } from './answerCall.ts'
import { reportUnexpected } from './hooks.ts'
import type { Launcher } from './launcherOptions.ts'
import type { MenuBarIcon } from './menuBarExtra.ts'
import type { Staged } from './NativeUpdater.ts'
import type { LauncherThread } from './openNativeWindow.ts'

/** What a platform's window is: the wake the launcher's thread reaches it by, and the window. */
export type WindowHost = {
    /** Where a wake reaches the main thread from the launcher's thread, as a number it posts. */
    openWakePort(): number
    openNativeWindow(
        appName: string,
        version: string,
        options: Launcher,
        base: string,
        background: [number, number, number] | null,
        launcher: LauncherThread,
        menuBarIcon: MenuBarIcon | undefined,
    ): (address: string) => void
    /** 38.190 — asks the person to allow notifications, answering whether they are. */
    requestNotificationPermission(): Promise<boolean>
}

/** The window of the platform this process runs on. */
export function windowHost(): Promise<WindowHost> {
    return process.platform === 'darwin'
        ? import('./macWindowHost.ts').then((host) => host.macWindowHost())
        : process.platform === 'win32'
          ? import('./win32Window.ts').then((host) => host.win32Window())
          : import('./gtkWindow.ts').then((host) => host.gtkWindow())
}

/** The wake the launcher's thread reaches the window of this platform by, given its port. */
function windowWaker(): Promise<(port: number) => void> {
    return process.platform === 'darwin'
        ? import('./wakeWindow.ts').then((waker) => waker.wakeWindow)
        : process.platform === 'win32'
          ? import('./wakeWin32Window.ts').then(
                (waker) => waker.wakeWin32Window,
            )
          : import('./wakeGtkWindow.ts').then((waker) => waker.wakeGtkWindow)
}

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
    /** 38.292, 38.294, 38.330 — what `ABIDE_URL` offers: the login item's label, and whether updates are read. */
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
    /** 38.355 — a URL the native app was opened with. */
    | { kind: 'opened'; url: string }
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
    notifications: () =>
        windowHost().then((host) => host.requestNotificationPermission()),
} satisfies Partial<WindowCalls>

/**
 * The main thread: starts the launcher's thread on this same entry, opens the window on what it
 * answers, and from then on is the platform's. `abide dev`'s window (`devWindow`) is this too, over
 * a launcher's thread of its own.
 */
export async function openWindow(
    appName: string,
    version: string,
    icon: MenuBarIcon | undefined,
): Promise<void> {
    const host = await windowHost()
    const thread = new Worker(Bun.main)
    const tell = (message: ToLauncher): void => thread.postMessage(message)
    tell({ kind: 'wake', port: host.openWakePort() })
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
        opened: (url) => tell({ kind: 'opened', url }),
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
                        // 38.330 — until the launcher's thread has read what `ABIDE_URL` offers.
                        offered: false,
                        check: () => call('check'),
                        nudge: () => tell({ kind: 'nudge' }),
                        onStaged: () => {},
                        onRefused: () => {},
                    }
                navigate = host.openNativeWindow(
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
    // The window's wake, loaded once its port is heard: until then a message waits in the post for
    // the wake that follows the load.
    let wake: (() => void) | undefined
    parent.onmessage = ({ data }) => {
        if (data.kind === 'wake') {
            const port = data.port
            void windowWaker().then((waker) => {
                wake = () => waker(port)
                wake()
            }, reportUnexpected)
        } else hear(data)
    }
    const tell = (message: ToWindow): void => {
        parent.postMessage(message)
        wake?.()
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
