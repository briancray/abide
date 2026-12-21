import { afterAll, expect, test } from 'bun:test'

import { spawned } from '@abide/harness/gate'

import { checkApp } from '#compiler/checkApp.ts'

import { appFixture } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

afterAll(removeTemporaryModules)

const TSC = `${import.meta.dir}/../../../node_modules/.bin/tsc`

const TSCONFIG = JSON.stringify({
    compilerOptions: {
        strict: true,
        target: 'esnext',
        module: 'preserve',
        moduleResolution: 'bundler',
        moduleDetection: 'force',
        allowImportingTsExtensions: true,
        noEmit: true,
        skipLibCheck: true,
        types: ['bun'],
    },
    include: ['src'],
    contentMappers: [{ package: '@abide/abide' }],
})

/** Every error stock `tsc` reports for `app`, as `file:line`. */
async function reported(app: string): Promise<string[]> {
    const run = await spawned(
        [TSC, '-p', `${app}/tsconfig.json`, '--runExternalCode'],
        { cwd: app },
    )
    const found: string[] = []
    for (const match of run.stdout.matchAll(
        /^src\/([^(]+)\((\d+),\d+\): error TS\d+/gm,
    ))
        found.push(`${match[1]}:${match[2]}`)
    if (found.length === 0) expect(run.stdout).toBe('')
    return found
}

// THE REVERT: lower every reference as written, with no `__value` — `count = 2` assigns a number to
// a `Reactive`, and every line of `Correct.abide` that reads or writes one by name is reported.
test('stock tsc types a .abide through abide’s content mapper, each name as 31.1 to 31.15 read it — 38.346', async () => {
    const app = appFixture({
        'tsconfig.json': TSCONFIG,
        'src/notes.md': '# notes',
        'src/app.css': 'p { margin: 0 }',
        'src/later.ts': `export const later = (): Promise<number> => Promise.resolve(3)\n`,
        'src/Shared.abide': `<script module>
import { reactive } from '@abide/abide'
export const shared = reactive(0)
</script>
<p>{shared}</p>`,
        'src/Correct.abide': `<script>
import { calendar, reactive } from '@abide/abide'
import notes from './notes.md'
import own from './Correct.abide' with { type: 'text' }
import './app.css'
import { later } from './later.ts'
import { shared } from './Shared.abide'

let count = reactive(1)
let picked = reactive<string | undefined>(undefined)
let maybe = reactive<{ kind: 'a'; a: number } | { kind: 'b'; b: string }>({ kind: 'a', a: 1 })
const dates = calendar({ selected: picked })
const doubled: number = count * 2
count = 2
count += shared
const busy: boolean = count.busy()
const length: number = notes.length + own.length
const kind = maybe.kind === 'a' ? maybe.a : maybe.b.length
const day: string | undefined = dates.selected
if (picked) {
    const sure: string = picked
}
</script>

<p>{count.toFixed(1)} {doubled} {busy} {length} {kind} {day}</p>
<button onclick={() => (count = count + 1)}>Add</button>
<button onclick={() => (count = later())}>Later</button>`,
        'src/Planted.abide': `<script>
import { calendar, reactive } from '@abide/abide'

let count = reactive(1)
let picked = reactive<string | undefined>(undefined)
const plain = 4
count = 'text'
const doubled: string = count * 2
const length: number = picked.length
const dates = calendar({ selected: plain })
plain.busy()
</script>

<p>{count.nothing}</p>
<button onclick={() => (count = undefined)}>x</button>`,
    })
    expect(await reported(app)).toEqual([
        'Planted.abide:7',
        'Planted.abide:8',
        'Planted.abide:9',
        'Planted.abide:10',
        'Planted.abide:11',
        'Planted.abide:14',
        'Planted.abide:15',
    ])
})

test('a page’s route.params are its own route’s — 38.346, 23.9', async () => {
    const app = appFixture({
        'tsconfig.json': TSCONFIG,
        'src/files/[...path].abide': `<script>
import { route } from '@abide/abide'
const joined: string = route.params.path.join('/')
const wrong: number = route.params.path
</script>
<p>{joined}</p>`,
    })
    expect(await reported(app)).toEqual(['files/[...path].abide:4'])
})

// THE REVERT: drop `contentMappers: []` from `ShadowHost`'s session config, and abide's own checker
// takes `.abide` as the source the app's mapper maps — every import of one is "not a module".
test('abide check runs no content mapper the app’s tsconfig names — 38.347', async () => {
    const app = appFixture({
        'tsconfig.json': TSCONFIG,
        'src/Counter.abide': `<script>
import { reactive } from '@abide/abide'
let count = reactive(1)
</script>
<button onclick={() => (count += 1)}>{count}</button>`,
        'src/index.abide': `<script>
import Counter from './Counter.abide'
</script>
<Counter />`,
        'src/lib/made.ts': `import Counter from '../Counter.abide'
export const made = Counter()
`,
    })
    expect(await checkApp(`${app}/src`)).toEqual([])
})
