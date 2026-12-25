// 38.70 — WHAT `abide build` WRITES AS THE NATIVE APP, STARTED WITH NO COMMAND: a window on the app. Given a command
// it is the executable `abide build` writes (`runCompiled`), so a terminal still reaches every one.
//
// ONE PROCESS, TWO THREADS, ONE ENTRY. The main thread holds the window (`openNativeWindow`) and
// sleeps in AppKit's wait (`appKitLoop`); the launcher's thread — a worker the main thread starts on
// the same entry — holds the app, the launcher's own page, the session and the updater, so the app
// goes on answering while AppKit holds the main thread through a resize or a menu (38.179). The app
// is served on loopback for the window alone. The window's half — the main thread's and what the two
// threads post — is `windowThread`'s.

import { dirname } from 'node:path' // bun has no path utilities of its own
import { isatty } from 'node:tty' // bun exposes no terminal check by descriptor

import {
    isNativeBuild,
    NATIVE_SYSTEMS,
    type NativeBuild,
    nativePlatform,
} from '#shared/BUILDS.ts'
import { messageOf } from '#shared/messageOf.ts'
import { principal } from '#shared/principal.ts'
import { randomToken } from '#shared/randomToken.ts'

import { nativeAppOf, reopened } from './appOf.ts'
import { serveLocally } from './bridgeRelay.ts'
import {
    addDerived,
    derived as appDerived,
    launcherDataDirectory,
    publicUrl,
} from './config.ts'
import { configFields } from './configFields.ts'
import { bootEntered, enterApp } from './createApp.ts'
import { executableName } from './executableName.ts'
import {
    loginLabel,
    type Offered,
    OFFERED_UNREAD,
    offeredBy,
} from './heldSeals.ts'
import { HOOKS, inOrder, reportUnexpected } from './hooks.ts'
import { addedToPath, installCommandLine } from './installCommandLine.ts'
import { keepLogFile } from './keepLogFile.ts'
import { launchAnswer, type LaunchModule } from './launchAnswer.ts'
import { launcherOf } from './launcherOptions.ts'
import type { Launch } from './launcherPage.ts'
import { loginShellPath } from './loginShellPath.ts'
import { LOOPBACK } from './LOOPBACK.ts'
import { menuBarIcon } from './menuBarIcon.ts'
import { NativeSession } from './NativeSession.ts'
import {
    type Checked,
    clearReplaced,
    NativeUpdater,
    RETRY_INTERVAL,
} from './NativeUpdater.ts'
import { holdWindowSeal, windowCookie } from './nativeWindow.ts'
import { plainAnswer } from './plainAnswer.ts'
import { registerMcp } from './registerMcp.ts'
import { updateAddress } from './releases.ts'
import { type ExecutableOrigin, runCompiled } from './runCompiled.ts'
import { type BuildParts, builtSources } from './servedApp.ts'
import { UNVERSIONED } from './UNVERSIONED.ts'
import { unpackedDirectory } from './updateFeed.ts'
import {
    openWindow,
    SHARED_WINDOW_CALLS,
    type WindowCalls,
    windowChannel,
} from './windowThread.ts'

/** What `abide build` read of the launcher's files, carried in the executable. */
export type LauncherParts = {
    /** 38.87 — the name the app shows in its menu bar, its window and its `Launch`. */
    name: string
    /** 38.82 — the build's `launcher.abide` page, where the app has one that paints. */
    launch: (() => Promise<LaunchModule>) | undefined
    /** The document the launch page renders into, its stylesheet already in its head (38.84). */
    document: string
    /** 38.101 — the app's icon as a data URL, and the accent taken from it. */
    icon: string | undefined
    accent: string | undefined
    /** 38.143 — the public half of the key `abide build` signed this build's updates with. */
    publicKey: string
}

export async function runNative(
    origin: ExecutableOrigin,
    parts: BuildParts,
    specifiers: Record<string, () => Promise<Record<string, unknown>>>,
    native: LauncherParts,
): Promise<void> {
    const made = origin.build
    if (
        Bun.argv.length > 2 ||
        !isNativeBuild(made) ||
        process.platform !== NATIVE_SYSTEMS[made].process
    )
        return runCompiled(origin, parts, specifiers, true)
    if (Bun.isMainThread) {
        // 38.362 — FROM A TERMINAL ALONE: the Finder opens no second copy, and the copy an update
        // reopens as (38.145) starts while the one it replaces is still ending.
        if (
            made === 'macos' &&
            (isatty(1) || isatty(2)) &&
            (await import('./frontedRunning.ts')).frontedRunning(
                process.execPath,
            )
        )
            process.exit(0)
        return openWindow(
            native.name,
            origin.package.version ?? UNVERSIONED,
            await menuBarIcon(parts.published),
        )
    }
    await launch(origin, made, () => builtSources(parts), native)
}

