import { expect, test } from 'bun:test'

import { spawned } from '@abide/harness/gate'

import {
    EXTENSION_MANIFEST,
    GRAMMAR_DIRECTORY,
    lastGrammarCommit,
    pinnedCommit,
} from '../../../scripts/pinGrammar.ts'

const ROOT = `${import.meta.dir}/../../..`
// a shallow clone has no history to read the last grammar commit from, so it skips — except on CI,
// whose checkout is deep for this test, where a shallow one is the checkout having lost that.
const shallow =
    (
        await spawned(['git', 'rev-parse', '--is-shallow-repository'], {
            cwd: ROOT,
        })
    ).stdout.trim() !== 'false'

test.skipIf(shallow && !process.env.CI)(
    'the checkout has the history to find the last grammar commit',
    () => {
        expect(shallow).toBe(false)
    },
)

test.skipIf(shallow)(
    `the zed extension pins the grammar at the last commit that touched ${GRAMMAR_DIRECTORY}`,
    async () => {
        const pinned = pinnedCommit(
            await Bun.file(`${ROOT}/${EXTENSION_MANIFEST}`).text(),
        )
        // a grammar commit lands without moving the pin until `bun run grammar:pin` and a commit of it
        expect(pinned).toBe(await lastGrammarCommit(ROOT))
    },
)
