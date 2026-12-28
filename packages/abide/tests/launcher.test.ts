// 38.71-38.75, 38.80-38.81, 38.101-38.102, 38.107, 38.150-38.165, 38.182-38.185, 38.187 — the native launcher's session, options, accent
// and own page, apart from the window: none of the four needs one to be checked.
//
// THE REVERT, for the accent: average every opaque pixel instead of binning by hue, and dogfood's
// icon reads as a gray-green near its ground rather than the teal of its mark.

import { afterAll, expect, test } from 'bun:test'
import { chmod, readlink, rm, symlink } from 'node:fs/promises' // bun exposes no directory removal, mode change or symlink of its own
import { tmpdir } from 'node:os' // bun exposes no temporary directory of its own

import { compileApp } from '#compiler/compileApp.ts'
import { servedBuild } from '#server/appBuild.ts'
import { buildDirectory } from '#server/buildDirectory.ts'
import { isSplit } from '#server/buildsOf.ts'
import { derived, launcherDataDirectory } from '#server/config.ts'
import { configFields } from '#server/configFields.ts'
import type { App } from '#server/createApp.ts'
import { HOOKS, onConfig } from '#server/hooks.ts'
import { iconAccent, inkOn } from '#server/iconAccent.ts'
import { installCommandLine } from '#server/installCommandLine.ts'
import {
    type Launcher,
    launcherOf,
    type LauncherOptions,
} from '#server/launcherOptions.ts'
import { type Launch, launcherPage } from '#server/launcherPage.ts'
import {
    menuBar,
    menuBarExtraMenu,
    openedAddress,
    opensInWindow,
    panelPages,
} from '#server/menuBar.ts'
import {
    launchedServer,
    NativeSession,
    rememberedConnect,
    servedNow,
} from '#server/NativeSession.ts'
import { pageBridge } from '#server/pageBridge.ts'
import { registerMcp } from '#server/registerMcp.ts'
import { LISTENING } from '#server/requestScope.ts'
import { windowBridge } from '#server/windowBridge.ts'
import { launcherFile } from '#shared/NATIVE_FILES.ts'

import { appFixture, buildApp, serveApp } from './builtApp.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

afterAll(removeTemporaryModules)

const DOGFOOD_ICON = new URL(
    '../../dogfood/src/public/icon.png',
    import.meta.url,
)

test('the accent is the icon mark’s hue, not its ground’s — 38.101', async () => {
    const accent = iconAccent(await Bun.file(DOGFOOD_ICON).bytes())
    expect(accent).toBeDefined()
    const red = Number.parseInt((accent as string).slice(1, 3), 16)
    const green = Number.parseInt((accent as string).slice(3, 5), 16)
    const blue = Number.parseInt((accent as string).slice(5, 7), 16)
    // Teal: green and blue well above red.
    expect(green - red).toBeGreaterThan(80)
    expect(blue - red).toBeGreaterThan(60)
    // The docs icon's teal is the dark ground's light one, so the ink on it is dark.
    expect(inkOn(accent as string)).toBe('#1d1d1f')
})

test('an image that is not a PNG gives no accent', () => {
    expect(iconAccent(new Uint8Array([1, 2, 3]))).toBeUndefined()
})

test('what onLauncher answers fills its defaults and refuses what it does not take — 38.80, 38.81', () => {
    expect(launcherOf({ width: 960 })).toMatchObject({
        width: 960,
        height: 760,
        start: true,
        connect: true,
    })
    expect(launcherOf({ name: 'Ledger' })).toContain(
        '`name` is not a launcher option',
    )
    expect(launcherOf({ start: false, connect: false })).toContain(
        'both start and connect',
    )
})

// THE REVERT: drop launcherOf's undefined skip and the first expect gets the refusal string
// "`width` is not a launcher option" instead of a launcher.
test('a launcher option given undefined is one not given — 59.1', () => {
    expect(
        launcherOf({
            width: undefined,
            vibrancy: undefined,
            update: undefined,
        }),
    ).toMatchObject({ width: 1100, vibrancy: undefined, update: undefined })
    expect(launcherOf({ name: undefined })).toContain(
        '`name` is not a launcher option',
    )
})

test('the window options take their own values and default to a standard window — 38.150-38.163, 38.165', () => {
    expect(launcherOf({})).toMatchObject({
        titlebar: 'standard',
        vibrancy: undefined,
        appearance: 'system',
        resizable: true,
        fullScreen: true,
        alwaysOnTop: false,
        shadow: true,
        rememberFrame: true,
        inspector: true,
        dock: true,
        menuBarExtra: false,
        panelWidth: 360,
        panelHeight: 480,
        maxWidth: Number.POSITIVE_INFINITY,
    })
    expect(
        launcherOf({
            titlebar: 'inset',
            vibrancy: 'sidebar',
            appearance: 'dark',
        }),
    ).toMatchObject({
        titlebar: 'inset',
        vibrancy: 'sidebar',
        appearance: 'dark',
    })
    expect(launcherOf({ titlebar: 'frameless' })).toContain(
        '`titlebar` is not a launcher option, or "frameless"',
    )
    expect(launcherOf({ vibrancy: 'toString' })).toContain('`vibrancy`')
    expect(launcherOf({ resizable: 'no' })).toContain('`resizable`')
    expect(launcherOf({ dock: false })).toMatchObject({ dock: false })
})

// 38.183-38.185 — A DOCK THAT FOLLOWS THE WINDOW needs the menu bar extra to bring the window back,
// and its application menu's Quit closes the window where the extra's menu still quits. THE REVERT,
// for 38.184: `role: 'quit'` whatever `dockFollowsWindow` says; Cmd-Q stops the app it was to keep.
test('a Dock that follows the window stays in the menu bar on Quit — 38.183, 38.184, 38.185', () => {
    const resident: LauncherOptions = { dock: 'window', menuBarExtra: true }
    expect(launcherOf(resident)).toMatchObject({
        dock: 'window',
        menuBarExtra: true,
    })
    // @ts-expect-error — 38.185: nothing would bring a closed window back.
    const stranded: LauncherOptions = { dock: 'window' }
    expect(launcherOf(stranded)).toContain("`dock: 'window'`")
    expect(launcherOf({ dock: 'tray', menuBarExtra: true })).toContain(
        '`dock` is not a launcher option, or "tray"',
    )

    const quitOf = (dockFollowsWindow: boolean) => {
        const [application] = menuBar('Faster', [], {
            connect: true,
            update: undefined,
            login: undefined,
            develop: undefined,
            dockFollowsWindow,
        })
        if (application === undefined || application === 'separator')
            return undefined
        return application.items?.at(-1)
    }
    expect(quitOf(false)).toEqual({
        label: 'Quit Faster',
        role: 'quit',
        key: 'cmd+q',
    })
    expect(quitOf(true)).toEqual({
        label: 'Quit Faster',
        role: 'closeWindow',
        key: 'cmd+q',
    })
    expect(menuBarExtraMenu('Faster', []).at(-1)).toEqual({
        label: 'Quit Faster',
        role: 'quit',
        key: 'cmd+q',
    })
})

