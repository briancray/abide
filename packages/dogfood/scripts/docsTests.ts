// THE CASES A PAGE'S TESTS SHOW, AND THE DOCS APP'S BENCHES, RUN AND KEPT: `bun run docs:tests`. A
// page's Tests table and the assistant's results tool read `packages/dogfood/.abide/tests.json`, so
// what they show is what the workspace's own files last reported rather than a claim written beside
// them. Run serially: a bench shares the machine with nothing.

import type { TestRow } from '@abide/harness/rows'
import { runBenches } from '@abide/harness/runner'

import { CITED_RESULTS } from '../src/lib/CITED_RESULTS.ts'
import type { CitedResults } from '../src/lib/CitedResults.ts'

const DOCS = new URL('../', import.meta.url)

const files: Record<string, TestRow> = {}
for (const [within, prefix] of [
    ['workspace', ''],
    ['docs', 'packages/dogfood/'],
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

const benches: CitedResults['benches'] = {}
for (const { file, name, over, ...figures } of await runBenches(
    Bun.fileURLToPath(DOCS),
)) {
    if (over.length > 0) throw new Error(`${file} ${name}: ${over.join('; ')}`)
    // Results are kept one bench a file, so a second would overwrite the first unseen.
    if (benches[file] !== undefined)
        throw new Error(
            `${file} exports a second bench, ${name}, and results keep one`,
        )
    benches[file] = figures
}

const kept: CitedResults = { ranAt: new Date().toISOString(), files, benches }
await Bun.write(CITED_RESULTS, JSON.stringify(kept))
let cases = 0
let failed = 0
for (const row of Object.values(files))
    for (const one of row.cases) {
        cases += 1
        if (one.failure !== null) failed += 1
    }
console.log(
    `${Object.keys(files).length} files, ${cases} cases, ${failed} failed, ${Object.keys(benches).length} benches`,
)
