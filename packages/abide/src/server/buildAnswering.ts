// 38.278 — WHICH BUILD A RUNNING APP IS, as its health account names it (25.6): what a command, or the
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

/**
 * The refusal of the app at `url`, which says it is build `theirs`, to a reader of build `ours`, or
 * `undefined` where it may be read: the app is not split, so both builds answer alike, or it said
 * no build, which is not refused for what it did not say. `clause` names the rule the reader holds
 * it to — 38.278 for a command or a connect, 38.300 for a snapshot. One rule, decided here once.
 */
export function buildRefusal(
    url: string,
    theirs: Build | undefined,
    ours: Build,
    split: boolean,
    clause = '38.278',
): string | undefined {
    if (!split || theirs === undefined || theirs === ours) return undefined
    return `${url} serves the ${theirs} build, and this is the ${ours} build's. Their routes and data differ: reach the ${ours} build, or use the ${theirs} build's command line. RULEBOOK ${clause}.`
}
