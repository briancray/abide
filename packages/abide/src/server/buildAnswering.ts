// 38.281 — WHICH BUILD A RUNNING APP IS, as its health account names it (25.6): what a command, or the
// native launcher's connect, reads before it talks to an app whose two builds answer differently.

import { HEALTH_ADDRESS } from '#shared/ADDRESSES.ts'
import { type Build, BUILDS } from '#shared/BUILDS.ts'

const HEALTH_TIMEOUT_MILLISECONDS = 5000

/**
 * The build the app at `url` says it is, or `undefined` where it says none: an app its middleware
 * keeps the account from, or one older than 25.6, is not refused for what it did not say.
 */
export async function buildAnswering(
    url: string,
    headers: Record<string, string> = {},
): Promise<Build | undefined> {
    try {
        const answer = await fetch(`${url}${HEALTH_ADDRESS}`, {
            headers,
            signal: AbortSignal.timeout(HEALTH_TIMEOUT_MILLISECONDS),
        })
        if (!answer.ok) return undefined
        const { build } = (await answer.json()) as { build?: unknown }
        return (BUILDS as readonly unknown[]).includes(build)
            ? (build as Build)
            : undefined
    } catch {
        return undefined
    }
}

/** The refusal of a server of build `theirs` to a reader of build `ours`. 38.281. */
export function otherBuild(url: string, theirs: Build, ours: Build): string {
    return `${url} serves the ${theirs} build, and this is the ${ours} build's. Their routes differ: reach the ${ours} build, or use the ${theirs} build's command line. RULEBOOK 38.281.`
}
