// 38.88-38.92, 38.145, 38.148, 38.153, 38.156, 38.174, 38.176, 38.178, 38.184, 38.188-38.190, 38.192, 38.194, 38.382 — WHAT EVERY NATIVE WINDOW
// DOES, over a surface that writes down what it is asked: AppKit's, GTK's and Win32's each draw the
// same calls, so what is asked of one is asked of them all.

import { afterEach, expect, test } from 'bun:test'

import type { Launcher } from '#server/launcherOptions.ts'
import type { Checked, Staged } from '#server/NativeUpdater.ts'
import {
    driveWindow,
    type MenuChoice,
    type WindowSurface,
    withoutMacRoles,
} from '#server/windowDriver.ts'
import type { LauncherThread } from '#server/windowThread.ts'
import type { NativeMenuItem } from '#shared/menuItem.ts'

const BASE = 'http://127.0.0.1:4100/launch'
const APP = 'http://127.0.0.1:4200/'
const STAGED: Staged = {
    version: '1.1.0',
    required: false,
    notes: 'Faster.',
    app: '/nowhere',
}

const FAULTS = ['unhandledRejection', 'uncaughtException'] as const
const heard = FAULTS.map((name) => process.listeners(name as never))
afterEach(() => {
    // The driver reports every fault of its process for good, and this process is the tests'.
    for (const [at, name] of FAULTS.entries())
        for (const listener of process.listeners(name as never))
            if (!heard[at]?.includes(listener))
                process.off(name, listener as never)
})

/** A window driven over a surface that keeps what it was asked, in order, in `asked`. */
function driven(given: { dock?: boolean; kept?: NotificationPermission } = {}) {
    const asked: string[] = []
    const scripts: { window: readonly string[]; every: string }[] = []
    const checks: ((checked: Checked) => void)[] = []
    let menu: NativeMenuItem[] = []
    let pick: (item: MenuChoice) => void = () => {}
    let answer: ((accepted: boolean) => void) | undefined
    let cancel = (): void => {}
    let titlebar: [number, number] = [28, 78]
    let pageZoom = 1
    const surface: WindowSurface<string> = {
        load: (address) => asked.push(`load ${address}`),
        reload: () => asked.push('reload'),
        openOutside: (address) => asked.push(`outside ${address}`),
        evaluate: (script) => asked.push(`window: ${script}`),
        evaluateEvery: (script) => asked.push(`every: ${script}`),
        installScripts: (window, every) => scripts.push({ window, every }),
        titlebar: () => titlebar,
        front: () => asked.push('front'),
        close: () => asked.push('close'),
        zoom: () => asked.push('zoom'),
        pageZoom: () => pageZoom,
        setPageZoom: (zoom) => {
            pageZoom = zoom
            asked.push(`size ${zoom}`)
        },
        roles: { undo: () => asked.push('undo') },
        setBackground: (color) => asked.push(`background ${color}`),
        drag: () => asked.push('drag'),
        print: (page) => asked.push(`print ${page}`),
        ask: (message, cancellable, answered) => {
            asked.push(`ask ${message}${cancellable ? ' [Cancel]' : ''}`)
            answer = answered
        },
        showChecking: (cancelled) => {
            asked.push('checking')
            cancel = cancelled
            return () => asked.push('checked')
        },
        setMenu: (shown, choose) => {
            menu = shown
            pick = choose
        },
        dockFollowsWindow: given.dock === true,
        permission: given.kept ?? 'default',
        keepPermission: (permission) => asked.push(`keep ${permission}`),
        notify: ({ id }) => asked.push(`notify ${id}`),
        closeNotification: (id) => asked.push(`forget ${id}`),
        setBadge: (label) => asked.push(`badge ${label}`),
    }
    const launcher: LauncherThread = {
        shown: APP,
        updates: {
            staged: undefined,
            refused: undefined,
            offered: true,
            check: () => new Promise((resolve) => checks.push(resolve)),
            nudge: () => {},
            onStaged: () => {},
            onRefused: () => {},
        },
        forget: async () => {},
        hasPage: async () => false,
        requestNotifications: async () => true,
        login: undefined,
        onOffered: () => {},
        develop: undefined,
        perform: async (role) => `did ${role}`,
        rememberBackground: (color) => asked.push(`remember ${color}`),
        opened: () => {},
        quit: (reopen) => asked.push(`quit ${reopen}`),
        report: (error) => asked.push(`report ${error}`),
    }
    const window = driveWindow(
        'Crm',
        '1.0.0',
        { connect: true } as Launcher,
        BASE,
        launcher,
        surface,
    )
    const role = (name: MenuChoice['role']): void =>
        pick({ label: '', role: name } as MenuChoice)
    return {
        asked,
        scripts,
        checks,
        launcher,
        window,
        role,
        choose: (item: MenuChoice) => pick(item),
        accept: (accepted: boolean) => answer?.(accepted),
        cancel: () => cancel(),
        setTitlebar: (next: [number, number]) => {
            titlebar = next
        },
        labels: () => {
            const labels: string[] = []
            const read = (items: NativeMenuItem[]): void => {
                for (const item of items)
                    if (item !== 'separator') {
                        labels.push(`${item.label}:${item.role ?? ''}`)
                        read(item.items ?? [])
                    }
            }
            read(menu)
            return labels
        },
    }
}

