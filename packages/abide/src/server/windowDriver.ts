// 38.70, 38.374 — WHAT THE NATIVE APP'S WINDOW DOES, apart from how each platform draws it: the messages a
// page posts its window, the menu bar's picks, the updates a page hears of, and every navigation —
// once, over a `WindowSurface` AppKit's host (`openNativeWindow`), GTK's (`gtkWindow`) and Win32's
// (`win32Window`) each implement.
//
// AN ANSWER IS HANDED TO A CALLBACK, NEVER A PROMISE, where the person gives it: AppKit closes a sheet from
// inside the wait the main thread sleeps in, and a promise settled there is read only once something
// else wakes the thread.

import { hotkeyBinding } from '#shared/hotkeyBinding.ts'
import {
    isDevelopRole,
    type MenuRole,
    type NativeMenuItem,
} from '#shared/menuItem.ts'

import type { Launcher } from './launcherOptions.ts'
import { menuBar, opensInWindow, updateItemLabel } from './menuBar.ts'
import { functionKeyOf } from './menuShortcut.ts'
import { pageBridge } from './pageBridge.ts'
import { toldUpdate } from './toldUpdate.ts'
import { updateChecker } from './updateChecker.ts'
import { WEB_SCHEMES } from './WEB_SCHEMES.ts'
import { windowBridge } from './windowBridge.ts'
import { kindAndRest, pageEvent, titlebarScript } from './windowPage.ts'
import type { LauncherThread } from './windowThread.ts'

/** An item a menu bar may hold that is no separator. */
export type MenuChoice = Exclude<NativeMenuItem, 'separator'>

/** What the driver asks of the platform's window. `Page` is what names a page that posted a message. */
export type WindowSurface<Page = void> = {
    load(address: string): void
    reload(): void
    /** Hands `address` to the app the system opens it with. */
    openOutside(address: string): void
    /** Runs `script` in the page the window shows. */
    evaluate(script: string): void
    /** Runs `script` in every page the app shows: the window's, and the menu bar extra's panel's. */
    evaluateEvery(script: string): void
    /**
     * Replaces what each page is given before its own script runs: `window` what the window's is
     * alone, and `every` what every page of the app is.
     */
    installScripts(window: readonly string[], every: string): void
    /** 38.153 — how much of the page the titlebar covers, in pixels of a page at its own size. */
    titlebar(): [height: number, inset: number]
    /** Shows the window, in front of every other app's. */
    front(): void
    close(): void
    /** Does what a double click on a titlebar does: fills the screen, or puts the window back. */
    zoom(): void
    /** 38.382 — how large the window's page is drawn, 1 at its own size. */
    pageZoom(): number
    setPageZoom(zoom: number): void
    /** What each role the platform's own menu does not answer does, where it is the window's to do. */
    roles: Partial<Record<NonNullable<MenuChoice['role']>, () => void>>
    setBackground(color: [number, number, number]): void
    /** 38.155 — moves the window with the pointer from the press that posted `drag`. */
    drag(): void
    /** 38.189. */
    print(page: Page): void
    /** 38.178 — a dialog modal to the window, telling `answered` whether it was accepted. */
    ask(
        message: string,
        cancellable: boolean,
        answered?: (accepted: boolean) => void,
    ): void
    /**
     * 38.178 — shows that the update feed is being read, answering what takes that away; `cancelled`
     * hears the person give up on it.
     */
    showChecking(cancelled: () => void): () => void
    /** Shows `menu`, which `added` — the page's own menus — grew. */
    setMenu(
        menu: NativeMenuItem[],
        choose: (item: MenuChoice) => void,
        added: NativeMenuItem[],
    ): void
    /** 38.184 — whether the Dock follows the window, so Quit closes it. */
    dockFollowsWindow: boolean
    /** 38.190 — what the person last answered, as the platform kept it. */
    permission: NotificationPermission
    keepPermission(permission: NotificationPermission): void
    /** 38.190 — answering where a click is heard through `clicked`. */
    notify(notification: NotificationShown): void
    closeNotification(id: string): void
    /** 38.188 — `''` clears it, `•` is a mark with no number. */
    setBadge(label: string): void
}

