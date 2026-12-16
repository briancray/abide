// THE PLATFORMS: what an app is made into, each named by the root directory holding what it alone
// carries (23.34). Everything outside every one is in all of them.
//
// A BUILD is a platform whose work runs a server of the app's own — the web one's, and the Mac app's
// on loopback. visionOS and iOS run none (Bun does not run there): each is a shell app on a server,
// so its directory holds packaging alone (23.41). `windows` and `linux` are reserved for apps of those
// platforms, and carry nothing yet.

/** Every build: a platform whose work serves the app. */
export const BUILDS = ['web', 'macos'] as const

/** One build of an app. */
export type Build = (typeof BUILDS)[number]

/** Every platform directory below the root, the builds first. 23.34. */
export const PLATFORMS = [
    'web',
    'macos',
    'visionos',
    'ios',
    'windows',
    'linux',
] as const

/** One platform an app is made for. */
export type Platform = (typeof PLATFORMS)[number]

/**
 * What each platform is, read wherever a platform is decided on rather than spelled per site: its
 * name as a person reads it; what its directory may hold (everything, as a build's does; its
 * packaging under `lib` alone; or nothing yet — 23.41); whether its app is a window, which is made
 * on macOS alone (38.77, 38.270, 38.258), and whether `--headless` makes it without one (38.258);
 * and the build that serves it — its own, or for a window on another's server, that one's (38.316).
 */
export const PLATFORM_FACTS: Readonly<
    Record<
        Platform,
        {
            name: string
            holds: 'everything' | 'lib' | 'nothing'
            window: boolean
            headless: boolean
            servedBy: Build | undefined
        }
    >
> = {
    web: {
        name: 'the web build',
        holds: 'everything',
        window: false,
        headless: false,
        servedBy: 'web',
    },
    macos: {
        name: 'the Mac app',
        holds: 'everything',
        window: true,
        headless: true,
        servedBy: 'macos',
    },
    visionos: {
        name: 'the visionOS app',
        holds: 'lib',
        window: true,
        headless: false,
        servedBy: 'web',
    },
    ios: {
        name: 'the iOS app',
        holds: 'lib',
        window: true,
        headless: false,
        servedBy: 'web',
    },
    windows: {
        name: 'the Windows app',
        holds: 'nothing',
        window: false,
        headless: false,
        servedBy: undefined,
    },
    linux: {
        name: 'the Linux app',
        holds: 'nothing',
        window: false,
        headless: false,
        servedBy: undefined,
    },
}

/** Whether `platform` is made as a window, given whether `--headless` was. 38.258. */
export function windowed(platform: Platform, headless: boolean): boolean {
    const facts = PLATFORM_FACTS[platform]
    return facts.window && !(facts.headless && headless)
}

/**
 * Whether `build` is the one `APP_URL` names: a build that draws no window is the hosted one, while
 * a window's build listens on its own machine, where `APP_URL` names the public app it calls
 * (36.25, 16.137, 16.139).
 */
export function atAppUrl(build: Build): boolean {
    return !PLATFORM_FACTS[build].window
}

/**
 * The build `--web` or `--macos` names, the first of `BUILDS` given where both are, else
 * `fallback`. 38.267.
 */
export function buildFlagged(
    values: Readonly<Record<string, unknown>>,
    fallback: Build,
): Build {
    return BUILDS.find((build) => values[build] === true) ?? fallback
}

/** Whether `value` names a build. */
export function isBuild(value: unknown): value is Build {
    return (BUILDS as readonly unknown[]).includes(value)
}

/** Whether `value` names a platform directory. */
export function isPlatform(value: unknown): value is Platform {
    return (PLATFORMS as readonly unknown[]).includes(value)
}