test('an update check says what it found, restarts where accepted, and quits once — 38.145, 38.178', async () => {
    const { asked, checks, role, accept } = driven()
    role('update')
    role('update')
    checks[0]?.({ outcome: 'staged', staged: STAGED })
    await Bun.sleep(0)
    // Within the answer's own call: AppKit's thread reads no promise until something else wakes it.
    accept(true)
    const restarted = asked.at(-1)
    accept(true)
    expect(restarted).toBe('quit true')
    expect(asked).toEqual([
        'front',
        'checking',
        'front',
        'checked',
        'front',
        'ask Crm 1.1.0 is ready. Restart to install it now? [Cancel]',
        'quit true',
    ])
    expect(checks.length).toBe(1)
})

test('a cancelled check says nothing of what it finds, and frees the next — 38.178', async () => {
    const { asked, checks, role, cancel } = driven()
    role('update')
    cancel()
    role('update')
    asked.length = 0
    checks[0]?.({ outcome: 'current' })
    await Bun.sleep(0)
    expect(asked).toEqual([])
    checks[1]?.({ outcome: 'current' })
    await Bun.sleep(0)
    expect(asked).toEqual([
        'checked',
        'front',
        'ask Crm 1.0.0 is the latest version.',
    ])
})

test('every page hears of a staged update and of one refused, and the menu offers the restart — 38.148, 38.149, 38.352', () => {
    const { asked, launcher, window, labels } = driven()
    const { updates } = launcher
    if (updates === undefined) throw new Error('no updates')
    updates.staged = STAGED
    updates.onStaged()
    expect(labels()).toContain('Restart to Install 1.1.0:update')
    updates.refused = 'not signed'
    updates.onRefused()
    window.hear('abideUpdate', 'install', 'panel')
    expect(asked).toEqual([
        `every: dispatchEvent(new CustomEvent('abide:update', { detail: {"version":"1.1.0","required":false,"notes":"Faster."} }))`,
        `every: dispatchEvent(new CustomEvent('abide:update-refused', { detail: "not signed" }))`,
        'quit true',
    ])
})

test('a navigation drops the page’s menus and the launcher’s page the badge — 38.92, 38.188', () => {
    const { asked, window, labels } = driven()
    window.hear('abideMenu', '[{"label":"Notes","items":[]}]', 'window')
    expect(labels()).toContain('Notes:')
    window.navigate(APP)
    expect(labels()).not.toContain('Notes:')
    window.navigate(BASE)
    expect(asked).toEqual([`load ${APP}`, 'badge ', `load ${BASE}`])
})

test('a new window onto the app shown is the window, and one elsewhere is the system’s — 38.176', () => {
    const { asked, window } = driven()
    window.newWindow(`${APP}notes`)
    window.newWindow('https://example.com/')
    expect(asked).toEqual([
        `load ${APP}notes`,
        'front',
        'outside https://example.com/',
    ])
})

test('a scheme the window cannot load is handed to the system, and no other is — 38.174', () => {
    const { asked, window } = driven()
    for (const address of [APP, 'about:blank', 'data:text/html,a'])
        expect(window.loads(address)).toBe(true)
    expect(window.loads('mailto:a@example.com')).toBe(false)
    expect(asked).toEqual(['outside mailto:a@example.com'])
})

test('a page reaches the camera or the location once the person allows it — 38.194', () => {
    const { asked, window, accept } = driven()
    const allowed: boolean[] = []
    window.allow('location', (answer) => allowed.push(answer))
    accept(false)
    window.allow('capture', (answer) => allowed.push(answer))
    accept(true)
    expect(asked).toEqual([
        'ask Allow Crm to use your location? [Cancel]',
        'ask Allow Crm to use your camera or microphone? [Cancel]',
    ])
    expect(allowed).toEqual([false, true])
})

test('a file that could not be saved is told, by its name where it had one — 38.192', () => {
    const { asked, window } = driven()
    window.downloadFailed('deals.csv')
    window.downloadFailed('')
    expect(asked).toEqual([
        'ask deals.csv could not be downloaded.',
        'ask The file could not be downloaded.',
    ])
})

