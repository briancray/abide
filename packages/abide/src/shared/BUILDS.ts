// THE PLATFORMS: what an app is made into, each named by the root directory holding what it alone
// carries (23.34). Everything outside every one is in all of them.
//
// A BUILD is a platform whose work runs a server of the app's own — the web one's, the Mac app's on
// loopback, and the Linux one's, which opens no window. visionOS and iOS run none (Bun does not run
// there): each is a shell app on a server, so its directory holds packaging alone (23.41). `windows`
// is reserved for an app of that platform, and carries nothing yet.

/** Every build: a platform whose work serves the app. */
export const BUILDS = ['web', 'macos', 'linux'] as const

/** One build of an app. */
export type Build = (typeof BUILDS)[number]

/** Every platform directory below the root, the builds first. 23.34. */
export const PLATFORMS = [
    'web',
    'macos',
    'linux',
    'visionos',
    'ios',
    'windows',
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
    linux: {
        name: 'the Linux build',
        holds: 'everything',
        window: false,
        headless: false,
        servedBy: 'linux',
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
}

/** Whether `platform` is made as a window, given whether `--headless` was. 38.258. */
export function windowed(platform: Platform, headless: boolean): boolean {
    const facts = PLATFORM_FACTS[platform]
    return facts.window && !(facts.headless && headless)
}

/**
 * Whether `build` is the one `ABIDE_URL` names: the web build is the hosted one, while every other
 * runs on a machine of its owner's, where `ABIDE_URL` names the public app it calls (36.25, 16.137).
 */
export function atAppUrl(build: Build): boolean {
    return build === 'web'
}

/**
 * The build `--web`, `--macos` or `--linux` names, the first of `BUILDS` given where several are, else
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
