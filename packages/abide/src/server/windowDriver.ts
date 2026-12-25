// 38.70, 38.367 — WHAT THE LINUX AND WINDOWS WINDOWS DO, apart from how each draws it: the messages a
// page posts its window, the menu bar's picks, the updates a page hears of, and every navigation —
// once, over a `WindowSurface` GTK's host (`gtkWindow`) and Win32's (`win32Window`) each implement.
// The Mac's window does the same over AppKit (`openNativeWindow`), whose sheets, Dock and menu bar
// extra give it more to do than either.

import { existsSync } from 'node:fs' // bun has no synchronous existence check of its own

import {
    isDevelopRole,
    type MenuRole,
    type NativeMenuItem,
} from '#shared/menuItem.ts'

import type { Launcher } from './launcherOptions.ts'
import { menuBar, opensInWindow, updateItemLabel } from './menuBar.ts'
import type { LauncherThread } from './openNativeWindow.ts'
import { pageBridge } from './pageBridge.ts'
import { windowBridge } from './windowBridge.ts'

/** An item a menu bar may hold that is no separator. */
export type MenuChoice = Exclude<NativeMenuItem, 'separator'>

/** What the driver asks of the platform's window. */
export type WindowSurface = {
    load(address: string): void
    reload(): void
    /** Runs `script` in the page the window shows. */
    evaluate(script: string): void
    /** Replaces what every page the window loads is given before its own script runs. */
    installScripts(scripts: readonly string[]): void
    /** Shows the window, in front of every other app's. */
    front(): void
    close(): void
    minimize(): void
    /** Fills the screen with the window, or puts it back where it is filled. */
    zoom(): void
    fullscreen(): void
    edit(
        command: 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'selectAll',
    ): void
    setBackground(color: [number, number, number]): void
    /** 38.155 — moves the window with the pointer from the press that posted `drag`. */
    drag(): void
    /** 38.189. */
    print(): void
    /** 38.178 — a dialog modal to the window, answering whether it was accepted. */
    ask(message: string, cancellable: boolean): Promise<boolean>
    setMenu(menu: NativeMenuItem[], choose: (item: MenuChoice) => void): void
    /** 38.190 — answering where a click is heard through `clicked`. */
    notify(notification: NotificationShown): void
    closeNotification(id: string): void
    /** 38.188 — `''` clears it, `flag` is a mark with no number. */
    setBadge(label: string): void
}

/** What a page's `Notification` asks the window to show (`pageBridge`). */
export type NotificationShown = {
    id: string
    title: string
    body: string
    silent: boolean
}

/** Roles a Linux or Windows window has no counterpart of, left out of its menu bar. 38.367. */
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

/** A bridge message's kind — its first word — and the rest of it, `''` where there is none. */
function kindAndRest(body: string): [kind: string, rest: string] {
    const space = body.indexOf(' ')
    return space === -1
        ? [body, '']
        : [body.slice(0, space), body.slice(space + 1)]
}

/** What the platform hands the driver: each message a page posted, and each notification clicked. */
export type DrivenWindow = {
    /** 38.88, 38.148, 38.155-38.156, 38.188-38.190 — a message a page posted under `handler`. */
    hear(handler: string, body: string): void
    /** 38.190 — the notification shown under `id` was clicked. */
    clicked(id: string): void
    /** 38.176 — whether `address`, asked for in a new window, is the app's, now shown in the window. */
    showInWindow(address: string): boolean
    /** The window was closed, or the process asked to end: the app is stopped and the process ends. */
    quit(): void
    navigate(address: string): void
}

/** The handlers a page posts its window under, which the platform opens on every page. */
export const WINDOW_HANDLERS = [
    'abideWindow',
    'abidePage',
    'abideUpdate',
    'abideMenu',
] as const

/**
 * Drives `surface` as the native app's window: answers what a page posts it, builds its menu bar,
 * tells its pages of updates, and navigates it. Answers what the platform hands on.
 */