/**
 * The launcher's thread: the app, the launcher's page, the session and the updater, and what the
 * window asks of them.
 */
async function launch(
    origin: ExecutableOrigin,
    made: NativeBuild,
    load: () => ReturnType<typeof builtSources>,
    {
        name: appName,
        launch: launchModule,
        document,
        icon,
        accent,
        publicKey,
    }: LauncherParts,
): Promise<void> {
    const { tell, listen } = windowChannel()
    // 44.80 — what a terminal would find, for the app and for the agent its own bridge runs.
    const path = loginShellPath()
    // 37.1 — ENTERED ONCE, before the window: the start form reads `onConfig` and the launcher's
    // `onLauncher` is filed. Every start after it boots in what this entered (`bootEntered`).
    const failedToEnter = await enterApp(origin).then(
        () => undefined,
        (thrown: unknown) => ({ thrown }),
    )
    // 38.186 — once `onConfig` is filed, so the log's folder is `ABIDE_DATA_DIR`'s as `native.json`'s
    // is, and before what failed to enter is thrown, so the file holds it.
    const dataDirectory = launcherDataDirectory()
    keepLogFile(
        dataDirectory,
        executableName(origin.package.name),
        origin.package.version ?? UNVERSIONED,
    )
    if (failedToEnter !== undefined) throw failedToEnter.thrown
    const found = await path
    if (found !== undefined) process.env.PATH = found
    // 38.85 — a launcher page that fails to load leaves the built-in page, with its defaults.
    const launchPage = await launchModule?.().catch((thrown: unknown) => {
        reportUnexpected(thrown)
        return undefined
    })
    // 38.80 — what its `onLauncher` answers.
    const options = launcherOf(inOrder(HOOKS.launcher).at(-1)?.())
    // 38.80 — an `onLauncher` answer the checker would have refused, written where nothing checked it,
    // refused naming the clause it breaks.
    if (typeof options === 'string') throw new Error(`abide: ${options}.`)
    const session = await NativeSession.open(
        dataDirectory,
        () => bootEntered(load),
        origin.split,
        options.network,
        options.networkPort,
    )
    // What the window holds of `session.shown`, told again whenever it moves.
    let toldShown: string | undefined
    const tellShown = (): void => {
        if (session.shown === toldShown) return
        toldShown = session.shown
        tell({ kind: 'shown', address: toldShown })
    }
    // 38.175 — a sign-in seals where the app declares no secret, and still opens after a relaunch:
    // derived, so the app's `onConfig` default and the env both still win (27.2).
    addDerived({
        ABIDE_PRINCIPAL_SECRET: session.remembered.principalSecret,
    })
    // 38.360 — for the app's own commands to call as whoever the window is signed in as.
    holdWindowSeal(
        session.remembered.windowSeal ?? undefined,
        (seal) => void session.rememberSeal(seal).catch(reportUnexpected),
    )
    const token = randomToken(16, 'hex')
    // 44.77, 44.79 — THE WINDOW'S CREDENTIAL, held in a cookie the launcher sets on every page it
    // answers: a cookie is the host's and not the port's, so the app on loopback reads it too, and
    // `SameSite=Strict` keeps a page of any other site from sending it there.
    const secret = randomToken(16, 'hex')
    void serveLocally(secret)
    const credential = windowCookie(secret)
    // 38.73 — the environment as launched: a start writes its values into `process.env`.
    const launched = { ...process.env }
    // 38.73 — what the start form offers with nothing remembered, by field: a start, the one at
    // launch included, keeps only what it sent that differs from it.
    const offered = (): Record<string, string> => {
        const values: Record<string, string> = {}
        for (const field of configFields({ ...appDerived(), ...launched }))
            values[field.name] = field.value
        return values
    }
    // 27.3 — the same derived layer `resolve` starts from, under what was given.
    const derived = (): Record<string, string | undefined> => ({
        ...appDerived(),
        ...process.env,
        ...session.remembered.values,
    })

    const launcher = Bun.serve({
        hostname: LOOPBACK,
        port: 0,
        async fetch(request) {
            const url = new URL(request.url)
            if (!url.pathname.startsWith(`/${token}/`))
                return plainAnswer('not found', 404)
            const answer = await answerLauncher(
                request,
                url,
                url.pathname.slice(token.length + 2),
            )
            tellShown()
            answer.headers.append('set-cookie', credential)
            return answer
        },
    })
    const answerLauncher = async (
        request: Request,
        url: URL,
        action: string,
    ): Promise<Response> => {
        if (options.start && request.method === 'POST' && action === 'start') {
            const form = await request.formData()
            const offering = offered()
            const values: Record<string, string> = {}
            for (const name of Object.keys(offering))
                // THE LAST VALUE OF A NAME: a checkbox follows the hidden `false` it stands in for
                // when unchecked, so `get` — the first — would read every checked box as `false`.
                values[name] = String(form.getAll(name).at(-1) ?? '')
            const started = await session.start(values, offering)
            return started === undefined ? onwards() : page('start')
        }
        if (
            options.connect &&
            request.method === 'POST' &&
            action === 'connect'
        ) {
            const connected = await session.connect(
                String((await request.formData()).get('url') ?? ''),
            )
            return connected === undefined ? onwards() : page('connect')
        }
        // What the window opens on at launch, through here so it carries the credential.
        if (action === 'open') return onwards()
        // The Connect… menu item asks for the page with its connect form open.
        return page(
            url.searchParams.get('focus') === 'connect' ? 'connect' : undefined,
        )
    }
    const base = `${launcher.url.origin}/${token}/`
    // 38.71 — the answer to a start or a connect that took: the app the window now shows.
    const onwards = (): Response =>
        new Response(null, {
            status: 303,
            headers: { location: session.land() ?? base },
        })
    const page = async (
        focus: 'start' | 'connect' | undefined,
    ): Promise<Response> => {
        const shown = session.takeFailure()
        const props: Launch = {
            name: appName,
            start: options.start ? `${base}start` : undefined,
            connect: options.connect ? `${base}connect` : undefined,
            fields: configFields(derived()),
            url: session.connectOffered,
            failure: shown,
            focus:
                shown?.form ??
                (focus === 'connect' && options.connect ? focus : undefined),
            icon,
            accent,
        }
        return launchAnswer(launchPage, document, props)
    }

    const version = origin.package.version ?? UNVERSIONED
    // 38.142 — an executable outside a `.app` has nothing to replace, and checks for nothing.
    const bundled = nativeAppOf(process.execPath, made)
    // 38.144 — what a swap on Windows set aside while its executable ran.
    if (bundled !== undefined && made !== 'macos')
        void clearReplaced(bundled).catch(reportUnexpected)
    // 38.292 — `onLauncher`'s `update`, else the releases `ABIDE_URL` keeps (38.290).
    const appUrl = publicUrl()
    const update = updateAddress(options.update, appUrl)
    const appUrlsFeed =
        appUrl !== undefined &&
        update !== undefined &&
        update.startsWith(`${appUrl}/`)
    // 38.330 — what `ABIDE_URL` offers, read as the app launches and before each read of its feed;
    // reads asked at once share one, and the window hears the first and then only a change.
    let appUrlOffers: Offered | undefined
    let reading: Promise<Offered> | undefined
    const readOffered = (): Promise<Offered> => {
        reading ??= (
            appUrl === undefined
                ? Promise.resolve(OFFERED_UNREAD)
                : offeredBy(appUrl, appUrlOffers ?? OFFERED_UNREAD)
        ).then((read) => {
            reading = undefined
            if (
                appUrlOffers === undefined ||
                read.login !== appUrlOffers.login ||
                read.releases !== appUrlOffers.releases
            )
                tell({
                    kind: 'offered',
                    login: loginLabel(appUrl, read),
                    updates: !appUrlsFeed || read.releases,
                })
            appUrlOffers = read
            return read
        })
        return reading
    }
    // 38.372 — a Linux or Windows app's feed is its target's `app`, below the Mac's at the root.
    const target = made === 'macos' ? undefined : `${nativePlatform(made)}/app`
    const updater =
        update === undefined || bundled === undefined
            ? undefined
            : new NativeUpdater(
                  target === undefined
                      ? update
                      : `${update.replace(/\/$/, '')}/${target}`,
                  publicKey,
                  bundled,
                  version,
                  (staged) => tell({ kind: 'staged', staged }),
                  appUrlsFeed ? appUrl : undefined,
                  appUrlsFeed
                      ? async () => (await readOffered()).releases
                      : undefined,
                  target === undefined
                      ? undefined
                      : {
                            target,
                            unpack: unpackedDirectory,
                            refused: undefined,
                            directory: true,
                        },
              )
    // 38.143 — a feed that refused is reported, wherever the check was asked from.
    const reported = async (checking: Promise<Checked> | undefined) => {
        const checked = await checking
        if (checked?.outcome === 'refused') {
            tell({ kind: 'refused', reason: checked.reason })
            reportUnexpected(
                new Error(`abide: ${checked.reason}. RULEBOOK 38.143.`),
            )
        }
        // 38.352 — a feed that could not be reached says nothing of the update refused before it.
        else if (checked !== undefined && checked.outcome !== 'unreachable')
            tell({ kind: 'refused', reason: undefined })
        return checked
    }
    // 38.301 — a built app carries no Develop menu, so nothing asks these.
    const undeveloped = async (): Promise<undefined> => undefined
    const calls: WindowCalls = {
        ...SHARED_WINDOW_CALLS,
        forget: async () => {
            await session.forget()
            return tellShown()
        },
        // 38.294 — logged in to `ABIDE_URL` in the browser, as `login` does.
        login: () => loggedIn(appUrl),
        installCommandLine: () =>
            commandLine(
                'installCommandLine',
                executableName(origin.package.name),
                bundled,
            ),
        registerMcp: () =>
            commandLine(
                'registerMcp',
                executableName(origin.package.name),
                bundled,
            ),
        check: () => reported(updater?.check()),
        clearData: undeveloped,
        pullInstalled: undeveloped,
        pullProduction: undeveloped,
        showData: undeveloped,
    }
    listen(calls, (message) => {
        if (message.kind === 'background')
            session.rememberBackground(message.color).catch(reportUnexpected)
        else if (message.kind === 'report') reportUnexpected(message.error)
        // 38.355.
        else if (message.kind === 'opened') {
            const address = session.opened(message.url)
            if (address !== undefined) tell({ kind: 'navigate', address })
        }
        // 38.142 — the machine woke, or the app came to the front.
        else if (message.kind === 'nudge')
            void reported(updater?.checkWhenDue(true))
        else if (message.kind === 'quit')
            // 38.76 — the app is stopped first, and the process ends after.
            session
                .disconnect()
                .then(async () => {
                    if (updater === undefined || !(await updater.install()))
                        return
                    // 38.145.
                    if (message.reopen) reopened(updater.app, process.execPath)
                })
                .catch(reportUnexpected)
                .finally(() => process.exit(0))
    })
    tell({
        kind: 'open',
        options,
        base,
        background: session.remembered.background,
        updates: updater !== undefined,
        // 38.301 — a built app carries no Develop menu.
        develop: undefined,
    })
    await session.resume(options, offered())
    tellShown()
    tell({ kind: 'navigate', address: `${base}open` })
    // 38.294, 38.330 — asked once the app is up: an account that takes its time does not hold the
    // window.
    void readOffered()
    if (updater === undefined) return
    // 38.142 — as it launches, and whenever the wall clock says one is due: hourly, or sooner
    // after a feed that could not be read, which is why the clock is read as often as a retry can
    // come. Only a refusal is reported (38.143).
    void reported(updater.check())
    setInterval(
        () => void reported(updater.checkWhenDue(false)),
        RETRY_INTERVAL,
    )
}

