// THE TEST FILES THE DOCS CITE, AS ROWS: every `*.test.ts` a page's `tests` names, run where its own
// gate runs it — the CRM's in the CRM, whose `bunfig.toml` compiles its `.abide`, and every other
// at the workspace's root, where `bunfig.toml`'s DOM preload is found. `--within crm` or
// `--within workspace` picks which; each row's id is the file's path from that directory.
// `bun run docs:tests` runs both and keeps what they print; a browser spec is left to `bun run e2e`.
import { testRows, type TestSuite } from '@abide/harness/runner'

const WORKSPACE = Bun.fileURLToPath(new URL('../../../', import.meta.url))
const CRM_PREFIX = 'packages/dogfood/examples/crm/'
const PAGES = Bun.fileURLToPath(new URL('../src/', import.meta.url))
const crm = process.argv[process.argv.indexOf('--within') + 1] === 'crm'

const cited = new Set<string>()
for await (const page of new Bun.Glob('**/index.abide').scan(PAGES))
    for (const match of (await Bun.file(`${PAGES}${page}`).text()).matchAll(
        /path: '([^']+\.test\.ts)'/g,
    )) {
        const path = match[1] as string
        if (path.startsWith(CRM_PREFIX) === crm)
            cited.add(crm ? path.slice(CRM_PREFIX.length) : path)
    }

const suites: TestSuite[] = []
for (const path of [...cited].sort()) {
    const at = path.lastIndexOf('/')
    suites.push({
        section: 'cited',
        root: path.slice(0, at),
        runner: 'bun',
        pattern: path.slice(at + 1),
    })
}

await testRows(suites, crm ? `${WORKSPACE}${CRM_PREFIX}` : WORKSPACE)
