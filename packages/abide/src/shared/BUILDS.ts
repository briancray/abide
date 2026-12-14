// THE BUILDS: what an app is made into, each named by the root directory holding what it alone
// carries (23.34). Everything outside both is in every build.

/** Every build, by the name of its directory below the root. */
export const BUILDS = ['native', 'web'] as const

/** One build of an app. */
export type Build = (typeof BUILDS)[number]
