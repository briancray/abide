import { rpc } from '@abide/abide/server'

import type { CitedResults } from '#src/lib/CitedResults.ts'
import { docsDirectory } from '#src/lib/directories.server.ts'

export default rpc(
    async ({ path }: { path: string }) => {
        const kept = Bun.file(`${docsDirectory()}/.abide/tests.json`)
        if (!(await kept.exists())) return null
        const results = (await kept.json()) as CitedResults
        const bench = results.benches[path]
        if (bench !== undefined)
            return {
                kind: 'bench' as const,
                ranAt: results.ranAt,
                path,
                ...bench,
            }
        const test = results.files[`packages/dogfood/${path}`]
        if (test !== undefined)
            return {
                kind: 'test' as const,
                ranAt: results.ranAt,
                path,
                cases: test.cases,
            }
        return null
    },
    {
        description:
            'What a test or bench file of the docs app last reported, by its path below the app, e.g. src/reactive/watch/lib/Clock.test.ts: each case\'s pass or fail, or each arm\'s nanoseconds per op and the ratio claimed. null where it was never run. Use it for a ```show results="path"``` block.',
    },
)