// THE REVERT is the group pushed above Quit: the slice reads Hide…Show All where Settings… is due.
test('a menu named for the app grows the application menu below About, in order — 38.88', () => {
    const [application] = menuBar(
        'Faster',
        [
            { label: 'Faster', items: [{ label: 'Settings…', key: 'cmd+,' }] },
            { label: 'Faster', items: [] },
            { label: 'Faster', items: [{ label: 'Account…' }] },
        ],
        {
            connect: true,
            update: 'Check for Updates…',
            login: undefined,
            develop: undefined,
            dockFollowsWindow: false,
        },
    )
    if (application === undefined || application === 'separator')
        throw new Error('no application menu')
    expect(application.items?.slice(0, 7)).toEqual([
        { label: 'About Faster', role: 'about' },
        { label: 'Check for Updates…', role: 'update' },
        'separator',
        { label: 'Settings…', key: 'cmd+,' },
        'separator',
        { label: 'Account…' },
        'separator',
    ])
})

// THE REVERT is `added` pushed as it is: the right-click menu holds a `Faster` submenu.
test('the menu bar extra lists a menu named for the app in place — 38.170', () => {
    expect(
        menuBarExtraMenu('Faster', [
            { label: 'Faster', items: [{ label: 'Settings…', key: 'cmd+,' }] },
            { label: 'Reports', items: [] },
        ]),
    ).toEqual([
        { label: 'Open Faster', role: 'window' },
        'separator',
        { label: 'Settings…', key: 'cmd+,' },
        { label: 'Reports', items: [] },
        'separator',
        { label: 'Quit Faster', role: 'quit', key: 'cmd+q' },
    ])
})

// THE REVERT is the folder named off the package alone: it answers the derived folder where
// `/tmp/faster-dev` is due, and two builds of one app share one `native.json`.
test('the launcher remembers under the ABIDE_DATA_DIR the environment sets — 38.73', () => {
    const asFound = process.env.ABIDE_DATA_DIR
    try {
        process.env.ABIDE_DATA_DIR = '/tmp/faster-dev'
        expect(launcherDataDirectory()).toBe('/tmp/faster-dev')
        delete process.env.ABIDE_DATA_DIR
        expect(launcherDataDirectory()).toBe(derived().ABIDE_DATA_DIR as string)
    } finally {
        if (asFound === undefined) delete process.env.ABIDE_DATA_DIR
        else process.env.ABIDE_DATA_DIR = asFound
    }
})

test('a maximum below the minimum is refused — 38.151', () => {
    expect(launcherOf({ maxWidth: 400 })).toContain(
        'maximum size below its minimum size',
    )
    expect(launcherOf({ maxWidth: 400, minWidth: 300 })).toMatchObject({
        maxWidth: 400,
    })
})

// 38.155 — THE BRIDGE DECIDES FROM THE PAGE WHICH PRESSES ARE THE TITLEBAR'S. THE REVERT: drop the
// control check, and the press on the button inside the titlebar posts a drag — 2 where 1 is due.
test('a press on the titlebar drags and a double press zooms, and a control in it is left alone — 38.155', () => {
    const posted: string[] = []
    const scope = globalThis as { webkit?: unknown }
    scope.webkit = {
        messageHandlers: {
            abideWindow: {
                postMessage: (message: string) => posted.push(message),
            },
        },
    }
    const header = document.createElement('header')
    header.setAttribute('data-abide-titlebar', '')
    header.innerHTML = '<span>Deals</span><button>New</button>'
    document.body.append(header)
    const press = (target: Element, detail: number): void => {
        target.dispatchEvent(
            new MouseEvent('mousedown', { bubbles: true, button: 0, detail }),
        )
    }
    windowBridge()
    try {
        press(header.querySelector('span') as Element, 1)
        press(header.querySelector('button') as Element, 1)
        press(header, 2)
        press(document.body, 1)
        expect(posted).toEqual(['drag', 'zoom'])
    } finally {
        header.remove()
        delete scope.webkit
    }
})

// What the native window does for `pageBridge`: hears what the page posts.
function playWindow(): { posted: string[]; [Symbol.dispose](): void } {
    const posted: string[] = []
    const scope = globalThis as { webkit?: unknown }
    const before = {
        print: globalThis.print,
        Notification: globalThis.Notification,
    }
    scope.webkit = {
        messageHandlers: {
            abidePage: {
                postMessage: (message: string) => posted.push(message),
            },
        },
    }
    return {
        posted,
        [Symbol.dispose]() {
            delete (navigator as { setAppBadge?: unknown }).setAppBadge
            delete (navigator as { clearAppBadge?: unknown }).clearAppBadge
            Object.assign(globalThis, before)
            delete scope.webkit
        },
    }
}

// 38.188 — THE BADGING API, AS THE STANDARD HAS IT, CARRIED TO THE DOCK. THE REVERT: drop the
// range check in `pageBridge`; `setAppBadge(-1)` resolves and posts `badge -1` where it rejects.
test('setAppBadge posts a count, a flag or none, and refuses what is no count — 38.188', async () => {
    using window = playWindow()
    pageBridge('default')
    const badging = navigator as Navigator & {
        setAppBadge(contents?: number): Promise<void>
        clearAppBadge(): Promise<void>
    }
    await badging.setAppBadge(3)
    await badging.setAppBadge(2.9)
    await badging.setAppBadge()
    await badging.setAppBadge(0)
    await badging.setAppBadge(7)
    await badging.clearAppBadge()
    await expect(badging.setAppBadge(-1)).rejects.toThrow(TypeError)
    await expect(badging.setAppBadge(Number.NaN)).rejects.toThrow(TypeError)
    expect(window.posted).toEqual([
        'badge 3',
        'badge 2',
        'badge flag',
        'badge ',
        'badge 7',
        'badge ',
    ])
})

// 38.189 — PRINT IS THE PLATFORM'S. THE REVERT: drop the `print` definition in `pageBridge`; the
// page's own `print` runs, and 0 messages are posted where 1 is due.
test('print asks the window to print the page — 38.189', () => {
    using window = playWindow()
    pageBridge('default')
    print()
    expect(window.posted).toEqual(['print'])
})

