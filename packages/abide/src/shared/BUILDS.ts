// THE PLATFORMS: what an app is made into, each named by the root directory holding what it alone
// carries (23.34). Everything outside every one is in all of them.
//
// A BUILD is a platform whose work runs a server of the app's own — the web one's, and the Mac app's
// on loopback. visionOS runs none (Bun does not run there): its app connects to a server, so its
// directory holds packaging alone (23.41). `windows` and `linux` are reserved for apps of those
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
    'windows',
    'linux',
] as const

/** One platform an app is made for. */
export type Platform = (typeof PLATFORMS)[number]

/**
 * What each platform is, read wherever a platform is decided on rather than spelled per site:
 * what its directory may hold (everything, as a build's does; its packaging under `lib` alone; or
 * nothing yet — 23.41), whether its app is a window, which is made on macOS alone (38.77, 38.272,
 * 38.258), and whether `--headless` makes it without one (38.258).
 */
export const PLATFORM_FACTS: Readonly<
    Record<
        Platform,
        {
            holds: 'everything' | 'lib' | 'nothing'
            window: boolean
            headless: boolean
        }
    >
> = {
    web: { holds: 'everything', window: false, headless: false },
    macos: { holds: 'everything', window: true, headless: true },
    visionos: { holds: 'lib', window: true, headless: false },
    windows: { holds: 'nothing', window: false, headless: false },
    linux: { holds: 'nothing', window: false, headless: false },
}

/** Whether `value` names a build. */
export function isBuild(value: unknown): value is Build {
    return (BUILDS as readonly unknown[]).includes(value)
}

/** Whether `value` names a platform directory. */
export function isPlatform(value: unknown): value is Platform {
    return (PLATFORMS as readonly unknown[]).includes(value)
}