test('a menu item is the page’s that numbered it, a role the platform does its own, and Quit the window’s where the Dock follows it — 38.90, 38.184', () => {
    const { asked, role, choose, labels } = driven({ dock: true })
    choose({ label: 'New', id: 4 } as MenuChoice)
    role('undo')
    role('closeWindow')
    expect(asked).toEqual([
        "window: dispatchEvent(new CustomEvent('abide:menu', { detail: 4 }))",
        'undo',
        'close',
    ])
    expect(labels()).toContain('Quit Crm:closeWindow')
    expect(driven().labels()).toContain('Quit Crm:quit')
})

test('the answer to a request for notifications is kept, told to every page and given to the next — 38.190', async () => {
    const { asked, scripts, window } = driven({ kept: 'denied' })
    expect(scripts).toEqual([])
    window.navigate(APP)
    asked.length = 0
    expect(scripts[0]?.every).toEndWith('("denied")')
    window.hear('abidePage', 'permission', 'panel')
    await Bun.sleep(0)
    expect(scripts.at(-1)?.every).toEndWith('("granted")')
    window.clicked('n1')
    expect(asked).toEqual([
        'keep granted',
        `every: dispatchEvent(new CustomEvent('abide:permission', { detail: "granted" }))`,
        'front',
        `every: dispatchEvent(new CustomEvent('abide:notification', { detail: {"id":"n1","type":"click"} }))`,
    ])
})

test('the titlebar is measured for each page, and told to the one standing when it changes — 38.153', () => {
    const { asked, scripts, window, setTitlebar } = driven()
    window.navigate(APP)
    asked.length = 0
    expect(scripts[0]?.window[1]).toContain("'28px'")
    setTitlebar([0, 0])
    window.titlebarChanged()
    expect(scripts[1]?.window[1]).toContain("'0px'")
    expect(asked.length).toBe(1)
    expect(asked[0]).toStartWith('window: document.documentElement')
})

// THE REVERT, for the second: hand `titlebarScript` the surface's own numbers, and a page at half its
// size keeps 78px clear of controls that cover 156 of them.
test('the View menu steps the page’s size, stops at each end and puts it back — 38.382', () => {
    const { asked, role, labels } = driven()
    expect(labels()).toContain('Actual Size:actualSize')
    expect(labels()).toContain('Zoom In:zoomIn')
    expect(labels()).toContain('Zoom Out:zoomOut')
    const sizes = (): string[] =>
        asked.splice(0).filter((each) => each.startsWith('size'))
    role('zoomIn')
    role('zoomIn')
    role('zoomOut')
    expect(sizes()).toEqual(['size 1.15', 'size 1.25', 'size 1.15'])
    for (let press = 0; press < 12; press += 1) role('zoomIn')
    expect(sizes().at(-1)).toBe('size 3')
    for (let press = 0; press < 12; press += 1) role('zoomOut')
    expect(sizes().at(-1)).toBe('size 0.5')
    role('actualSize')
    expect(sizes()).toEqual(['size 1'])
})

test('a zoomed page is told its titlebar in its own pixels, and so is the next — 38.153, 38.382', () => {
    const { asked, scripts, window, role } = driven()
    for (let press = 0; press < 3; press += 1) role('zoomOut')
    expect(asked.at(-1)).toContain("'156px'")
    window.navigate(APP)
    expect(scripts.at(-1)?.window[1]).toContain("'56px'")
})

test('what a page posts its window reaches it, a print naming the page that asked — 38.155, 38.156, 38.189', () => {
    const { asked, window } = driven()
    window.hear('abideWindow', 'drag', 'window')
    window.hear('abideWindow', 'background 1 2 3', 'window')
    window.hear('abidePage', 'print', 'panel')
    window.hear('abidePage', 'badge 3', 'panel')
    window.hear('abidePage', 'badge flag', 'panel')
    expect(asked).toEqual([
        'drag',
        'background 1,2,3',
        'remember 1,2,3',
        'print panel',
        'badge 3',
        'badge •',
    ])
})

test('a Linux or Windows menu bar leaves out the Mac’s own roles, and no separator doubled — 38.374', () => {
    expect(
        withoutMacRoles([
            'separator',
            { label: 'About', role: 'about' },
            'separator',
            { label: 'Hide', role: 'hide' },
            'separator',
            { label: 'Quit', role: 'quit' },
            'separator',
        ]),
    ).toEqual([
        { label: 'About', role: 'about' },
        'separator',
        { label: 'Quit', role: 'quit' },
    ])
})
