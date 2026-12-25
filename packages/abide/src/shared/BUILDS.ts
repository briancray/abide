// THE PLATFORMS: what an app is made into, each named by the root directory holding what it alone
// carries (23.34). Everything outside every one is in all of them.
//
// A BUILD is a platform whose work runs a server of the app's own — the web one's, and the Mac,
// Linux and Windows ones', each on loopback in its native app's window or alone under `--headless`.
// visionOS and iOS run none (Bun does not run there): each is a shell app on a server, so its
// directory holds packaging alone (23.41).

/** Every build: a platform whose work serves the app. */
export const BUILDS = ['web', 'macos', 'linux', 'windows'] as const

/** One build of an app. */
export type Build = (typeof BUILDS)[number]

/** A build with a native app: one that runs on its owner's machine, in a window of its own. */
export type NativeBuild = Exclude<Build, 'web'>

/**
 * 38.365 — each native build's operating system as `process.platform` names it, and as Bun's
 * `--target` names it after `bun-`.
 */
export const NATIVE_SYSTEMS: Readonly<
    Record<NativeBuild, { process: NodeJS.Platform; target: string }>
> = {
    macos: { process: 'darwin', target: 'darwin' },
    linux: { process: 'linux', target: 'linux' },
    windows: { process: 'win32', target: 'windows' },
}

/** Whether `build` has a native app. */
export function isNativeBuild(build: Build): build is NativeBuild {
    return build !== 'web'
}

/** 38.365 — the platform this process's native app is: its operating system and architecture. */
export function nativePlatform(build: NativeBuild): string {
    return `${NATIVE_SYSTEMS[build].target}-${process.arch}`
}

/** Every platform directory below the root, the builds first. 23.34. */
export const PLATFORMS = [
    'web',
    'macos',
    'linux',
    'windows',
    'visionos',
    'ios',
] as const

/** One platform an app is made for. */
export type Platform = (typeof PLATFORMS)[number]

/**
 * What each platform is, read wherever a platform is decided on rather than spelled per site: its
 * name as a person reads it; what its directory may hold (everything, as a build's does; its
 * packaging under `lib` alone — 23.41); whether its app is a window, made on its own platform alone
 * (38.77, 38.270, 38.258), and whether `--headless` makes it without one (38.258);
 * and the build that serves it — its own, or for a window on another's server, that one's (38.316).
 */
export const PLATFORM_FACTS: Readonly<
    Record<
        Platform,
        {
            name: string
            holds: 'everything' | 'lib'
            window: boolean
            headless: boolean
            servedBy: Build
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
        name: 'the Linux app',
        holds: 'everything',
        window: true,
        headless: true,
        servedBy: 'linux',
    },
    windows: {
        name: 'the Windows app',
        holds: 'everything',
        window: true,
        headless: true,
        servedBy: 'windows',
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
 * The build `--web`, `--macos`, `--linux` or `--windows` names, the first of `BUILDS` given where several are, else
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