// 38.190 — A NOTIFICATION IS SHOWN ONLY ONCE ALLOWED, AND HEARS ITS CLICK BY ITS ID. THE REVERT:
// drop the `permission !== 'granted'` guard in `pageBridge`; the first notification is posted
// where it errors, 2 notify messages where 1 is due.
test('Notification asks, shows once allowed, and hears its click — 38.190', async () => {
    using window = playWindow()
    pageBridge('default')
    expect(Notification.permission).toBe('default')
    const heard: string[] = []
    const refused = new Notification('Too soon')
    refused.onerror = () => heard.push('error')
    await Promise.resolve()

    const asked = Notification.requestPermission()
    expect(window.posted.at(-1)).toBe('permission')
    dispatchEvent(new CustomEvent('abide:permission', { detail: 'granted' }))
    expect(await asked).toBe('granted')
    expect(Notification.permission).toBe('granted')

    const won = new Notification('Deal won', { body: 'Acme', tag: 'acme' })
    won.onshow = () => heard.push('show')
    won.onclick = () => heard.push('click')
    await Promise.resolve()
    dispatchEvent(
        new CustomEvent('abide:notification', {
            detail: { id: 'acme', type: 'click' },
        }),
    )
    const notified = window.posted.filter((message) =>
        message.startsWith('notify '),
    )
    expect(notified).toEqual([
        `notify ${JSON.stringify({ id: 'acme', title: 'Deal won', body: 'Acme', silent: false })}`,
    ])
    expect(heard).toEqual(['error', 'show', 'click'])
    const closing = new Notification('Later', { tag: 'later' })
    await Promise.resolve()
    closing.close()
    expect(window.posted.at(-1)).toBe('close later')
})

// 38.80 — THE `onLauncher` `macos/launcher.abide`'s SERVER BLOCK CALLS IS WHAT THE LAUNCH READS: the file is
// imported out of the build as `runNative` imports it, and the last one filed is the answer read.
// THE REVERT: have `onLauncher` file nothing (`return () => {}` in `hooks.ts`); importing the file
// files 0 where 1 is due, and the launch would read the default width, 1100, where 1200 is due.
test('the launch reads what launcher.abide files with onLauncher — 38.80', async () => {
    const app = appFixture({
        'index.abide': '<main>home</main>',
        'macos/launcher.abide': `<script server>
import { onLauncher } from '@abide/abide/server'

onLauncher(() => ({ width: 1200 }))
</script>
`,
    })
    const built = await buildApp(app, undefined, ['--macos'])
    expect(built.exitCode, built.stderr).toBe(0)
    const before = HOOKS.launcher.length
    await servedBuild(app, buildDirectory(app), undefined)
    await import(`${app}/${launcherFile('macos')}`)
    expect(HOOKS.launcher.length).toBe(before + 1)
    expect(launcherOf(HOOKS.launcher.at(-1)?.item())).toMatchObject({
        width: 1200,
        height: 760,
    })
})

// 38.82 — A LAUNCHER WITH MARKUP PAINTS, ONE OF SCRIPT BLOCKS ALONE DOES NOT: `abide build` and
// `abide dev` both read the compile's `launcherPaints` to choose the app's page over the built-in
// one. THE REVERT: answer `launcherPaints: false` in `compileApp`; [false, false] where
// [true, false] is due.
test('the compile records whether launcher.abide paints — 38.82', async () => {
    const compiledWith = (launcher: string) =>
        compileApp(
            appFixture({
                'index.abide': '<main>home</main>',
                'macos/launcher.abide': launcher,
            }),
            undefined,
            'macos',
        )
    const painting = await compiledWith('<main id="launch">launch</main>')
    const scripted = await compiledWith(`<script server>
import { onLauncher } from '@abide/abide/server'

onLauncher(() => ({ width: 1200 }))
</script>
`)
    expect([painting.launcherPaints, scripted.launcherPaints]).toEqual([
        true,
        false,
    ])
})

// 38.107 — A CALL THE LAUNCH NEVER READS IS REFUSED, naming the file. THE REVERT: drop the
// `refuseStrayLauncher` call in `compileApp`; the build exits 0, and the page's width is never read.
test('onLauncher called outside launcher.abide is a build error naming the file — 38.107', async () => {
    const app = appFixture({
        'index.abide': `<script server>
import { onLauncher } from '@abide/abide/server'

onLauncher(() => ({ width: 1200 }))
</script>

<main>home</main>`,
    })
    const built = await buildApp(app)
    expect(built.exitCode).not.toBe(0)
    expect(built.stderr).toContain('index.abide calls onLauncher')
    expect(built.stderr).toContain('38.107')
})

// 38.167 — THE MENU BAR EXTRA'S PAGE IS ANSWERED BY THE APP, OUTSIDE EVERY LAYOUT, at an address in
// abide's own namespace. THE REVERTS: drop the `MENU_BAR_ADDRESS` arm of `isFrameworkAddress`; the
// framework lane answers it, a 404. Or drop the `MENU_BAR_PAGE` guard in `routesOf`; the root
// layout's `chrome` wraps the panel.
test('macos/menubar.abide is a page answered outside every layout — 38.167', async () => {
    const { base, stop } = await serveApp(
        {
            'index.abide': '<main>home</main>',
            'layout.abide': '<nav>chrome</nav><slot/>',
            'macos/menubar.abide': '<main>panel</main>',
        },
        process.env,
        ['--macos'],
    )
    try {
        const answered = await fetch(`${base}/__abide/menubar`)
        expect(answered.status).toBe(200)
        const html = await answered.text()
        expect(html).toContain('<main')
        expect(html).toContain('panel')
        expect(html).not.toContain('chrome')
        expect(await (await fetch(`${base}/`)).text()).toContain('chrome')
    } finally {
        stop()
    }
})

const PAGE: Launch = {
    name: 'ledger',
    start: '/start',
    connect: '/connect',
    fields: [],
    url: '',
    failure: undefined,
    focus: undefined,
    icon: undefined,
    accent: undefined,
}

test('the launcher page is dragged by a strip as tall as the titlebar — 38.164', () => {
    expect(launcherPage(PAGE)).toContain(
        '<div class="titlebar" data-abide-titlebar></div>',
    )
})

test('a start that asks for nothing posts from the page, with no dialog — 38.102', () => {
    const page = launcherPage(PAGE)
    expect(page).toContain('<form method="post" action="/start">')
    expect(page).not.toContain('id="start-dialog"')
    expect(page).toContain('data-opens="connect-dialog"')
})

test('a refused start opens its dialog on the refusal — 38.102', () => {
    const page = launcherPage({
        ...PAGE,
        failure: { form: 'start', message: 'no port', issues: {} },
    })
    expect(page).toContain('id="start-dialog"')
    expect(page).toContain("open('start-dialog')")
})

// THE REVERT: open only a refused form's dialog, as the first cut of this page did; the Connect…
// menu item lands on the page with nothing open.
test('the Connect… menu item opens the connect dialog — 38.102', () => {
    expect(launcherPage({ ...PAGE, focus: 'connect' })).toContain(
        "open('connect-dialog')",
    )
    // A start with nothing to ask has no dialog, so there is nothing to open.
    expect(launcherPage({ ...PAGE, focus: 'start' })).not.toContain(
        "open('start-dialog')",
    )
})

