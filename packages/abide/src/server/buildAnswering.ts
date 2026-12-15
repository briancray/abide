// 38.281 — WHICH BUILD A RUNNING APP IS, as its health account names it (25.6): what a command, or the
// Mac launcher's connect, reads before it talks to an app whose two builds answer differently.

import { type Build, isBuild } from '#shared/BUILDS.ts'

import { healthOf } from './heldSeals.ts'

/**
 * The build the app at `url` says it is, or `undefined` where it says none: an app its middleware
 * keeps the account from, or one older than 25.6, is not refused for what it did not say.
 */
export async function buildAnswering(url: string): Promise<Build | undefined> {
    const build = (await healthOf(url))?.build
    return isBuild(build) ? build : undefined
}

/** The refusal of a server of build `theirs` to a reader of build `ours`. 38.281. */
export function otherBuild(url: string, theirs: Build, ours: Build): string {
    return `${url} serves the ${theirs} build, and this is the ${ours} build's. Their routes differ: reach the ${ours} build, or use the ${theirs} build's command line. RULEBOOK 38.281.`
}
