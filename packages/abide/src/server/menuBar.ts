// THE NATIVE APP'S MENU BAR AS DATA (38.88): the default, with the menus the standing layouts and
// page file with `onMenu` — apart from `installMenu.ts`, which builds it as an `NSMenu`, so what the
// bar holds is read without AppKit.

import { ABIDE_ADDRESS, MENU_BAR_ADDRESS } from '#shared/ADDRESSES.ts'
import { decodedOrKept } from '#shared/decodedOrKept.ts'
import type { NativeMenuItem } from '#shared/menuItem.ts'
import { withoutTrailingSlash } from '#shared/withoutTrailingSlash.ts'

/**
 * The menu bar the window shows: the application, File, Edit, View and Window menus, and `added`.
 *
 * 38.88 — AN ADDED MENU NAMED AS A DEFAULT ONE GROWS IT — the application menu with a group of its
 * own below About, where the platform puts Settings… — and any other stands before Window, where the
 * platform puts an app's own. 38.83 — no Connect… where what `onLauncher` answers turns connecting
 * off.
 * 38.149 — the `update` role under the app's name where `onLauncher` answers an `update`, labelled
 * `update`. 38.184 — where the Dock follows the window, its Quit closes the window instead. 38.294 — the
 * `login` role, labelled `login`, where the app at `ABIDE_URL` can be logged in to. 38.301 — the Develop
 * menu, in `abide dev`'s window alone, which an app's own Develop menu grows (38.325).
 */
export function menuBar(
    appName: string,
    added: NativeMenuItem[],
    standing: MenuStanding,
): NativeMenuItem[] {
    const bar = defaultMenu(appName, standing)
    const window = bar.pop() as NativeMenuItem
    const application = (bar[0] as { items: NativeMenuItem[] }).items
    // Where the next group the application menu grows goes: after About's, and after each before it.
    let grown = application.indexOf('separator') + 1
    const develop =
        standing.develop === undefined
            ? undefined
            : developMenu(standing.develop.production)
    for (const menu of added) {
        // 38.325 — an app's own Develop menu grows abide's, a group of its own after abide's items.
        if (
            develop !== undefined &&
            menu !== 'separator' &&
            menu.label === develop.label
        ) {
            if (menu.items !== undefined && menu.items.length !== 0)
                develop.items = [
                    ...(develop.items ?? []),
                    'separator',
                    ...menu.items,
                ]
            continue
        }
        const named =
            menu === 'separator'
                ? undefined
                : bar.find(
                      (standing) =>
                          standing !== 'separator' &&
                          standing.label === menu.label,
                  )
        if (
            named === undefined ||
            named === 'separator' ||
            menu === 'separator'
        )
            // A copy: a later menu of its name grows what stands in the bar, and this one is the page's.
            bar.push(menu === 'separator' ? menu : { ...menu })
        else if (named === bar[0]) {
            if (menu.items === undefined || menu.items.length === 0) continue
            application.splice(grown, 0, ...menu.items, 'separator')
            grown += menu.items.length + 1
        } else named.items = [...(named.items ?? []), ...(menu.items ?? [])]
    }
    // 38.301 — the Develop menu last before Window, as a browser puts its own.
    if (develop !== undefined) bar.push(develop)
    bar.push(window)
    return bar
}

/** 38.301 — `abide dev`'s Develop menu: the data folder emptied, pulled into, and shown. */
function developMenu(
    production: boolean,
): Exclude<NativeMenuItem, 'separator'> {
    return {
        label: 'Develop',
        items: [
            { label: 'Clear Data', role: 'clearData' },
            { label: 'Pull from Installed App', role: 'pullInstalled' },
            ...(production
                ? ([
                      { label: 'Pull from Production', role: 'pullProduction' },
                  ] as NativeMenuItem[])
                : []),
            'separator',
            { label: 'Show Data Folder', role: 'showData' },
        ],
    }
}

/**
 * The menu the menu bar extra's secondary click opens: the item that brings the window forward,
 * `added` — the menus the page filed, a menu named for the app listing its items in place, as it has
 * no application menu to grow — and Quit. 38.170.
 */
export function menuBarExtraMenu(
    appName: string,
    added: NativeMenuItem[],
): NativeMenuItem[] {
    const menu: NativeMenuItem[] = [
        { label: `Open ${appName}`, role: 'window' },
        'separator',
    ]
    for (const item of added)
        if (item !== 'separator' && item.label === appName)
            for (const inner of item.items ?? []) menu.push(inner)
        else menu.push(item)
    if (added.length !== 0) menu.push('separator')
    menu.push({ label: `Quit ${appName}`, role: 'quit', key: 'cmd+q' })
    return menu
}

/**
 * Whether a page asking for a new window onto `address` is asking for the app the window shows at
 * `shown` — `undefined` while it shows the launcher. 38.176.
 */
export function opensInWindow(
    address: string,
    shown: string | undefined,
): boolean {
    if (shown === undefined) return false
    // The app's own index may be written without its `/`, whatever it carries past it.
    const asked = URL.parse(address)
    if (asked === null) return false
    const { origin, pathname } = asked
    return `${origin}${pathname}/`.startsWith(appBase(shown))
}

// One of abide's own addresses, read below an app's.
const ABIDE_PATH = new RegExp(`^/*${ABIDE_ADDRESS.slice(1)}(?:[/?#]|$)`)

/**
 * The page of the app shown at `shown` that `given`, a URL the native app was opened with, names:
 * what follows its scheme and slashes, so `notes://a/1` and `notes:///a/1` are one page. 38.355.
 *
 * 38.356 — any site can write one, so it reaches the app's pages alone: a path climbing out of the
 * app, or into abide's own addresses, is the app's own `shown`.
 */