// 38.170, 38.177 — THE MENU BAR EXTRA'S MENU OPENS THE WINDOW FIRST, whatever the page filed, since
// a primary click on an extra with a panel never reaches it. THE REVERT: drop the `window` item from
// `menuBarExtraMenu`; the menu leads with the page's own and nothing in it shows the window.
test('the menu bar extra’s menu opens the window, then the page’s menus, then Quit — 38.170, 38.177', () => {
    expect(menuBarExtraMenu('Faster', [])).toEqual([
        { label: 'Open Faster', role: 'window' },
        'separator',
        { label: 'Quit Faster', role: 'quit', key: 'cmd+q' },
    ])
    expect(menuBarExtraMenu('Faster', [{ label: 'Refresh', id: 0 }])).toEqual([
        { label: 'Open Faster', role: 'window' },
        'separator',
        { label: 'Refresh', id: 0 },
        'separator',
        { label: 'Quit Faster', role: 'quit', key: 'cmd+q' },
    ])
})

// 38.176 — A NEW WINDOW ONTO THE APP IS THE WINDOW; anything else, or anything while the launcher
// shows, is the system's to open. THE REVERT: answer `shown !== undefined`; another site's page
// opens in the window.
test('a new window onto the app the window shows opens in the window — 38.176', () => {
    const shown = 'http://127.0.0.1:4100/crm/'
    expect(opensInWindow('http://127.0.0.1:4100/crm/deals/7', shown)).toBe(true)
    expect(opensInWindow('http://127.0.0.1:4100/other/', shown)).toBe(false)
    expect(opensInWindow('https://example.com/', shown)).toBe(false)
    expect(opensInWindow('http://127.0.0.1:4100/crm/deals/7', undefined)).toBe(
        false,
    )
})

// 38.355 — THE PAGE A URL NAMES, however many slashes follow its scheme. THE REVERT: read the path with
// `new URL(given).pathname`; `notes://a/1` loses its host, and lands on `/1`.
test('a URL the app is opened with names a page of the app shown — 38.355', () => {
    const shown = 'http://127.0.0.1:4100/crm/'
    for (const given of ['notes:///a/1', 'notes://a/1', 'notes:/a/1'])
        expect(openedAddress(given, shown)).toBe(`${shown}a/1`)
    expect(openedAddress('notes:///a?tab=1#won', shown)).toBe(
        `${shown}a?tab=1#won`,
    )
    expect(openedAddress('notes://', shown)).toBe(shown)
    // connected to as typed, with no trailing slash and a query of its own
    expect(openedAddress('notes:///a', 'https://x.test/app?tab=1')).toBe(
        'https://x.test/app/a',
    )
})

// 38.356 — ANY SITE CAN WRITE ONE. THE REVERT: answer `address.href` unchecked; the first four climb
// out of the mount, and the rest reach abide's own addresses.
test('a URL the app is opened with reaches the app’s own pages alone — 38.356', () => {
    const shown = 'http://127.0.0.1:4100/crm/'
    for (const given of [
        'notes:///../other',
        'notes:///a/../../other',
        'notes:///%2e%2e/other',
        'notes:///..\\other',
        'notes:///__abide/device?code=x',
        'notes://__abide',
        'notes:///%5F_abide/login',
        'notes:///a/..//__abide/login',
        'notes:///__abide%2Flogin',
        'notes:///__abide/%zz',
    ])
        expect([given, openedAddress(given, shown)]).toEqual([given, shown])
    // An address written into the path stays a path.
    for (const given of ['notes:https://evil.test/', 'notes:////evil.test/'])
        expect(new URL(openedAddress(given, shown)).origin).toBe(
            'http://127.0.0.1:4100',
        )
    expect(openedAddress('notes:///__abided', shown)).toBe(`${shown}__abided`)
})

// 38.168, 38.176 — AN APP CONNECTED TO AS IT WAS TYPED, with no `/` at its end. THE REVERT: read `shown` as it
// stands; `/apple` is taken for a page of `/app`, and the panel is asked for at `/app__abide/menubar`.
test('an app connected to without a trailing slash is read as the app it is — 38.168, 38.176', async () => {
    const shown = 'https://x.test/app'
    expect(opensInWindow('https://x.test/apple', shown)).toBe(false)
    expect(opensInWindow('https://x.test/app', shown)).toBe(true)
    // THE REVERT: compare the address whole with the base; its index under a query or a hash is `false`.
    expect(opensInWindow('https://x.test/app?tab=1', shown)).toBe(true)
    expect(opensInWindow('https://x.test/app#won', shown)).toBe(true)
    expect(opensInWindow('https://x.test/app/deals', `${shown}?tab=1`)).toBe(
        true,
    )
    const asked: string[] = []
    const page = panelPages(async (address) => {
        asked.push(address)
        return true
    })
    expect(await page(shown)).toBe('https://x.test/app/__abide/menubar')
    await page(shown)
    expect(asked).toEqual(['https://x.test/app/__abide/menubar'])
})

// 38.168 — AN APP THAT DID NOT ANSWER IS ASKED AGAIN. THE REVERT: keep whatever was answered; the second press
// is given the first one's no, `undefined` where the page is due.
test('a panel whose app was away opens once it answers — 38.168', async () => {
    let up = false
    const page = panelPages(async () => up)
    expect(await page('https://x.test/')).toBeUndefined()
    up = true
    expect(await page('https://x.test/')).toBe('https://x.test/__abide/menubar')
})

/** An app as `NativeSession` boots one: a real server on `listen`, counted on `stop`. */
function fakeApp(stopped: string[], name: string): App {
    let server: Bun.Server<unknown> | undefined
    return {
        fetch: async () => new Response(name),
        run: async (fn) => await fn(),
        async listen(options) {
            server = Bun.serve({
                hostname: options?.hostname ?? '127.0.0.1',
                port: 0,
                fetch: () => new Response(name),
            })
            LISTENING.server = server
        },
        async stop() {
            stopped.push(name)
            await server?.stop(true)
        },
        [Symbol.asyncDispose]: async () => {},
    }
}

const BOTH = launcherOf({}) as Launcher