/** What a page's `Notification` asks the window to show (`pageBridge`). */
export type NotificationShown = {
    id: string
    title: string
    body: string
    silent: boolean
}

/**
 * 38.178, 38.376 — what the Linux and Windows windows answer alike: no titlebar is drawn over the page,
 * no Dock follows the window, the answer to a request for notifications stands for this run of the
 * app, and the dialog saying what a check found is all they draw of one.
 */
export const NON_MAC_SURFACE = {
    titlebar: () => [0, 0],
    dockFollowsWindow: false,
    permission: 'default',
    keepPermission: () => {},
    showChecking: () => () => {},
} satisfies Partial<WindowSurface>

/** Roles a Linux or Windows window has no counterpart of, left out of its menu bar. 38.374. */
const MAC_ONLY_ROLES: ReadonlySet<string> = new Set<MenuRole>([
    'hide',
    'hideOthers',
    'showAll',
    'front',
])

/** `menu` without the items a Linux or Windows window has nothing to do for, nor a separator left doubled. */
export function withoutMacRoles(menu: NativeMenuItem[]): NativeMenuItem[] {
    const kept: NativeMenuItem[] = []
    for (const item of menu) {
        if (item === 'separator') {
            if (kept.length !== 0 && kept.at(-1) !== 'separator')
                kept.push(item)
            continue
        }
        if (item.role !== undefined && MAC_ONLY_ROLES.has(item.role)) continue
        kept.push(
            item.items === undefined
                ? item
                : { ...item, items: withoutMacRoles(item.items) },
        )
    }
    while (kept.at(-1) === 'separator') kept.pop()
    return kept
}

/** A `MenuItem`'s `key` as a Linux or Windows menu takes it. */
export type MenuShortcut = {
    /** The key as `hotkeyBinding` names it (53.9). */
    key: string
    /** Its number, where it is one of `F1` to `F12`. */
    functionKey: number | undefined
    control: boolean
    shift: boolean
    alt: boolean
    /** The Super or Windows key. */
    system: boolean
}

/** 38.374 — `key`'s shortcut: ⌘, written for the Mac's menu bar, is Ctrl, save beside a Ctrl of its own. */
export function menuShortcut(
    key: string | undefined,
): MenuShortcut | undefined {
    if (key === undefined || key === '') return undefined
    const binding = hotkeyBinding(key)
    return {
        key: binding.key,
        functionKey: functionKeyOf(binding.key),
        control: binding.ctrl || binding.mod || binding.meta,
        shift: binding.shift === true,
        alt: binding.alt,
        system: binding.meta && binding.ctrl,
    }
}

/** The sizes Zoom In and Zoom Out step a page through, Safari's own. 38.382. */
const PAGE_ZOOMS = [0.5, 0.75, 0.85, 1, 1.15, 1.25, 1.5, 1.75, 2, 2.5, 3]

// What a platform that keeps its zoom in fewer bits than a double may read one of the sizes back off by.
const ZOOM_ERROR = 0.001

/** The size a step `role` takes a page drawn at `zoom` to, which may stand between two. 38.382. */
function steppedZoom(
    zoom: number,
    role: 'actualSize' | 'zoomIn' | 'zoomOut',
): number {
    if (role === 'actualSize') return 1
    if (role === 'zoomIn')
        return PAGE_ZOOMS.find((size) => size > zoom + ZOOM_ERROR) ?? zoom
    return PAGE_ZOOMS.findLast((size) => size < zoom - ZOOM_ERROR) ?? zoom
}

