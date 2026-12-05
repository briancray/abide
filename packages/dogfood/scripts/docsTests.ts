// THE CASES A PAGE'S TESTS SHOW, RUN AND KEPT: `bun run docs:tests`. A page's Tests table reads
// `packages/dogfood/.abide/tests.json` for each case's pass or fail, so what it shows is what the
// workspace's own files last reported rather than a claim written beside them.

import type { TestRow } from '@abide/harness/rows'

import type { CitedResults } from '../src/lib/CitedResults.ts'

const files: Record<string, TestRow> = {}
for (const [within, prefix] of [
    ['workspace', ''],
    ['crm', 'packages/dogfood/examples/crm/'],
] as const) {
    const child = Bun.spawn({
        cmd: [
            process.execPath,
            Bun.fileURLToPath(new URL('citedTestRows.ts', import.meta.url)),
            '--within',
            within,
            '--scope',
            'all',
        ],
        stdout: 'pipe',
        stderr: 'inherit',
    })
    for (const line of (await new Response(child.stdout).text()).split('\n')) {
        if (line === '') continue
        const row = JSON.parse(line) as TestRow
        // The last row a file reports is where its run ended.
        files[`${prefix}${row.id}`] = row
    }
    if ((await child.exited) !== 0)
        throw new Error(`the cited tests in the ${within} did not run`)
}
const kept: CitedResults = { ranAt: new Date().toISOString(), files }
await Bun.write(
    new URL('../.abide/tests.json', import.meta.url),
    JSON.stringify(kept),
)
let cases = 0
let failed = 0
for (const row of Object.values(files))
    for (const one of row.cases) {
        cases += 1
        if (one.failure !== null) failed += 1
    }
console.log(
    `${Object.keys(files).length} files, ${cases} cases, ${failed} failed`,
)