// 38.71-38.75 — THE WINDOW'S STATE, WITH NO WINDOW: a start serves the app booted here, a connect
// stops it and shows the address instead, and the next launch does again what this one did last.
// THE REVERT: drop `await this.disconnect()` from `NativeSession.connect`; the started app is left
// serving behind the connected one, and `stopped` reads [] where ['first'] is due.
test('a session switches between the app it started and one it connected to — 38.71, 38.73, 38.74', async () => {
    const directory = `${tmpdir()}/abide-native-${crypto.randomUUID()}`
    const stopped: string[] = []
    const elsewhere = Bun.serve({
        hostname: '127.0.0.1',
        port: 0,
        fetch: () => new Response('remote'),
    })
    const remote = `${elsewhere.url.origin}/`
    let boots = 0
    const boot = async () =>
        fakeApp(stopped, boots++ === 0 ? 'first' : 'second')
    try {
        const session = await NativeSession.open(directory, boot)
        expect(session.shown).toBeUndefined()

        expect(
            await session.start({ NATIVE_TEST_NAME: 'ledger' }),
        ).toBeUndefined()
        const served = session.shown as string
        expect(await (await fetch(served)).text()).toBe('first')
        expect(session.remembered.last).toEqual({
            start: { NATIVE_TEST_NAME: 'ledger' },
        })

        // A connect that fails leaves the app standing, and its refusal is shown once.
        expect((await session.connect('ftp://nowhere'))?.form).toBe('connect')
        expect(session.shown).toBe(served)
        expect(session.takeFailure()?.message).toBe(
            'ftp://nowhere is not an address.',
        )
        expect(session.takeFailure()).toBeUndefined()

        expect(await session.connect(elsewhere.url.origin)).toBeUndefined()
        expect(stopped).toEqual(['first'])
        expect(session.shown).toBe(remote)

        // 38.73 — the next launch reads what this one did last, and does it again.
        const relaunched = await NativeSession.open(directory, boot)
        expect(relaunched.remembered.last).toEqual({ connect: remote })
        await relaunched.resume(BOTH, {})
        expect(relaunched.shown).toBe(remote)

        // 38.74 — a disconnect forgets it, so the launch after shows the launcher.
        await relaunched.forget()
        expect(relaunched.shown).toBeUndefined()
        const forgotten = await NativeSession.open(directory, boot)
        await forgotten.resume(BOTH, {})
        expect(forgotten.shown).toBeUndefined()
    } finally {
        delete process.env.NATIVE_TEST_NAME
        LISTENING.server = undefined
        await elsewhere.stop(true)
        await rm(directory, { recursive: true, force: true })
    }
})

// 38.355 — A URL THAT ARRIVES BEFORE THE APP waits for it, across a start refused, and is shown once.
// THE REVERT: answer from `opened` wherever `shown` is set, `landed` or not; the URL that arrives
// between the start and the window's load is answered at once, and its page is loaded over.
test('a URL the app is opened with waits for the app to be shown — 38.355', async () => {
    const directory = `${tmpdir()}/abide-native-${crypto.randomUUID()}`
    try {
        const session = await NativeSession.open(directory, async () =>
            fakeApp([], 'notes'),
        )
        expect(session.opened('notes:///a/1')).toBeUndefined()
        expect(session.land()).toBeUndefined()
        await session.connect('ftp://nowhere')
        await session.start({})
        const shown = session.shown as string
        // the last of two is the one shown
        expect(session.opened('notes:///a/2')).toBeUndefined()
        expect(session.land()).toBe(`${shown}a/2`)
        expect(session.land()).toBe(shown)
        // running: at once
        expect(session.opened('notes:///a/3')).toBe(`${shown}a/3`)
        // stopped, it waits again
        await session.disconnect()
        expect(session.opened('notes:///a/4')).toBeUndefined()
        await session.start({})
        expect(session.land()).toBe(`${session.shown}a/4`)
        await session.disconnect()
    } finally {
        LISTENING.server = undefined
        await rm(directory, { recursive: true, force: true })
    }
})

// 38.278 — A SPLIT APP'S WINDOW CONNECTS TO ITS NATIVE BUILD ALONE: a server whose health account
// names another build is refused, the session showing what it showed; an unsplit app's connects to it.
// 38.277 — what the window connected to is what a command of the native executable reaches. THE
// REVERT: drop the `this.only` check from `NativeSession.connect`; the split session connects, and
// `shown` reads the web server. Or hold every app to `'macos'`, and the Linux app's server is refused it.
test("a split app's launcher refuses to connect to its web build — 38.278, 38.277", async () => {
    const directory = `${tmpdir()}/abide-native-${crypto.randomUUID()}`
    const web = Bun.serve({
        hostname: '127.0.0.1',
        port: 0,
        fetch: () => Response.json({ build: 'web' }),
    })
    const linux = Bun.serve({
        hostname: '127.0.0.1',
        port: 0,
        fetch: () => Response.json({ build: 'linux' }),
    })
    const boot = async () => fakeApp([], 'here')
    try {
        const split = await NativeSession.open(directory, boot, 'linux')
        const refused = await split.connect(web.url.origin)
        expect(refused?.message).toContain('serves the web build')
        expect(split.shown).toBeUndefined()
        expect(await rememberedConnect(directory)).toBeUndefined()

        expect(await split.connect(linux.url.origin)).toBeUndefined()
        expect(split.shown).toBe(`${linux.url.origin}/`)

        const unsplit = await NativeSession.open(directory, boot)
        expect(await unsplit.connect(web.url.origin)).toBeUndefined()
        expect(unsplit.shown).toBe(`${web.url.origin}/`)
        expect(await rememberedConnect(directory)).toBe(`${web.url.origin}/`)
    } finally {
        await Promise.all([web.stop(true), linux.stop(true)])
        await rm(directory, { recursive: true, force: true })
    }
})

// 38.280 — THE SERVER THE NATIVE APP SERVES IS KEPT WHILE IT SERVES: a start writes its address and
// the process serving it beside `native.json`, a disconnect forgets it, and an address whose process
// has ended is no server. THE REVERT: drop the `server.json` write from `NativeSession.start`;
// `servedNow` reads `undefined` while the app serves.
test('the native app keeps the address of the server it serves while it serves — 38.280', async () => {
    const directory = `${tmpdir()}/abide-native-${crypto.randomUUID()}`
    try {
        const session = await NativeSession.open(directory, async () =>
            fakeApp([], 'here'),
        )
        expect(await session.start({})).toBeUndefined()
        expect(await servedNow(directory)).toBe(session.shown as string)
        await session.disconnect()
        expect(await servedNow(directory)).toBeUndefined()
        // A process that ended without forgetting.
        const ended = Bun.spawn(['true'])
        await ended.exited
        await Bun.write(
            `${directory}/server.json`,
            JSON.stringify({ url: 'http://127.0.0.1:1/', pid: ended.pid }),
        )
        expect(await servedNow(directory)).toBeUndefined()
    } finally {
        LISTENING.server = undefined
        await rm(directory, { recursive: true, force: true })
    }
})

// 38.281 — A COMMAND FINDING NO SERVER OPENS THE APP, and reaches the server it starts; one already
// serving is reached without opening anything, and an app that starts none is refused naming the
// clause. THE REVERT: drop the `launch()` call from `launchedServer`; the second ask waits out its
// timeout and throws.
test('a command opens the native app where it serves nothing, and reaches what it starts — 38.281', async () => {
    const directory = `${tmpdir()}/abide-native-${crypto.randomUUID()}`
    const serving = (url: string) =>
        Bun.write(
            `${directory}/server.json`,
            JSON.stringify({ url, pid: process.pid }),
        )
    try {
        let launches = 0
        await serving('http://127.0.0.1:2/')
        expect(
            await launchedServer(directory, () => void launches++, 1000),
        ).toBe('http://127.0.0.1:2/')
        expect(launches).toBe(0)

        await rm(`${directory}/server.json`)
        const launch = () => {
            launches += 1
            void serving('http://127.0.0.1:3/')
        }
        expect(await launchedServer(directory, launch, 5000)).toBe(
            'http://127.0.0.1:3/',
        )
        expect(launches).toBe(1)

        await rm(`${directory}/server.json`)
        expect(
            await launchedServer(directory, () => {}, 300).catch(
                (thrown: Error) => thrown.message,
            ),
        ).toContain('RULEBOOK 38.281')
    } finally {
        await rm(directory, { recursive: true, force: true })
    }
})