/** What the platform hands the driver: each message a page posted, and each notification clicked. */
export type DrivenWindow<Page = void> = {
    /** 38.88, 38.148, 38.155-38.156, 38.188-38.190 — a message a page posted under `handler`. */
    hear(handler: string, body: string, page: Page): void
    /** 38.153 — the titlebar covers more or less of the page than it did. */
    titlebarChanged(): void
    /** 38.190 — the notification shown under `id` was clicked. */
    clicked(id: string): void
    /** 38.174 — whether the window loads `address` itself; one of a scheme it cannot is handed to the system. */
    loads(address: string): boolean
    /** 38.176 — a page asked for `address` in a new window. */
    newWindow(address: string): void
    /** 38.194 — asks the person whether a page may use `reached`, where the platform asks nobody. */
    allow(
        reached: 'location' | 'capture',
        answered: (allowed: boolean) => void,
    ): void
    /** 38.192 — the file being saved as `name`, empty where it had none yet, could not be. */
    downloadFailed(name: string): void
    /** The window was closed, or the process asked to end: the app is stopped and the process ends. */
    quit(): void
    navigate(address: string): void
}

/** 38.192 — whether an answer's `Content-Disposition` sends it to be saved rather than shown. */
export function isAttachment(disposition: string): boolean {
    return /^\s*attachment/i.test(disposition)
}

/** The handlers the window's page posts it under. */
export const WINDOW_HANDLERS = [
    'abideWindow',
    'abidePage',
    'abideUpdate',
    'abideMenu',
] as const

/** The ones a page of the menu bar extra's panel posts it under. */
export const PANEL_HANDLERS = ['abidePage', 'abideUpdate'] as const

/**
 * Drives `surface` as the native app's window: answers what a page posts it, builds its menu bar,
 * tells its pages of updates, and navigates it. Answers what the platform hands on.
 */