/**
 * 38.294 — what logging in to `app` did, as a sentence for the window — or why not. 26.36 —
 * `principal.at`'s login, so what it holds is read again.
 */
async function loggedIn(app: string | undefined): Promise<string> {
    if (app === undefined) return 'This app names no ABIDE_URL to log in to.'
    try {
        await principal.at().login()
        return `Logged in to ${new URL(app).host}.`
    } catch (thrown) {
        return messageOf(thrown)
    }
}

/**
 * 38.282, 38.283 — what picking `role` did, as a sentence for the window: the native executable linked
 * as `name` into `~/.local/bin`, or added to Claude Code as `name`'s MCP server — or why not.
 */
async function commandLine(
    role: 'installCommandLine' | 'registerMcp',
    name: string,
    app: string | undefined,
): Promise<string> {
    // 38.142's reason: an executable outside a `.app` is one being tried, and moves.
    if (app === undefined)
        return 'This app is not installed: the command line is the installed app’s.'
    const path = Bun.env.PATH ?? ''
    try {
        if (role === 'installCommandLine')
            return process.platform === 'win32'
                ? await addedToPath(dirname(process.execPath), name)
                : await installCommandLine(
                      process.execPath,
                      name,
                      `${Bun.env.HOME ?? ''}/.local/bin`,
                      path,
                  )
        const claude = Bun.which('claude', { PATH: path })
        if (claude === null)
            return 'Claude Code is not installed: install it, then add this app again.'
        return await registerMcp(claude, name, process.execPath)
    } catch (thrown) {
        return messageOf(thrown)
    }
}