// 38.75 — THE PORT THE LAST LAUNCH SERVED ON, OR A REFUSAL NAMING ITS HOLDER: the app's origin, and
// its storage, stay where they were rather than move to a free port. THE REVERT: listen on port 0
// where the remembered one is taken; the start is answered `undefined`.
test('a start refuses a remembered port another process holds, naming it — 38.75', async () => {
    const directory = `${tmpdir()}/abide-native-${crypto.randomUUID()}`
    const held = Bun.listen({
        hostname: '127.0.0.1',
        port: 0,
        socket: { data() {} },
    })
    try {
        await Bun.write(
            `${directory}/native.json`,
            JSON.stringify({ port: held.port }),
        )
        const session = await NativeSession.open(directory, async () => {
            let server: Bun.Server<unknown> | undefined
            return {
                fetch: async () => new Response('here'),
                run: async (fn) => await fn(),
                async listen(options) {
                    server = Bun.serve({
                        hostname: options?.hostname ?? '127.0.0.1',
                        port: options?.port ?? 0,
                        fetch: () => new Response('here'),
                    })
                    LISTENING.server = server
                },
                async stop() {
                    await server?.stop(true)
                },
                [Symbol.asyncDispose]: async () => {},
            } satisfies App
        })
        const refused = await session.start({})
        expect(refused?.message).toContain(`Port ${held.port}`)
        expect(refused?.message).toContain(`pid ${process.pid}`)
        expect(session.shown).toBeUndefined()
    } finally {
        held.stop(true)
        LISTENING.server = undefined
        await rm(directory, { recursive: true, force: true })
    }
})

// 38.282 — THE COMMAND LINE IS LINKED INTO THE DIRECTORY, a link an app made before is replaced, and
// a file the person put there is refused naming it. THE REVERT: remove whatever stands at the link in
// `installCommandLine`; the person's own file is replaced and nothing throws.
test('installing the command line links the executable, and refuses a file abide did not make — 38.282', async () => {
    const directory = `${tmpdir()}/abide-bin-${crypto.randomUUID()}`
    const old = '/Applications/Old.app/Contents/MacOS/ledger'
    const now = '/Applications/Ledger.app/Contents/MacOS/ledger'
    try {
        expect(
            await installCommandLine(old, 'ledger', directory, directory),
        ).toBe('Installed `ledger`: run it in a terminal.')
        expect(await readlink(`${directory}/ledger`)).toBe(old)
        expect(
            await installCommandLine(now, 'ledger', directory, '/usr/bin'),
        ).toContain('which your PATH does not hold')
        expect(await readlink(`${directory}/ledger`)).toBe(now)

        await rm(`${directory}/ledger`)
        await Bun.write(`${directory}/ledger`, '#!/bin/sh\n')
        expect(
            await installCommandLine(now, 'ledger', directory, directory).catch(
                (thrown: Error) => thrown.message,
            ),
        ).toContain('RULEBOOK 38.282')
        expect(await Bun.file(`${directory}/ledger`).text()).toBe('#!/bin/sh\n')
        await rm(`${directory}/ledger`)
        await symlink('/usr/local/bin/other', `${directory}/ledger`)
        expect(
            await installCommandLine(now, 'ledger', directory, directory).catch(
                (thrown: Error) => thrown.message,
            ),
        ).toContain('RULEBOOK 38.282')
    } finally {
        await rm(directory, { recursive: true, force: true })
    }
})

// 38.283 — CLAUDE CODE IS TOLD THROUGH ITS OWN `claude mcp add`, once: a server of that name for this
// executable is already there, and one for anything else is refused naming the clause. A stand-in
// `claude` keeps what it was added. THE REVERT: drop the `claude mcp get` check from `registerMcp`;
// the second registration adds again and the stranger's server is overwritten.
test('adding the app to Claude Code registers its mcp once, and refuses another of its name — 38.283', async () => {
    const directory = `${tmpdir()}/abide-claude-${crypto.randomUUID()}`
    const claude = `${directory}/claude`
    const state = `${directory}/state`
    await Bun.write(
        claude,
        `#!/bin/sh
case "$2" in
  get) if [ -f "${state}" ]; then cat "${state}"; exit 0; else echo "No MCP server found" >&2; exit 1; fi ;;
  add) shift 2; echo "$@" > "${state}"; exit 0 ;;
esac
`,
    )
    await chmod(claude, 0o755)
    const executable = '/Applications/Ledger.app/Contents/MacOS/ledger'
    try {
        expect(await registerMcp(claude, 'ledger', executable)).toContain(
            'Added `ledger`',
        )
        expect((await Bun.file(state).text()).trim()).toBe(
            `--scope user ledger -- ${executable} mcp`,
        )
        expect(await registerMcp(claude, 'ledger', executable)).toBe(
            'Claude Code already has `ledger`.',
        )
        await Bun.write(state, 'ledger: npx some-other-server\n')
        expect(
            await registerMcp(claude, 'ledger', executable).catch(
                (thrown: Error) => thrown.message,
            ),
        ).toContain('RULEBOOK 38.283')
    } finally {
        await rm(directory, { recursive: true, force: true })
    }
})

// 38.278 — AN APP IS SPLIT WHERE IT HAS BOTH BUILDS AND A BUILD DIRECTORY HOLDS A PAGE OR AN RPC FILE.
// The native app's own two pages, its bundle and a component are none. THE REVERT: answer
// `buildsOf(root).length === 2` alone in `isSplit`; the app holding only the launcher and the bundle
// reads as split.
test('an app is split by a route in a build directory, never by the native app’s own files — 38.278', () => {
    const app = (files: Record<string, string>) =>
        `${temporaryModule({ 'src/index.abide': '<main>x</main>', ...files })}/src`
    expect(isSplit(app({}))).toBe(false)
    expect(
        isSplit(
            app({
                'src/macos/launcher.abide': '<main>launch</main>',
                'src/macos/menubar.abide': '<main>menu</main>',
                'src/macos/lib/Info.plist': '<plist/>',
                'src/macos/lib/Panel.abide': '<p>panel</p>',
                'src/macos/layout.abide': '<slot />',
            }),
        ),
    ).toBe(false)
    expect(isSplit(app({ 'src/macos/studio.abide': '<main>s</main>' }))).toBe(
        true,
    )
    expect(
        isSplit(
            app({
                'src/macos/launcher.abide': '<main>launch</main>',
                'src/web/getFeed.rpc.ts': 'export default 1',
            }),
        ),
    ).toBe(true)
})