export function driveWindow<Page = void>(
    appName: string,
    version: string,
    options: Launcher,
    base: string,
    launcher: LauncherThread,
    surface: WindowSurface<Page>,
): DrivenWindow<Page> {
    let quitting = false
    // 38.145 — `reopen` for a restart the person asked for, so the update installed is opened.
    const quit = (reopen = false): void => {
        if (quitting) return
        quitting = true
        launcher.quit(reopen)
    }
    const restart = (): void => quit(true)
    let { permission } = surface
    const bridge = `(${windowBridge.toString()})()`
    // 38.153 — the window's controls keep their size as the page is zoomed, so they cover less of it.
    const titlebar = (): string => {
        const [height, inset] = surface.titlebar()
        const zoom = surface.pageZoom()
        return titlebarScript(height / zoom, inset / zoom)
    }
    const install = (): void =>
        surface.installScripts(
            [bridge, titlebar()],
            `(${pageBridge.toString()})(${JSON.stringify(permission)})`,
        )
    const titlebarChanged = (): void => {
        install()
        surface.evaluate(titlebar())
    }
    const tellPages = (type: string, detail: unknown): void =>
        surface.evaluateEvery(pageEvent(type, detail))
    const answerPermission = (granted: boolean): void => {
        permission = granted ? 'granted' : 'denied'
        surface.keepPermission(permission)
        install()
        tellPages('permission', permission)
    }
    const updates = launcher.updates
    // 38.148 — what the page's `pendingUpdate` holds: the staged update, or nothing.
    const tellUpdate = (): void =>
        tellPages('update', toldUpdate(updates?.staged))
    // 38.352 — and its `refusedUpdate`.
    const tellRefused = (): void =>
        tellPages('update-refused', updates?.refused ?? null)
    const checkForUpdates =
        updates === undefined
            ? undefined
            : updateChecker(appName, version, updates, surface, restart)
    let shownMenu: NativeMenuItem[] = []
    const showMenu = (told: NativeMenuItem[]): void => {
        shownMenu = told
        surface.setMenu(
            menuBar(appName, told, {
                connect: options.connect,
                update: updateItemLabel(updates),
                login: launcher.login,
                dockFollowsWindow: surface.dockFollowsWindow,
                develop: launcher.develop,
            }),
            choose,
            told,
        )
    }
    const choose = (item: MenuChoice): void => {
        const role = item.role
        if (role === 'update') return checkForUpdates?.()
        if (role === 'connect') return navigate(`${base}?focus=connect`)
        // 38.74.
        if (role === 'disconnect')
            return void launcher.forget().then(() => navigate(base))
        if (role === 'reload') return surface.reload()
        if (role === 'quit') return quit()
        if (role === 'close' || role === 'closeWindow') return surface.close()
        if (role === 'zoom') return surface.zoom()
        if (role === 'actualSize' || role === 'zoomIn' || role === 'zoomOut') {
            surface.setPageZoom(steppedZoom(surface.pageZoom(), role))
            return titlebarChanged()
        }
        if (role === 'window') return surface.front()
        if (role === 'about') return surface.ask(`${appName}\n${base}`, false)
        const own = role === undefined ? undefined : surface.roles[role]
        if (own !== undefined) return own()
        // 38.282, 38.283, 38.294 — what it did, or why not, said on the window.
        if (
            role === 'installCommandLine' ||
            role === 'registerMcp' ||
            role === 'login' ||
            isDevelopRole(role)
        )
            return void launcher.perform(role).then((told) => {
                // 26.36 — each page reads its `principal.at` again.
                if (role === 'login') tellPages('principal', null)
                surface.ask(told, false)
            })
        // 38.90, 38.91 — the page that numbered the item does what it means.
        if (item.id !== undefined) surface.evaluate(pageEvent('menu', item.id))
    }
    const navigate = (address: string): void => {
        // 38.92.
        showMenu([])
        // 38.188 — the launcher's page sets no badge, and the app it leaves keeps none.
        if (address.startsWith(base)) surface.setBadge('')
        install()
        surface.load(address)
    }
    launcher.onOffered = () => showMenu(shownMenu)
    if (updates !== undefined) {
        updates.onStaged = () => {
            showMenu(shownMenu)
            tellUpdate()
        }
        updates.onRefused = tellRefused
    }
    const hear = (handler: string, body: string, page: Page): void => {
        const [kind, rest] = kindAndRest(body)
        if (handler === 'abideWindow') {
            if (kind === 'drag') surface.drag()
            else if (kind === 'zoom') surface.zoom()
            // 38.156.
            else if (kind === 'background') {
                const color = rest.split(' ').map(Number) as [
                    number,
                    number,
                    number,
                ]
                surface.setBackground(color)
                launcher.rememberBackground(color)
            }
        } else if (handler === 'abidePage') {
            if (kind === 'badge') surface.setBadge(rest === 'flag' ? '•' : rest)
            else if (kind === 'print') surface.print(page)
            else if (kind === 'permission')
                void launcher.requestNotifications().then(answerPermission)
            else if (kind === 'notify')
                surface.notify(JSON.parse(rest) as NotificationShown)
            else if (kind === 'close') surface.closeNotification(rest)
        } else if (handler === 'abideUpdate') {
            if (body === 'ask') {
                tellUpdate()
                tellRefused()
            } else if (body === 'install' && updates?.staged !== undefined)
                restart()
        } else if (handler === 'abideMenu')
            try {
                showMenu(JSON.parse(body) as NativeMenuItem[])
            } catch (thrown) {
                launcher.report(thrown)
            }
    }
    // A native app outlives a fault in it: it is reported, and the window stays.
    process.on('unhandledRejection', launcher.report)
    process.on('uncaughtException', launcher.report)
    // No script is installed ahead of the first navigation: the blank page the window opens on would
    // report its ground as the app's background (38.156).
    showMenu([])
    return {
        hear,
        titlebarChanged,
        clicked: (id) => {
            surface.front()
            tellPages('notification', { id, type: 'click' })
        },
        loads: (address) => {
            const scheme = address.slice(0, Math.max(address.indexOf(':'), 0))
            if (WEB_SCHEMES.has(scheme)) return true
            surface.openOutside(address)
            return false
        },
        // 38.176 — one onto the app the window shows is the window, brought forward.
        newWindow: (address) => {
            if (!opensInWindow(address, launcher.shown))
                return surface.openOutside(address)
            navigate(address)
            surface.front()
        },
        allow: (reached, answered) =>
            surface.ask(
                `Allow ${appName} to use ${reached === 'location' ? 'your location' : 'your camera or microphone'}?`,
                true,
                answered,
            ),
        downloadFailed: (name) =>
            surface.ask(
                `${name || 'The file'} could not be downloaded.`,
                false,
            ),
        quit: () => quit(),
        navigate,
    }
}
