import { afterAll, expect, spyOn, test } from 'bun:test'

import { spawned } from '@abide/harness/gate'

import { checkApp } from '#compiler/checkApp.ts'
import { framed, framedMessages } from '#compiler/framedMessages.ts'
import { MappedApp } from '#compiler/MappedApp.ts'
import * as readSourcesModule from '#compiler/readSources.ts'
import { serveContentMapper } from '#compiler/serveContentMapper.ts'
import { TypeSession } from '#compiler/TypeSession.ts'
import { COMPILER_OPTIONS } from '#compiler/writeDefaultProject.ts'

import { appFixture } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

afterAll(removeTemporaryModules)

const REPOSITORY = Bun.fileURLToPath(
    new URL('../../..', import.meta.url),
).replace(/\/$/, '')
const TSC = `${REPOSITORY}/node_modules/.bin/tsc`

const TSCONFIG = JSON.stringify({
    compilerOptions: {
        ...COMPILER_OPTIONS,
        types: ['bun'],
    },
    include: ['src'],
    contentMappers: [{ package: '@abide/abide' }],
})

/** Every error stock `tsc` reports for `app`, run with `flags` too, as `file:line`. */
async function reported(app: string, flags: string[] = []): Promise<string[]> {
    const run = await spawned(
        [TSC, '-p', `${app}/tsconfig.json`, '--runExternalCode', ...flags],
        { cwd: app },
    )
    const found: string[] = []
    for (const match of run.stdout.matchAll(
        /^(?:src\/|(?=kit\/))([^(]+)\((\d+),\d+\): error TS\d+/gm,
    ))
        found.push(`${match[1]}:${match[2]}`)
    if (found.length === 0) expect(run.stdout).toBe('')
    return found
}

// THE REVERT: answer `MappedApp`'s `answered` with `UNCHECKED` — `count = 2` assigns a number to a
// `Reactive`, and every line of `Correct.abide` that reads or writes one by name is reported.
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

/** Every type error `abide check` reports for `app`, as `file:line`. */
async function checked(app: string): Promise<string[]> {
    const found: string[] = []
    for (const finding of await checkApp(`${app}/src`))
        if (finding.category === 'error')
            found.push(
                `${finding.path.slice(finding.path.lastIndexOf('/src/') + 5)}:${finding.line}`,
            )
    return found.sort()
}

// What no reading of a file's own text can type: a member a type alone says is a `Reactive`, a bound
// path through one, a generic component's parameter, and a narrowing across reads. THE REVERT: as the
// test above — both files are reported on lines `abide check` passes.
test('stock tsc reports in a .abide what abide check does, and nothing else — 38.346', async () => {
    const app = appFixture({
        'tsconfig.json': TSCONFIG,
        'src/lib/controls.ts': `import { type Reactive, reactive } from '@abide/abide'
export type Control = { name: string; value: Reactive<number> }
export type Trail = { pair: Reactive<{ paired: boolean } | undefined> }
export const controls: Control[] = [{ name: 'mass', value: reactive(1) }]
export const trail: Trail = { pair: reactive<{ paired: boolean } | undefined>(undefined) }
`,
        'src/Picker.abide': `<script generics="Item">
import { props } from '@abide/abide'
const { items, chosen, label } = props<{ items: Item[]; chosen: Item; label: (item: Item) => string }>()
</script>
{#for item of items}<p class="row {item === chosen ? 'on' : ''}">{label(item)}</p>{/for}`,
        'src/Correct.abide': `<script>
import { reactive } from '@abide/abide'
import { controls, trail } from './lib/controls.ts'
import Picker from './Picker.abide'
let drafts = reactive([{ title: '' }])
let entry = reactive<{ note: string } | undefined>(undefined)
const size = (note: string): number => note.length
</script>
{#for control of controls}
<p title="{control.name} is {control.value.toFixed(1)}">{control.value * 2}</p>
{/for}
{#for draft, at of drafts}<input bind:value={drafts[at].title} />{/for}
<p>{trail.pair?.paired ? 'yes' : 'no'}</p>
{#if entry}<p>{size(entry.note)}</p>{/if}
<Picker items={[1, 2]} chosen={2} label={(item: number) => item.toFixed(1)} />`,
        'src/Wrong.abide': `<script>
import { controls } from './lib/controls.ts'
import Picker from './Picker.abide'
const wide = 3
</script>
{#for control of controls}
<p>{control.value.length}</p>
<p title="{control.name} is {control.missing}">{wide}</p>
{/for}
<Picker items={[1, 2]} chosen={2} label={(item: number) => item.trim()} />
<Picker items={[1, 2]} chosen={2} />`,
    })
    const found = await reported(app)
    expect(found).toEqual([
        'Wrong.abide:7',
        'Wrong.abide:8',
        'Wrong.abide:10',
        'Wrong.abide:11',
    ])
    expect(await checked(app)).toEqual([...found].sort())
})

// THE REVERT: drop `identified`'s call of `moved`. The second transform is answered from before the
// write, where `total` was a number, and reads nothing off it. THE REVERT: hash the native manifests
// alone in `identityOf`; the identity stands still, so TypeScript never asks the second time.
test('a .abide is mapped afresh, under another identity, where a file it reads has moved — 38.351', async () => {
    const app = appFixture({
        'tsconfig.json': TSCONFIG,
        'src/total.ts': 'export const total = 2\n',
        'src/Reads.abide': `<script>
import { total } from './total.ts'
</script>
<p>{total * 2}</p>`,
    })
    const fileName = `${app}/src/Reads.abide`
    const content = await Bun.file(fileName).text()
    const openProject = {
        method: 'openProject',
        params: { configFileName: `${app}/tsconfig.json`, projectHandle: 'p' },
    }
    const transform = {
        method: 'transform',
        params: { fileName, content, projectHandle: 'p' },
    }
    async function* asked(): AsyncGenerator<Uint8Array> {
        yield* framed({ id: 1, ...openProject })
        yield* framed({ id: 2, ...transform })
        await Bun.write(
            `${app}/src/total.ts`,
            `import { reactive } from '@abide/abide'\nexport const total = reactive(2)\n`,
        )
        yield* framed({ id: 3, ...openProject })
        yield* framed({ id: 4, ...transform })
    }
    const written: Uint8Array[] = []
    await serveContentMapper(asked(), (bytes) => written.push(bytes))
    const answers: { result: { configIdentity: string; text: string } }[] = []
    async function* answered(): AsyncGenerator<Uint8Array> {
        yield* written
    }
    for await (const message of framedMessages(answered()))
        answers.push(message as (typeof answers)[number])
    const [opened, first, reopened, second] = answers.map((one) => one.result)
    expect(first?.text).toContain('(total * 2)')
    expect(second?.text).toContain('(__values.total * 2)')
    expect(reopened?.configIdentity).not.toBe(opened?.configIdentity)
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

// THE REVERT: type each page by `placement` of its path below its own package's `src`; the mounted one is
// a page at `/users/[id]` of no `team`, and line 4 is reported where nothing is due.
test('a mounted page’s route.params are the ones its mount gives it — 38.346, 23.19', async () => {
    const app = appFixture({
        'tsconfig.json': TSCONFIG.replace('["src"]', '["src", "kit"]'),
        'src/teams/[team]/layout.abide': `<script module>
import '../../../kit' with { type: 'routes' }
</script>
<slot/>`,
        'kit/users/[id].abide': `<script>
import { route } from '@abide/abide'
const id: string = route.params.id
const team: string = route.params.team
const wrong: number = route.params.team
</script>
<p>{id} {team}</p>`,
    })
    expect(await reported(app)).toEqual(['kit/users/[id].abide:5'])
})

// THE REVERT: map every prop's name as a copy; the first and the last are reported on 4 and 9, their names'
// lines, where `abide check` says 5 and 10.
test('a prop whose value is on a later line is reported on its value’s — 38.346', async () => {
    const app = appFixture({
        'tsconfig.json': TSCONFIG,
        'src/Child.abide': `<script>
import { props } from '@abide/abide'
const { size } = props<{ size: number }>()
</script>
<p>{size}</p>`,
        'src/index.abide': `<script>
import Child from './Child.abide'
</script>
<Child size={
    'wrong'
} />
<Child size={'wrong'} />
<Child size="wrong" />
<Child size={1} extra={
    3} />`,
    })
    const found = await reported(app)
    expect(found).toEqual([
        'index.abide:5',
        'index.abide:7',
        'index.abide:8',
        'index.abide:10',
    ])
    expect(found.toSorted()).toEqual(await checked(app))
})

/** An app of one page, and that page as `mapped` is asked for it. */
async function onePage(): Promise<{
    app: MappedApp
    page: string
    content: string
}> {
    const content = '<script>\nconst one = 1\n</script>\n<p>{one}</p>'
    const root = appFixture({
        'tsconfig.json': TSCONFIG,
        'src/index.abide': content,
    })
    // Past the instant the files were written, or the watcher hears them as moves and asks everything again.
    await Bun.sleep(20)
    return {
        app: new MappedApp(`${root}/src`),
        page: `${root}/src/index.abide`,
        content,
    }
}

// A PAGE THAT DOES NOT PARSE COSTS NO CHECKER: opening one is most of a save. THE REVERT: throw the
// parser's refusal inside `run` rather than after it; 2 checkers are opened where 1 is due.
test('a .abide the parser refuses leaves the checker open — 38.346', async () => {
    const { app, page, content } = await onePage()
    const opened = spyOn(TypeSession, 'open')
    try {
        await app.mapped(page, content)
        expect(await app.mapped(page, '{#if').catch(String)).toContain('abide:')
        expect((await app.mapped(page, content)).text).toContain('one')
        expect(opened).toHaveBeenCalledTimes(1)
    } finally {
        opened.mockRestore()
        await app.close()
    }
})

// THE REVERT: keep `answers` where `run` throws; the second ask is refused with the first's failure.
test('a read of the app that failed is made again on the next ask — 38.346', async () => {
    const { app, page, content } = await onePage()
    const read = spyOn(readSourcesModule, 'readSources')
    read.mockImplementationOnce(() => Promise.reject(new Error('gone')))
    try {
        expect(await app.mapped(page, content).catch(String)).toBe(
            'Error: gone',
        )
        expect((await app.mapped(page, content)).text).toContain('one')
    } finally {
        read.mockRestore()
        await app.close()
    }
})

/** What a native build writes beside the build, `file` exporting what `declaration` declares. */
const bridge = (file: string, declaration: string): string =>
    JSON.stringify({
        files: {
            [file]: { module: '', declaration: `${declaration}\nexport {}\n` },
        },
    })

// The manifests are written by hand, so this runs without either toolchain. THE REVERT: drop
// `.swift` and `.rs` from the manifest's `extensions`; both imports are modules not found, reported
// at lines 1 and 2. THE REVERT: answer `{ configIdentity: '' }` from `openProject`; the incremental
// run after the second build keeps the first's types, and reports line 4 alone.
test('stock tsc types a .swift and a .rs import by what the last native build wrote — 38.350, 38.351', async () => {
    const swift = 'Sources/Greeter/Map.swift'
    const app = appFixture({
        'tsconfig.json': TSCONFIG,
        'src/macos/lib/Package.swift': '// swift-tools-version:5.9\n',
        [`src/macos/lib/${swift}`]: 'public func block() -> Int { 1 }\n',
        // Swift no build bridges, which the config includes all the same.
        'src/ios/lib/Sources/App/App.swift': 'import SwiftUI\n',
        'src/lib/Cargo.toml': '[package]\nname = "shapes"\n',
        'src/lib/src/shapes.rs': 'pub fn area() -> u64 { 0 }\n',
        '.abide/swift/bridge.json': bridge(
            swift,
            'export declare function block(): Promise<number>',
        ),
        '.abide/rust/bridge.json': bridge(
            'src/shapes.rs',
            'export declare function area(): Promise<number>',
        ),
        'src/macos/used.server.ts': `import { block } from './lib/${swift}'
import { area } from '../lib/src/shapes.rs'
export const right: Promise<number>[] = [block(), area()]
export const wrong: Promise<string> = area()
`,
    })
    const incremental = ['--incremental', '--tsBuildInfoFile', `${app}/info`]
    expect(await reported(app, incremental)).toEqual(['macos/used.server.ts:4'])
    await Bun.write(
        `${app}/.abide/swift/bridge.json`,
        bridge(swift, 'export declare function block(): Promise<string>'),
    )
    expect(await reported(app, incremental)).toEqual([
        'macos/used.server.ts:3',
        'macos/used.server.ts:4',
    ])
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

/**
 * What TypeScript's language server answers for `file` in `app` — every error, as `line:message`,
 * and the hover at `position` — started with `runExternalCode`, as an editor runs it to have the
 * mapper the app's tsconfig names (38.348) run.
 */
async function served(
    app: string,
    file: string,
    position: { line: number; character: number },
): Promise<{ errors: string[]; hover: string }> {
    const server = Bun.spawn([TSC, '--lsp', '--stdio'], {
        cwd: app,
        stdin: 'pipe',
        stdout: 'pipe',
        stderr: 'ignore',
    })
    const answers = new Map<number, (result: unknown) => void>()
    const send = (message: object): void => {
        for (const part of framed(message)) server.stdin.write(part)
        server.stdin.flush()
    }
    let next = 0
    const ask = (method: string, params: object): Promise<unknown> =>
        new Promise((resolve) => {
            const id = ++next
            answers.set(id, resolve)
            send({ id, method, params })
        })
    void (async () => {
        for await (const message of framedMessages(server.stdout)) {
            const { id, method, result, params } = message as {
                id?: number
                method?: string
                result?: unknown
                params?: { items?: unknown[] }
            }
            // A request of the server's own — `workspace/configuration` is answered with no settings.
            if (id !== undefined && method !== undefined)
                send({
                    id,
                    result:
                        method === 'workspace/configuration'
                            ? (params?.items ?? []).map(() => null)
                            : null,
                })
            else if (id !== undefined) answers.get(id)?.(result)
        }
    })()
    try {
        const uri = `file://${app}/${file}`
        await ask('initialize', {
            processId: process.pid,
            // The repository, as an editor opens it: TypeScript loads no mapper from a package
            // outside the folder it was opened on (TS18124), and the fixture's `@abide/abide` is
            // the one the repository's root installs.
            rootUri: `file://${REPOSITORY}`,
            capabilities: {
                textDocument: {
                    diagnostic: {},
                    hover: { contentFormat: ['plaintext'] },
                },
                workspace: { configuration: true },
            },
            initializationOptions: { runExternalCode: true },
        })
        send({ method: 'initialized', params: {} })
        send({
            method: 'textDocument/didOpen',
            params: {
                textDocument: {
                    uri,
                    languageId: 'typescript',
                    version: 1,
                    text: await Bun.file(`${app}/${file}`).text(),
                },
            },
        })
        const report = (await ask('textDocument/diagnostic', {
            textDocument: { uri },
        })) as {
            items: { range: { start: { line: number } }; message: string }[]
        }
        const errors: string[] = []
        for (const item of report.items)
            errors.push(`${item.range.start.line + 1}:${item.message}`)
        const hovered = (await ask('textDocument/hover', {
            textDocument: { uri },
            position,
        })) as {
            contents: { value: string }
        }
        return { errors, hover: hovered.contents.value }
    } finally {
        server.kill()
    }
}

// THE REVERT: export the component as `__component` whatever its file is called, and the hover on
// the name that imports it reads `const __component` — the error is TypeScript's own and stays.
test('TypeScript’s language server types a .ts by the .abide it imports, the component named for its file — 38.346, 38.348', async () => {
    const app = appFixture({
        'tsconfig.json': TSCONFIG,
        'src/Counter.abide': `<script>
import { props, reactive } from '@abide/abide'
const { start } = props<{ start: number }>()
let count = reactive(start)
</script>
<button onclick={() => (count += 1)}>{count}</button>`,
        'src/made.ts': `import Counter from './Counter.abide'
export const made = Counter({ start: 'one' })
`,
    })
    const { errors, hover } = await served(app, 'src/made.ts', {
        line: 0,
        character: 8,
    })
    expect(errors).toEqual([
        "2:Type 'string' is not assignable to type 'number | Reactive<number, number, any, any>'.",
    ])
    expect(hover).toStartWith('(alias) const Counter: (record: ')
})