// 38.73 — A VALUE NOBODY CHANGED IS NOT REMEMBERED, so the next launch takes what the app offers
// then: a default a release moved reaches a copy started before it. THE REVERT: remember `values`
// rather than `kept` in `NativeSession.start`; the relaunch boots with NATIVE_TEST_REGION pinned to
// `eu`, the default the release moved away from.
test('a start remembers only the values changed from what its form offered — 38.73', async () => {
    const directory = `${tmpdir()}/abide-native-${crypto.randomUUID()}`
    const stopped: string[] = []
    const seen: (string | undefined)[] = []
    const boot = async () => {
        seen.push(process.env.NATIVE_TEST_REGION)
        return fakeApp(stopped, 'app')
    }
    try {
        const session = await NativeSession.open(directory, boot)
        await session.start(
            { NATIVE_TEST_NAME: 'ledger', NATIVE_TEST_REGION: 'eu' },
            { NATIVE_TEST_NAME: '', NATIVE_TEST_REGION: 'eu' },
        )
        expect(seen).toEqual(['eu'])
        expect(session.remembered.last).toEqual({
            start: { NATIVE_TEST_NAME: 'ledger' },
        })
        expect(session.remembered.values).toEqual({
            NATIVE_TEST_NAME: 'ledger',
        })
        await session.disconnect()

        // The next launch is a fresh process: nothing the last one started under is in its env.
        delete process.env.NATIVE_TEST_NAME
        delete process.env.NATIVE_TEST_REGION
        const relaunched = await NativeSession.open(directory, boot)
        await relaunched.resume(BOTH, {
            NATIVE_TEST_NAME: '',
            NATIVE_TEST_REGION: 'us',
        })
        expect(seen).toEqual(['eu', undefined])
        expect(relaunched.remembered.last).toEqual({
            start: { NATIVE_TEST_NAME: 'ledger' },
        })
        await relaunched.disconnect()
    } finally {
        delete process.env.NATIVE_TEST_NAME
        delete process.env.NATIVE_TEST_REGION
        LISTENING.server = undefined
        await rm(directory, { recursive: true, force: true })
    }
})

// 38.73 — THE START AT LAUNCH FORGETS AS ANY START DOES: a remembered value the app has since come to
// offer is no longer the person's, so the release after that moves it reaches the copy. THE REVERT:
// `this.start(last.start)` in `resume`, with no `offered`; `us` stays remembered, and the third
// launch boots with NATIVE_TEST_REGION pinned to it rather than at the `ap` its release offers.
test('a start at launch forgets a remembered value the app now offers — 38.73', async () => {
    const directory = `${tmpdir()}/abide-native-${crypto.randomUUID()}`
    const seen: (string | undefined)[] = []
    const boot = async () => {
        seen.push(process.env.NATIVE_TEST_REGION)
        return fakeApp([], 'app')
    }
    const relaunch = async (offered: Record<string, string>) => {
        delete process.env.NATIVE_TEST_REGION
        const session = await NativeSession.open(directory, boot)
        await session.resume(BOTH, offered)
        await session.disconnect()
        return session
    }
    try {
        const session = await NativeSession.open(directory, boot)
        await session.start(
            { NATIVE_TEST_REGION: 'us' },
            { NATIVE_TEST_REGION: 'eu' },
        )
        await session.disconnect()
        // A release makes `us` the default, and the next one moves it on to `ap`.
        const adopted = await relaunch({ NATIVE_TEST_REGION: 'us' })
        expect(adopted.remembered.last).toEqual({ start: {} })
        await relaunch({ NATIVE_TEST_REGION: 'ap' })
        expect(seen).toEqual(['us', 'us', undefined])
    } finally {
        delete process.env.NATIVE_TEST_REGION
        LISTENING.server = undefined
        await rm(directory, { recursive: true, force: true })
    }
})

// 38.182 — A LAUNCHER WITH ONE FORM AND NOTHING TO ASK starts at once, so the window opens on the app
// rather than on a lone button. A form with a field, or a second form, still waits for the person.
// THE REVERT: drop the last arm of `NativeSession.resume`; the first launch shows nothing.
test('a launcher whose one form asks for nothing starts at launch — 38.182', async () => {
    const directory = `${tmpdir()}/abide-native-${crypto.randomUUID()}`
    const startOnly = launcherOf({ connect: false }) as Launcher
    try {
        const asks = await NativeSession.open(directory, async () =>
            fakeApp([], 'app'),
        )
        await asks.resume(startOnly, { NATIVE_TEST_REGION: 'eu' })
        expect(asks.shown).toBeUndefined()
        await asks.resume(BOTH, {})
        expect(asks.shown).toBeUndefined()

        const session = await NativeSession.open(directory, async () =>
            fakeApp([], 'app'),
        )
        await session.resume(startOnly, {})
        expect(session.shown).toBeDefined()
        expect(session.remembered.last).toEqual({ start: {} })
        await session.disconnect()
    } finally {
        LISTENING.server = undefined
        await rm(directory, { recursive: true, force: true })
    }
})

// 38.187 — TOLD TO START AT ONCE, the launcher does so with a form that asks and connecting still
// offered: the defaults are what it starts with, and nothing of them is remembered as the person's.
// THE REVERT: drop the `'immediately'` arm of `NativeSession.resume`; the first launch shows nothing.
test('a launcher told to start immediately starts at launch whatever it asks — 38.187', async () => {
    const directory = `${tmpdir()}/abide-native-${crypto.randomUUID()}`
    const immediately = launcherOf({ start: 'immediately' }) as Launcher
    try {
        const session = await NativeSession.open(directory, async () =>
            fakeApp([], 'app'),
        )
        await session.resume(immediately, { NATIVE_TEST_REGION: 'eu' })
        expect(session.shown).toBeDefined()
        expect(session.remembered.values).toEqual({})
        await session.disconnect()
    } finally {
        LISTENING.server = undefined
        await rm(directory, { recursive: true, force: true })
    }
})

// 38.175 — THE LAUNCHER'S OWN PRINCIPAL SECRET is minted once and kept beside what it remembers, so a
// sign-in sealed under it still opens after a relaunch, and a disconnect does not forget it. THE
// REVERT: mint it in `open` without reading `native.json` over it; the relaunch reads another.
test('the launcher mints a principal secret once and keeps it across launches — 38.175', async () => {
    const directory = `${tmpdir()}/abide-native-${crypto.randomUUID()}`
    try {
        const session = await NativeSession.open(directory, async () =>
            fakeApp([], 'app'),
        )
        const secret = session.remembered.principalSecret
        expect(secret).toMatch(/^[0-9a-f]{64}$/)
        await session.start({})
        await session.forget()
        const relaunched = await NativeSession.open(directory, async () =>
            fakeApp([], 'app'),
        )
        expect(relaunched.remembered.principalSecret).toBe(secret)
        const elsewhere = await NativeSession.open(
            `${directory}-other`,
            async () => fakeApp([], 'app'),
        )
        expect(elsewhere.remembered.principalSecret).not.toBe(secret)
    } finally {
        LISTENING.server = undefined
        await rm(directory, { recursive: true, force: true })
    }
})

