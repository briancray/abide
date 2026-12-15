// SECTION 25 — THE ACCOUNT OF THE APP: the baseline, and every `onHealth` report merged over it with
// the app winning each collision (25.2). A report that throws or answers something that is not an
// object is left out and said so, rather than taking the account down with it. A report that
// REFUSES is the answer (25.5): checked ahead of the merge, since a refusal is a record too, and
// merged it is read as one only while no later report spells a `status` of its own.
//
// What `health` reports through on a server: `installServer` fills `HEALTH` with it.

import { build } from '#shared/build.ts'
import { type Failed, isFailed } from '#shared/Failed.ts'
import type { Health } from '#shared/health.ts'
import { isRecord } from '#shared/isRecord.ts'
import { namedLogger } from '#shared/log.ts'

import abidePackage from '../../package.json' with { type: 'json' }
import { appIdentity, config, loginUrl } from './config.ts'
import { HOOKS, inOrder } from './hooks.ts'
import { keepsRelease } from './releases.ts'

const HEALTH_LOG = namedLogger('abide:health')

const STARTED_AT = new Date(performance.timeOrigin).toISOString()

/** The account of the app: the baseline with every `onHealth` report merged over it, or the first refusal one answered. */
export async function reportHealth(): Promise<
    Health | Failed<string, unknown>
> {
    await config
    const account: Record<string, unknown> = {
        version: appIdentity().version,
        abide: abidePackage.version,
        startedAt: STARTED_AT,
        build: build(),
        login: loginUrl() !== undefined,
        releases: await keepsRelease(),
    }
    for (const report of inOrder(HOOKS.health)) {
        let answered: unknown
        try {
            answered = await report()
        } catch (thrown) {
            HEALTH_LOG.warning('an onHealth report threw', thrown)
            continue
        }
        if (isFailed(answered)) return answered
        if (!isRecord(answered)) {
            HEALTH_LOG.warning(
                'an onHealth report answered something that is not an object',
                answered,
            )
            continue
        }
        Object.assign(account, answered)
    }
    // Through `unknown`: the fields an app merges into `Health` (25.4) are its reports' to supply,
    // and a record the checker can see none of them in is not one it will narrow to the account.
    return account as unknown as Health
}
