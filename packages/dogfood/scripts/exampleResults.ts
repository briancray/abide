// THE CRM'S TESTS AND BENCHES, RUN AND KEPT: `bun run examples:results`. The assistant's results
// tool reads `examples/crm/.abide/results.json`, so an answer shows what the app's own files
// reported rather than a figure it made up. Run serially: a bench shares the machine with nothing.

import type { TestRow } from '@abide/harness/rows'
import { runBenches } from '@abide/harness/runner'

import type { ExampleResults } from '../src/lib/ExampleResults.ts'

const CRM = new URL('../examples/crm/', import.meta.url)

async function testsOf(): Promise<Record<string, TestRow>> {
    const child = Bun.spawn({
        cmd: [
            process.execPath,
            // The script a reader of the downloaded app runs, so the rows are the ones they see.
            Bun.fileURLToPath(new URL('scripts/testRows.ts', CRM)),
            '--scope',
            'all',
        ],
        stdout: 'pipe',
        stderr: 'inherit',
    })
    const rows: Record<string, TestRow> = {}
    for (const line of (await new Response(child.stdout).text()).split('\n')) {
        if (line === '') continue
        const row = JSON.parse(line) as TestRow
        // The last row a file reports is where its run ended.
        rows[row.id] = row
    }
    if ((await child.exited) !== 0)
        throw new Error('the CRM’s tests did not run')
    return rows
}

async function benchesOf(): Promise<ExampleResults['benches']> {
    const benches: ExampleResults['benches'] = {}
    for (const { file, name, over, ...figures } of await runBenches(
        Bun.fileURLToPath(CRM),
    )) {
        if (over.length > 0)
            throw new Error(`${file} ${name}: ${over.join('; ')}`)
        // Results are kept one bench a file, so a second would overwrite the first unseen.
        if (benches[file] !== undefined)
            throw new Error(
                `${file} exports a second bench, ${name}, and results keep one`,
            )
        benches[file] = figures
    }
    return benches
}

const results: ExampleResults = {
    ranAt: new Date().toISOString(),
    tests: await testsOf(),
    benches: await benchesOf(),
}
await Bun.write(
    new URL('.abide/results.json', CRM),
    `${JSON.stringify(results, null, 4)}\n`,
)
console.log(
    `${Object.keys(results.tests).length} test files, ${Object.keys(results.benches).length} benches`,
)