// 38.72 — A START THE APP REFUSES IS THE START FORM'S: nothing is shown, and the refusal names it.
test('a start whose boot throws is refused on the start form — 38.72', async () => {
    const directory = `${tmpdir()}/abide-native-${crypto.randomUUID()}`
    try {
        const session = await NativeSession.open(directory, async () => {
            throw new Error('PORT is not a number')
        })
        expect(await session.start({})).toEqual({
            form: 'start',
            message: 'PORT is not a number',
            issues: {},
        })
        expect(session.shown).toBeUndefined()
        expect(session.remembered.last).toBeNull()
    } finally {
        await rm(directory, { recursive: true, force: true })
    }
})

// 38.88 — THE BAR IS BUILT AGAIN ON EVERY MENU FILED, from the same menus. THE REVERT: push `menu` itself;
// the first grows by the second's item on each build, `Reply, Forward, Forward` the second time.
test('building the bar twice leaves the menus it was told of alone — 38.88', () => {
    const added = [
        { label: 'Mail', items: [{ label: 'Reply' }] },
        { label: 'Mail', items: [{ label: 'Forward' }] },
    ]
    const told = structuredClone(added)
    const labels = (): unknown =>
        menuBar('Faster', added, {
            connect: true,
            update: undefined,
            login: undefined,
            develop: undefined,
            dockFollowsWindow: false,
        })
            .filter((menu) => menu !== 'separator' && menu.label === 'Mail')
            .flatMap((menu) => (menu === 'separator' ? [] : (menu.items ?? [])))
    expect(labels()).toEqual([{ label: 'Reply' }, { label: 'Forward' }])
    expect(labels()).toEqual([{ label: 'Reply' }, { label: 'Forward' }])
    expect(added).toEqual(told)
})

// 38.190 — A NOTIFICATION CLOSED IN THE TASK THAT MADE IT IS NEVER SHOWN. THE REVERT: drop the `shown` test from
// its microtask; `notify` is posted after its `close`, and it stands with nothing to hear its click.
test('a notification closed as it is made is not shown — 38.190', async () => {
    using window = playWindow()
    pageBridge('granted')
    new Notification('Never', { tag: 'never' }).close()
    new Notification('First', { tag: 'same' })
    new Notification('Second', { tag: 'same' })
    await Promise.resolve()
    expect(
        window.posted.filter((message) => message.startsWith('notify ')),
    ).toEqual([
        `notify ${JSON.stringify({ id: 'same', title: 'Second', body: '', silent: false })}`,
    ])
})

// 38.176 — A WINDOW ASKED FOR AT NO ADDRESS is not the app's, and is asked for out of a callback nothing
// catches. THE REVERT: hand the text to `new URL`; it throws.
test('an address that is none opens in no window of the app — 38.176', () => {
    expect(opensInWindow('', 'https://x.test/app')).toBe(false)
})

// 38.285, 38.286 — THE PUBLIC URL IS SET AS THE APP IS BUILT, NOT ASKED OF WHOEVER STARTS IT: the
// connect form offers it where nothing was connected to, and the start form leaves a default named
// `APP_` off unless a schema declares it. THE REVERT: keep every default's name in `configFields`;
// `ABIDE_URL` is a field on the form. Drop `publicUrl()` from `connectOffered`; the form offers ''.
test('the connect form offers ABIDE_URL, and the start form asks for no ABIDE_ default — 38.285, 38.286', async () => {
    const unfile = onConfig(() => ({
        ABIDE_URL: 'https://app.test/health',
        NATIVE_TEST_REGION: 'eu',
    }))
    const directory = `${tmpdir()}/abide-native-${crypto.randomUUID()}`
    try {
        expect(configFields({}).map((field) => field.name)).toEqual([
            'NATIVE_TEST_REGION',
        ])
        const session = await NativeSession.open(directory, async () => {
            throw new Error('not booted')
        })
        expect(session.connectOffered).toBe('https://app.test/health')
        session.remembered.url = 'http://nas.local:3000/'
        expect(session.connectOffered).toBe('http://nas.local:3000/')
    } finally {
        unfile()
        await rm(directory, { recursive: true, force: true })
    }
})

// 38.301 — THE DEVELOP MENU STANDS IN `abide dev`'S WINDOW ALONE, last before Window, its Pull from
// Production only where it has one. THE REVERT: drop the `develop` push from `menuBar`; no Develop
// menu is listed.
test("abide dev's window carries a Develop menu, last before Window, and a built app none — 38.301", () => {
    const labels = (develop: { production: boolean } | undefined) =>
        menuBar('Faster', [{ label: 'Mail', items: [{ label: 'Reply' }] }], {
            connect: true,
            update: undefined,
            login: undefined,
            dockFollowsWindow: false,
            develop,
        }).map((menu) => (menu === 'separator' ? '—' : menu.label))
    expect(labels(undefined)).not.toContain('Develop')
    expect(labels({ production: false }).slice(-3)).toEqual([
        'Mail',
        'Develop',
        'Window',
    ])
    const roles = (production: boolean) => {
        const menu = menuBar('Faster', [], {
            connect: true,
            update: undefined,
            login: undefined,
            dockFollowsWindow: false,
            develop: { production },
        }).find((item) => item !== 'separator' && item.label === 'Develop')
        if (menu === undefined || menu === 'separator') return ''
        return (menu.items ?? [])
            .map((item) => (item === 'separator' ? '—' : (item.role ?? '')))
            .join(' ')
    }
    expect(roles(false)).toBe('clearData pullInstalled — showData')
    expect(roles(true)).toBe(
        'clearData pullInstalled pullProduction — showData',
    )
})

// 38.325 — AN APP'S OWN DEVELOP MENU GROWS ABIDE'S, a group of its own after abide's items, and in a
// built app, which carries no Develop menu of abide's, stands as any menu of the app's does. THE
// REVERT: drop the Develop arm from `menuBar`'s loop; the app's Develop stands before abide's, and
// two menus are named Develop.
test("an app's Develop menu grows abide's in abide dev's window — 38.325", () => {
    const bar = (develop: { production: boolean } | undefined) =>
        menuBar(
            'Chartwell',
            [{ label: 'Develop', items: [{ label: 'Replay setup' }] }],
            {
                connect: true,
                update: undefined,
                login: undefined,
                dockFollowsWindow: false,
                develop,
            },
        )
            .filter((menu) => menu !== 'separator' && menu.label === 'Develop')
            .map((menu) =>
                menu === 'separator'
                    ? ''
                    : (menu.items ?? [])
                          .map((item) =>
                              item === 'separator' ? '—' : item.label,
                          )
                          .join('|'),
            )
    expect(bar({ production: false })).toEqual([
        'Clear Data|Pull from Installed App|—|Show Data Folder|—|Replay setup',
    ])
    expect(bar(undefined)).toEqual(['Replay setup'])
})