export function driveWindow(
    appName: string,
    options: Launcher,
    base: string,
    launcher: LauncherThread,
    surface: WindowSurface,
): DrivenWindow {
    let quitting = false
    // 38.145 — `reopen` for a restart the person asked for, so the update installed is opened.
    const quit = (reopen = false): void => {
        if (quitting) return
        quitting = true
        launcher.quit(reopen)
    }
    const restart = (): void => quit(true)
    // 38.190 — what the person answered, for this run of the app.
    let permission: NotificationPermission = 'default'
    const bridge = `(${windowBridge.toString()})()`
    // 38.153 — a Linux or Windows window draws its page under no titlebar of its own (38.369).
    const titlebar =
        "document.documentElement.style.setProperty('--abide-titlebar-height','0px');document.documentElement.style.setProperty('--abide-titlebar-inset','0px')"
    const install = (): void =>
        surface.installScripts([
            bridge,
            titlebar,
            `(${pageBridge.toString()})(${JSON.stringify(permission)})`,
        ])
    const tellPages = (type: string, detail: unknown): void =>
        surface.evaluate(
            `dispatchEvent(new CustomEvent('abide:${type}', { detail: ${JSON.stringify(detail)} }))`,
        )
    const answerPermission = (granted: boolean): void => {
        permission = granted ? 'granted' : 'denied'
        install()
        tellPages('permission', permission)
    }
    const updates = launcher.updates
    // 38.148 — what the page's `pendingUpdate` holds: the staged update, or nothing.
    const tellUpdate = (): void => {
        const staged = updates?.staged
        tellPages(
            'update',
            staged === undefined
                ? null
                : {
                      version: staged.version,
                      required: staged.required,
                      notes: staged.notes,
                  },
        )
    }
    // 38.352 — and its `refusedUpdate`.
    const tellRefused = (): void =>
        tellPages('update-refused', updates?.refused ?? null)
    // 38.145, 38.178 — a staged update restarts into it; with none, the feed is read now and what it
    // found is said in a dialog on the window.
    let checking = false
    const checkForUpdates = (): void => {
        if (updates === undefined) return
        if (updates.staged !== undefined) return restart()
        surface.front()
        if (checking) return
        checking = true
        void updates.check().then(async (checked) => {
            checking = false
            if (checked.outcome === 'current')
                await surface.ask(`${appName} is the latest version.`, false)
            else if (checked.outcome === 'unreachable')
                await surface.ask(
                    `Updates could not be checked. ${checked.reason}.`,
                    false,
                )
            else if (checked.outcome === 'refused')
                await surface.ask(
                    `The update was refused: ${checked.reason}.`,
                    false,
                )
            else if (
                await surface.ask(
                    `${appName} ${checked.staged.version} is ready. Restart to install it now?`,
                    true,
                )
            )
                restart()
        })
    }
    let shownMenu: NativeMenuItem[] = []
    const showMenu = (told: NativeMenuItem[]): void => {
        shownMenu = told
        surface.setMenu(
            withoutMacRoles(
                menuBar(appName, told, {
                    connect: options.connect,
                    update: updateItemLabel(updates),
                    login: launcher.login,
                    // 38.184 — a Linux or Windows window has no Dock to follow it (38.367).
                    dockFollowsWindow: false,
                    develop: launcher.develop,
                }),
            ),
            choose,
        )
    }
    const choose = (item: MenuChoice): void => {
        const role = item.role
        if (role === 'update') return checkForUpdates()
        if (role === 'connect') return navigate(`${base}?focus=connect`)
        // 38.74.
        if (role === 'disconnect')
            return void launcher.forget().then(() => navigate(base))
        if (role === 'reload') return surface.reload()
        if (role === 'quit') return quit()
        if (role === 'close' || role === 'closeWindow') return surface.close()
        if (role === 'minimize') return surface.minimize()
        if (role === 'zoom') return surface.zoom()
        if (role === 'fullscreen') return surface.fullscreen()
        if (role === 'window') return surface.front()
        if (role === 'about')
            return void surface.ask(`${appName}\n${base}`, false)
        if (
            role === 'undo' ||
            role === 'redo' ||
            role === 'cut' ||
            role === 'copy' ||
            role === 'paste' ||
            role === 'selectAll'
        )
            return surface.edit(role)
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
                void surface.ask(told, false)
            })
        // 38.90, 38.91 — the page that numbered the item does what it means.
        if (item.id !== undefined)
            surface.evaluate(
                `dispatchEvent(new CustomEvent('abide:menu', { detail: ${item.id} }))`,
            )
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
    const hear = (handler: string, body: string): void => {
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
            if (kind === 'badge') surface.setBadge(rest)
            else if (kind === 'print') surface.print()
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
    showMenu([])
    install()
    return {
        hear,
        clicked: (id) => {
            surface.front()
            tellPages('notification', { id, type: 'click' })
        },
        // 38.176 — a new window asked for onto the app the window shows is the window, brought forward.
        showInWindow: (address) => {
            if (!opensInWindow(address, launcher.shown)) return false
            navigate(address)
            surface.front()
            return true
        },
        quit: () => quit(),
        navigate,
    }
}

/** The page a window opens on before the launcher's first: the last background, or the platform's ground. */
export function blankPage(background: [number, number, number] | null): string {
    return background !== null
        ? `<!doctype html><style>:root{background:rgb(${background.join(' ')})}</style>`
        : '<!doctype html><style>:root{color-scheme:light dark;background:#f5f5f7}@media (prefers-color-scheme:dark){:root{background:#1c1c1e}}</style>'
}

/**
 * 38.192 — `name` in `directory`, numbered as a file manager numbers a copy where the name is taken.
 */
export function freePath(directory: string, name: string): string {
    const dot = name.lastIndexOf('.')
    const stem = dot > 0 ? name.slice(0, dot) : name
    const extension = dot > 0 ? name.slice(dot) : ''
    const separator = process.platform === 'win32' ? '\\' : '/'
    let path = `${directory}${separator}${name}`
    for (let copy = 2; existsSync(path); copy += 1)
        path = `${directory}${separator}${stem} (${copy})${extension}`
    return path
}