export function openedAddress(given: string, shown: string): string {
    const base = appBase(shown)
    const path = given.slice(given.indexOf(':') + 1).replace(/^[/\\]+/, '')
    const address = URL.parse(`${base}${path}`)
    if (address === null || !opensInWindow(address.href, shown)) return shown
    // Read as a route is: each part decoded, and an empty one dropped.
    const below = decodedOrKept(address.href.slice(base.length))
    return ABIDE_PATH.test(below) ? shown : address.href
}

/**
 * The address the app shown at `shown` is under, ending in `/`: a connected app is shown at the address
 * as it was typed, which may end without one or carry a query.
 */
function appBase(shown: string): string {
    const { origin, pathname } = new URL(shown)
    return `${origin}${withoutTrailingSlash(pathname)}/`
}

/**
 * The address of the panel's page where the app shown at `shown` answers it. 38.168.
 *
 * A YES IS KEPT AND A NO IS ASKED AGAIN, per press: an app offline or between deploys answers no, and kept,
 * its panel would not open until the launch after.
 */
export function panelPages(
    hasPage: (address: string) => Promise<boolean>,
): (shown: string) => Promise<string | undefined> {
    const answering = new Set<string>()
    return async (shown) => {
        const address = `${appBase(shown)}${MENU_BAR_ADDRESS.slice(1)}`
        if (!answering.has(address)) {
            if (!(await hasPage(address))) return undefined
            answering.add(address)
        }
        return address
    }
}

/**
 * 38.149 — the `update` item's label: a staged update's restart, else the check where the feed is
 * offered (38.292, 38.330), else none.
 */
export function updateItemLabel(
    updates:
        | { staged: { version: string } | undefined; offered: boolean }
        | undefined,
): string | undefined {
    if (updates === undefined) return undefined
    if (updates.staged !== undefined)
        return `Restart to Install ${updates.staged.version}`
    return updates.offered ? 'Check for Updates…' : undefined
}

/** What the default menus hold beside the app's name, read as the window stands. */
export type MenuStanding = {
    /** 38.83 — whether Connect… stands. */
    connect: boolean
    /** 38.149 — the update item's label, where there is a feed. */
    update: string | undefined
    /** 38.294 — the login item's label, where `ABIDE_URL` can be logged in to. */
    login: string | undefined
    /** 38.184 — whether the Dock follows the window. */
    dockFollowsWindow: boolean
    /**
     * 38.301 — `abide dev`'s Develop menu, and whether it pulls from production; `undefined` in a
     * built app.
     */
    develop: { production: boolean } | undefined
}

function defaultMenu(
    appName: string,
    { connect, update, login, dockFollowsWindow }: MenuStanding,
): NativeMenuItem[] {
    return [
        {
            label: appName,
            items: [
                { label: `About ${appName}`, role: 'about' },
                ...(update === undefined
                    ? []
                    : ([
                          { label: update, role: 'update' },
                      ] as NativeMenuItem[])),
                'separator',
                // 38.282, 38.283 — the app as a command line, and as Claude Code's MCP server.
                {
                    label: 'Install Command Line Tool…',
                    role: 'installCommandLine',
                },
                { label: 'Add to Claude Code…', role: 'registerMcp' },
                ...(login === undefined
                    ? []
                    : ([{ label: login, role: 'login' }] as NativeMenuItem[])),
                'separator',
                { label: `Hide ${appName}`, role: 'hide', key: 'cmd+h' },
                { label: 'Hide Others', role: 'hideOthers', key: 'cmd+alt+h' },
                { label: 'Show All', role: 'showAll' },
                'separator',
                {
                    label: `Quit ${appName}`,
                    role: dockFollowsWindow ? 'closeWindow' : 'quit',
                    key: 'cmd+q',
                },
            ],
        },
        {
            label: 'File',
            items: [
                ...(connect
                    ? ([
                          { label: 'Connect…', role: 'connect', key: 'cmd+k' },
                      ] as NativeMenuItem[])
                    : []),
                { label: 'Disconnect', role: 'disconnect', key: 'cmd+shift+k' },
                'separator',
                { label: 'Close Window', role: 'close', key: 'cmd+w' },
            ],
        },
        {
            label: 'Edit',
            items: [
                { label: 'Undo', role: 'undo', key: 'cmd+z' },
                { label: 'Redo', role: 'redo', key: 'cmd+shift+z' },
                'separator',
                { label: 'Cut', role: 'cut', key: 'cmd+x' },
                { label: 'Copy', role: 'copy', key: 'cmd+c' },
                { label: 'Paste', role: 'paste', key: 'cmd+v' },
                { label: 'Select All', role: 'selectAll', key: 'cmd+a' },
            ],
        },
        {
            label: 'View',
            items: [
                { label: 'Reload', role: 'reload', key: 'cmd+r' },
                'separator',
                // 38.382.
                { label: 'Actual Size', role: 'actualSize', key: 'cmd+0' },
                { label: 'Zoom In', role: 'zoomIn', key: 'cmd++' },
                { label: 'Zoom Out', role: 'zoomOut', key: 'cmd+-' },
                'separator',
                {
                    label: 'Enter Full Screen',
                    role: 'fullscreen',
                    key: 'ctrl+cmd+f',
                },
            ],
        },
        {
            label: 'Window',
            items: [
                { label: 'Minimize', role: 'minimize', key: 'cmd+m' },
                { label: 'Zoom', role: 'zoom' },
                'separator',
                { label: 'Bring All to Front', role: 'front' },
            ],
        },
    ]
}
