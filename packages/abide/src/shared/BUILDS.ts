// THE PLATFORMS: what an app is made into, each named by the root directory holding what it alone
// carries (23.34). Everything outside every one is in all of them.
//
// A BUILD is a platform whose work runs a server of the app's own — the web one's, and the Mac app's
// on loopback. visionOS runs none (Bun does not run there): its app connects to a server, so its
// directory holds packaging alone (23.41). `windows` and `linux` are reserved for apps of those
// platforms, and carry nothing yet.

/** Every build: a platform whose work serves the app. */
export const BUILDS = ['macos', 'web'] as const

/** One build of an app. */
export type Build = (typeof BUILDS)[number]

/** Every platform directory below the root, the builds first. 23.34. */
export const PLATFORMS = [
    'macos',
    'web',
    'visionos',
    'windows',
    'linux',
] as const

/** One platform an app is made for. */
export type Platform = (typeof PLATFORMS)[number]
