// 38.3 — `abide check`, ON THE `.abide` LINE. A page is checked as the program it runs as rather
// than as it was written, so a name read and written by name is not a type error, and every error
// that is one lands on the line and column the author typed. And the compiler's own warnings —
// 14.14 to 14.17 — each where the read is, and nowhere a near miss stands.

import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test'
import { realpathSync } from 'node:fs' // bun exposes no realpath of its own
import { relative } from 'node:path' // bun exposes no path helpers of its own

import { spawned } from '@abide/harness/gate'

import { checkApp } from '#compiler/checkApp.ts'
import { compileApp, openChecker } from '#compiler/compileApp.ts'
import type { Diagnosis } from '#compiler/Diagnostics.ts'
import * as parseAbideModule from '#compiler/parseAbide.ts'

import { appFixture, BIN } from './builtApp.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

const TYPO = `<script>
import { props } from '@abide/abide'

const { heading } = props<{ heading: Strin }>()
</script>

<p>{heading}</p>`

const CLEAN = `<script>
import { reactive } from '@abide/abide'
import Card from '#src/lib/Card.abide'
import '#src/lib/app.css'

let count = reactive(0)
let thread = reactive<{ text: string } | undefined>(undefined)
</script>

<main>
<p>{thread ? thread.text : 'none'}</p>
<button onclick={(event) => { count = count + event.clientX }}>+</button>
<Card title="x"/>
</main>`

const BROKEN = `<script>
import { reactive } from '@abide/abide'

let count = reactive(0)
const label: string = 5
</script>

<p>{count.toUpperCase()}</p>
<button onclick={() => { count = 'many' }}>set</button>
<i>{count(5)}</i>`

// EACH NAME IS ALSO A PIECE OF THE TEXT BEFORE IT IN ITS OWN SLOT OR TAG: the `f` in `#if`, the
// `e` in `:else`, the `or` in `for`, the `t` in `title`.
const ECHOED = `{#if f}<p title={t}>x</p>{:else if e}<i></i>{/if}
{#for r of or}<b>{r}</b>{/for}`

const ROUTED = `<script>
import { route } from '@abide/abide'

const id: string = route.params.id
const rest: string[] = route.params.rest
const wrong: number = route.params.id
const named: string = route.params.id
const listed: boolean = route.name.startsWith('/routed') && !route.navigating
</script>

<p>{id} {rest.join('/')} {wrong} {named} {listed} {route.url.pathname}</p>`

const QUERIED = `<script>
import { route } from '@abide/abide'

const query = route.query({ watch: 0, tab: 'all', open: false, tags: [] as string[] })
const watch: number = query.watch
const wrong: string = query.watch
</script>

<button onclick={() => { query.watch = query.watch + 1 }}>next</button>
<button onclick={() => { query = { tab: 'mine' } }}>mine</button>
<button onclick={() => { query = { tab: 3 } }}>bad</button>
<p>{watch} {wrong} {query.open} {query.tags.join(',')}</p>`

// 31.16 — A WRITE THROUGH A MEMBER PATH IS HELD TO THE MEMBER'S TYPE, as a whole-value set is held
// to the value's: each wrong line below is refused where it is written, and each right one is not.
const MEMBER_WRITTEN = `<script>
import { reactive, route } from '@abide/abide'

const query = route.query({ tab: 'all', page: 0 })
let rec = reactive({ n: 0, deep: { s: 'a' }, list: [1, 2], keyed: {} as Record<string, number> })
let at = reactive(0)
query.tab = 3
rec.n = 'x'
rec.n += 'x'
rec.deep.s = 1
rec.list[at] = 'z'
rec.keyed['k'] = 'z'
rec.deep.s++
query.page += 1
rec.list[at] = at
</script>

<button onclick={() => { rec.deep.s = 2 }}>bad</button>
<button onclick={() => { rec.n++; query.tab = 'mine' }}>good</button>`

// 31.17 — A NAME A PATTERN BINDS TO A `Reactive` IS READ AND WRITTEN BY NAME: every form below reads
// its value and writes its `set`, so the two wrong lines are the whole of the findings.
const DESTRUCTURED = `<script>
import { reactive } from '@abide/abide'

function pairing() {
    return {
        status: reactive<'idle' | 'busy'>('idle'),
        step: reactive(0),
        nested: { deep: reactive('a') },
        list: [reactive(1), reactive(2)],
        missing: undefined as ReturnType<typeof reactive<number>> | undefined,
    }
}
const { status, step: renamed, nested: { deep }, missing = reactive(5) } = pairing()
const [first, second] = pairing().list
let { step } = pairing()
const label: string = status
const sum: number = renamed + first + second + step + missing
const shouted: string = deep.toUpperCase()
const wrong: number = status
step = 3
renamed += 1
status = 'nope'
</script>

<p>{status} {deep} {sum}</p>
<button onclick={() => { step++; deep = 'b' }}>next</button>`

const NESTED = `<script>
import { reactive } from '@abide/abide'

const takes = (v: number) => v
const top = reactive(1)
const xs = [1].map(() => {
    const inner = reactive(2)
    return takes(inner)
})
function counted() {
    let n = reactive(3)
    n = 4
    n += 1
    return takes(n)
}
const shadowed = () => {
    const top = reactive('a')
    const wrong: number = top
    return takes(top.length)
}
const today = reactive('d')
const managed = reactive(() => {
    const [held, day] = [top, today]
    const { q } = { q: top }
    return takes(held) + day.length + takes(q)
})
const [first, label] = [top, today]
const sum: number = takes(first) + label.length
</script>

<p>{xs} {counted()} {shadowed()} {top} {managed} {sum}</p>
<button onclick={() => { const local = reactive(1); local = takes(local) }}>go</button>`

const LINKED = `<script>
import { url } from '@abide/abide'

const good = url('/routed/[id]/[...rest]', { id: 1, rest: ['s', 2] })
const home = url('/')
const stale = url('/routed/[id]', { id: 1 })
const face = url('/fonts/face.woff2')
const tools = url('/__abide/mcp')
const client = url('/__abide/client')
</script>

<a href={good}>{home}</a><a href={stale}>stale</a><a href={face}>face</a><a href={tools}>{client}</a>`

// 34.18 — a plain `let` the setup writes, beside one only a handler writes and one that is a
// `reactive`: the first is the leak, and the other two are not.
const SHARED = `<script module>
import { reactive } from '@abide/abide'

let opened = 0
let clicks = 0
let counted = reactive(0)
</script>

<script>
opened += 1
counted += 1
const seat = opened
function bump() { clicks += 1 }
</script>

<span onclick={bump}>row {seat} {counted}</span>
`

const WARNED = `<script>
import { reactive } from '@abide/abide'

let flag = reactive(true)
let one = reactive(1)
let two = reactive(2)
let name = reactive('ada')
let maybe = reactive<string | undefined>(undefined)
let rows = reactive([{ id: 1 }])
let keyed = reactive(
    [{ id: 1 }],
    { key: 'id' },
)
let decoy = reactive([{ id: 1, key: 'someone' }])
const picked = reactive(() => (flag ? one : two))
const same = reactive(() => (flag ? flag : false))
const late = reactive(async () => {
    const early = two
    await Promise.resolve()
    return one + early
})
const later = reactive(() => {
    setTimeout(() => two, 0)
    return [1].map(() => one)
})
const fallback = reactive(() => name ?? 'nobody')
const unsure = reactive(() => maybe ?? 'nobody')
</script>

{#for row of rows}<input value={row.id}/>{/for}
{#for row of rows key row.id}<input value={row.id}/>{/for}
{#for label of ['a', 'b']}<input value={label}/>{/for}
{#for row of rows}<b>{row.id}</b>{/for}
{#for row of keyed}<input value={row.id}/>{/for}
{#for row of decoy}<input value={row.id}/>{/for}`

// 32.97 — A `{#for}` SUBJECT FALLING BACK TO AN EMPTY LIST over a read: the `ready()` test, `||` and
// `??` over a value that may be absent. `rows ?? []` is 14.17's, and `constant || []` reads nothing.
const FALLBACK = `<script>
import { reactive } from '@abide/abide'

let rows = reactive([{ id: 1 }])
let maybe = reactive<{ id: number }[] | undefined>(undefined)
const constant = [{ id: 2 }]
</script>

{#for row of rows.ready() ? rows : []}<b>{row.id}</b>{/for}
{#for row of rows || []}<b>{row.id}</b>{/for}
{#for row of rows ?? []}<b>{row.id}</b>{/for}
{#for row of maybe ?? []}<b>{row.id}</b>{/for}
{#for row of constant || []}<b>{row.id}</b>{/for}`

// 14.19 — each read below would be warned on, and the line above it silences the clause it names.
// `misnamed` is the near miss: its directive names 14.14, and the warning it earns is 14.16.
const IGNORED = `<script>
import { reactive } from '@abide/abide'

let flag = reactive(true)
let one = reactive(1)
let two = reactive(2)
const late = reactive(async () => {
    await Promise.resolve()
    // abide-ignore 14.14
    return one
})
const picked = reactive(() =>
    // abide-ignore 14.14 14.15
    flag ? one : two,
)
const misnamed = reactive(() => {
    // abide-ignore 14.14
    setTimeout(() => two, 0)
    return 1
})
</script>

<p>{late} {picked} {misnamed}</p>`

const CARD = `<script>
import { props } from '@abide/abide'

const { title } = props<{ title: string }>()
</script>

<h2>{title}</h2>`

// 33.4 — every tag held to what its component declares. The first five are right; each after them
// is wrong in a different way.
const PROPS = `<script>
import { reactive } from '@abide/abide'
import Card from '#src/lib/Card.abide'
import Bare from '#src/lib/Bare.abide'
import Held from '#src/lib/Held.abide'

let count = reactive(0)
let name = reactive('ada')
let edits = reactive<Record<string, string>>({ kind: 'a' })
let field = reactive('kind')
let tally = reactive({ n: 0 })
</script>

<Card title={name}/>
<Card {...{ title: 'x' }}/>
<Held bind:value={name}/>
<Held bind:value={edits.kind}/>
<Held bind:value={edits[field]}/>
<Held bind:value={{ get: () => name, set: (typed) => { name = typed.trim() } }}/>
<Bare/>
<Card title="x"><b>kids</b></Card>
<Card title={count}/>
<Card titel="x"/>
<Bare extra="x"/>
<Held value={name}/>
<Held bind:value={count}/>
<Held bind:value={tally.n}/>`

// 32.34 — a tag choosing by a value is held to the props of what it may hold, and may hold nothing.
const CHOSEN = `<script>
import { reactive } from '@abide/abide'
import Card from '#src/lib/Card.abide'

let open = reactive(true)
let Shown = reactive(() => (open ? Card : undefined))
</script>

<Shown title="x"/>
<Shown title={1}/>`

// 33.6 — A PROP THE CHILD WRITES checks as its cell, read by name as its value. THE REVERT: type
// every key `__accessors` hands back as a plain accessor; `value.toUpperCase()` and the write are
// both reported against this file.
const HELD = `<script>
import { props } from '@abide/abide'

const { value } = props<{ value: string }>()
</script>

<p>{value.toUpperCase()}</p>
<button onclick={() => (value = value + '!')}>more</button>`

// 33.4 — AN OPTIONAL PROP IS STILL ONE ACCESSOR: the key is optional to the caller, never the
// accessor to the child. THE REVERT: drop the `-?` on `__accessors`; the read reports TS2344.
const OPTIONAL = `<script>
import { props } from '@abide/abide'

const { label } = props<{ label?: string }>()
</script>

<p>{label ?? 'none'}</p>`

// 38.3 — A WRITE ON THE LINE AFTER ONE WITH NO SEMICOLON. The checker's write opens on `(` where
// it is a value, and JavaScript reads a line opening on `(` as a call on the line above. THE REVERT:
// open every checked write on `(`; this reports TS2349, `Promise<void>` not callable.
const AFTER_AWAIT = `<script>
import { reactive } from '@abide/abide'

let copied = reactive('')

async function copy() {
    await Promise.resolve()
    copied = 'yes'
}
</script>

<button onclick={copy}>{copied}</button>`

// A WRITE NARROWS AS JAVASCRIPT'S DOES: after `x = 3` under `x === null`, `x` is a number.
const NARROWED = `<script>
import { reactive } from '@abide/abide'

let x = reactive<number | null>(null)

function bump() {
    if (x === null) {
        x = 3
        return x.toFixed()
    }
    x += 1
    return x.toFixed()
}

function fill() {
    x ??= 4
    return x.toFixed()
}
</script>

<button onclick={bump}>bump</button>
<button onclick={fill}>fill</button>`

// 31.18 — A WHOLE-NAME WRITE IS HELD AS AN ASSIGNMENT IS: an object literal written to a name read
// by name — imported or declared here, in the setup or a listener, plain or logical — is refused a
// property its `set` does not take, where the property is written. The explicit `set` with it.
const EXCESS = `<script>
import { reactive } from '@abide/abide'
import { question } from '#src/lib/question.ts'

let draft = reactive<{ text: string } | undefined>(undefined)
question = { text: 'a', unknown: 1 }
question = { text: 'kept' }
draft = { text: 'b', unknown: 2 }
draft ??= { text: 'c', unknown: 3 }
question.set({ text: 'd', unknown: 4 })
</script>

<button onclick={() => { question = { text: 'e', unknown: 5 } }}>ask</button>`

// 27.13 — what `onConfig`'s defaults return is what `config` holds, in the file that files
// them and in one that only reads. `middleware` is declared beside `onConfig` and declares nothing.
const CONFIGURED = `<script server>
import { config, middleware, onConfig } from '@abide/abide/server'

onConfig(() => ({ RETRIES: 3, LABEL: 'x' }))
middleware((next) => next())

const retries: number = config.RETRIES
const wrong: string = config.RETRIES
</script>`

// 38.202 — A DIRECT CALL TAKES A PROP AS ITS VALUE OR AS A `Reactive` OF IT, the write path a
// `bind:` hands over (32.6), and nothing else: a `Reactive` of another type is still refused.
const DIRECT = `import { reactive } from '@abide/abide'
import Held from './Held.abide'

export const bound = Held({ value: reactive('a') })
export const plain = Held({ value: 'a' })
export const wrong = Held({ value: reactive(1) })
export const wrongPlain = Held({ value: 1 })
`

// 32.95, 39.21 — A LISTENER IS HANDED ITS TARGET'S OWN EVENT, as a function or as an object carrying
// its options: `event.key` is a storage event's, which only a window dispatches, and `event.deltaY` a
// wheel event's.
const LISTENED = `<script>
let keys = 0
</script>

<window onstorage={(event) => (keys = event.key?.length ?? 0)}/>
<document onvisibilitychange={() => keys++}/>
<div onwheel={{ handleEvent: (event) => event.deltaY, passive: false }}>{keys}</div>`

let app = ''
let found: Diagnosis[] = []

beforeAll(async () => {
    app = appFixture({
        'index.abide': CLEAN,
        'broken/index.abide': BROKEN,
        'warned/index.abide': WARNED,
        'ignored/index.abide': IGNORED,
        'shared/index.abide': SHARED,
        'echoed/index.abide': ECHOED,
        'lib/Card.abide': CARD,
        'props/index.abide': PROPS,
        'chosen/index.abide': CHOSEN,
        'narrowed/index.abide': NARROWED,
        'after-await/index.abide': AFTER_AWAIT,
        'lib/Bare.abide': '<p>bare</p>',
        'lib/Held.abide': HELD,
        'lib/Optional.abide': OPTIONAL,
        'routed/[id]/[...rest]/index.abide': ROUTED,
        'linked/index.abide': LINKED,
        'queried/index.abide': QUERIED,
        'member-written/index.abide': MEMBER_WRITTEN,
        'destructured/index.abide': DESTRUCTURED,
        'nested/index.abide': NESTED,
        'excess/index.abide': EXCESS,
        'lib/question.ts':
            "import { reactive } from '@abide/abide'\n\nexport const question = reactive<{ text: string }>({ text: '' })\n",
        'public/fonts/face.woff2': 'a face',
        'configured/index.abide': CONFIGURED,
        'configured/elsewhere/index.abide': `<script server>
import { config } from '@abide/abide/server'

const label: string = config.LABEL
</script>`,
        'routed/layout.abide': `<script>
import { route } from '@abide/abide'

const section: string | string[] | undefined = route.params.section
</script>
<slot/>`,
        'lib/Typo.abide': TYPO,
        'lib/Defaulted.abide': `<script>
import { props } from '@abide/abide'

const { start = 0 } = props<{ start?: number }>()
</script>

<p>{start.toFixed(1)}</p>`,
        'lib/app.css': 'p { color: red }',
        'lib/notes.md': '# notes\n',
        'lib/notes.ts':
            "import notes from '#src/lib/notes.md' with { type: 'text' }\n\nexport const length: number = notes.length\n",
        'lib/sum.ts': "export const sum: number = 'x'\n",
        'lib/direct.ts': DIRECT,
        'listened/index.abide': LISTENED,
        'fallback/index.abide': FALLBACK,
    })
    found = await checkApp(app)
})

afterAll(removeTemporaryModules)

// Where `needle` starts in `text`, as a line and a column from 1 — `skip` characters into it.
function place(
    text: string,
    needle: string,
    skip = 0,
): { line: number; column: number } {
    const at = text.indexOf(needle) + skip
    const before = text.slice(0, at)
    const line = before.split('\n').length
    return { line, column: at - before.lastIndexOf('\n') }
}

// The findings in the file at `below`, its path below the fixture's root.
function inFile(below: string): Diagnosis[] {
    return found.filter(
        (diagnosis) => relative(realpathSync(app), diagnosis.path) === below,
    )
}

// THE REVERT: hand `diagnose` the projection's own text in place of `checkedShadow`'s; the clean
// page reports `count + event.clientX` as an operator on a `Reactive` (TS2365), `thread.text` as a
// member of one, and the component import as a module that does not exist.
test('a page read and written by name checks clean — 38.3', () => {
    expect(inFile('index.abide')).toEqual([])
    expect(inFile('lib/Card.abide')).toEqual([])
})

// THE REVERT: project a component's attributes as statements of their own (`__any(value)`), as
// before a tag was a call; nothing is reported here at all. Or type every checked module's default
// export as taking `any` (`componentModule('any')`); the same.
test('an optional prop reads as its value or undefined — 33.4', () => {
    expect(inFile('lib/Optional.abide')).toEqual([])
})

test('a tag is held to the props its component declares, on the attribute — 38.40', () => {
    const at = (needle: string, skip: number) => place(PROPS, needle, skip)
    const reported: { line: number; column: number; code: number }[] = []
    for (const { line, column, code } of inFile('props/index.abide'))
        reported.push({ line, column, code })
    expect(reported).toEqual([
        // Nothing on the `{ get, set }` pair: `set`'s parameter is typed by what `get` answers
        // (32.6), and no 14.16 warning on either member (14.18). THE REVERTS: drop `__bound`'s
        // pair overload, or the `componentBind` arm of `runsSynchronously`; a finding lands on its line.
        // A value of the wrong type — a name read by name is its value (31.1).
        { ...at('<Card title={count}', 13), code: 2322 },
        // A prop the component does not declare — keyed by the attribute's own name (38.116), so
        // the checker offers the prop it is a misspelling of (TS2561 rather than TS2353).
        { ...at('<Card titel', 6), code: 2561 },
        // 33.2 — a component with no `props` call takes none.
        { ...at('<Bare extra', 6), code: 2322 },
        // 32.6 — a `bind:` is held to the prop as the value its `Reactive` holds.
        { ...at('<Held bind:value={count}', 18), code: 2322 },
        // 32.5 — and one through a path as the value at its end, which is the pair the build hands
        // over. THE REVERT: take `boundPath` only in `reference`; the two right paths above report
        // TS2769, the shadow having read each as the string it holds.
        { ...at('<Held bind:value={tally.n}', 18), code: 2322 },
    ])
    expect(inFile('lib/Bare.abide')).toEqual([])
    expect(inFile('lib/Held.abide')).toEqual([])
})

// THE REVERT: drop the tag spans from `checkedShadow`'s units; the tag is checked as a call on the
// `Reactive` itself, and both tags report its arity (TS2554) in place of the one wrong prop.
test('a tag choosing by a value is held to the props of what it holds — 32.34, 38.40', () => {
    const reported: { line: number; column: number; code: number }[] = []
    for (const { line, column, code } of inFile('chosen/index.abide'))
        reported.push({ line, column, code })
    expect(reported).toEqual([
        { ...place(CHOSEN, '<Shown title={1}', 14), code: 2322 },
    ])
})

// THE LINE IS THE POINT: each error at the line and column of what was typed. THE REVERT: map
// through the checked text alone, skipping the projection's origins; every line reads as an offset
// into the shadow, past the end of the file.
test('an error in a script, a slot or a write lands on its own line — 38.3', () => {
    const errors = inFile('broken/index.abide')
    const at = (code: number) =>
        errors
            .filter((diagnosis) => diagnosis.code === code)
            .map(({ line, column }) => ({ line, column }))
    expect(at(2322)).toEqual([place(BROKEN, 'label: string')])
    expect(at(2339)).toEqual([place(BROKEN, 'toUpperCase')])
    // The value of a write, where it was written — not the start of the write, nor the end (31.18).
    expect(at(1360)).toEqual([place(BROKEN, "'many'")])
})

// A PIECE IS PLACED WHERE IT WAS SLICED, not where its text is next found. THE REVERT: place each
// with `source.indexOf(text, at)` from the start of its slot or tag; every one of the four lands on
// the earlier echo — the keyword or the attribute's name — rather than on what was typed.
test('an error lands on the name, not on an earlier echo of it — 38.3', () => {
    expect(
        inFile('echoed/index.abide')
            .filter((diagnosis) => diagnosis.code === 2304)
            .map(({ line, column }) => ({ line, column })),
    ).toEqual([
        place(ECHOED, 'f}'),
        place(ECHOED, 't}'),
        place(ECHOED, 'e}'),
        place(ECHOED, 'or}'),
    ])
})

// THE REVERT: place an interpolated value as one copy of its text. The four land at columns
// 24, 38, 58 and 58 rather than 22, 35, 63 and 88.
test('an error in a slot of an attribute with text in it lands on its own column — 38.3, 32.3', async () => {
    const markup =
        '<p class="row {count.nope} {count.gone}" style="width: {count.wide}px; height: { count.tall }px">x</p>'
    const app = appFixture({
        'src/index.abide': `<script>\nconst count = 1\n</script>\n${markup}`,
    })
    const found = (await checkApp(`${app}/src`)).map(({ line, column }) => ({
        line,
        column,
    }))
    expect(found).toEqual(
        ['nope', 'gone', 'wide', 'tall'].map((name) => ({
            line: 4,
            column: markup.indexOf(name) + 1,
        })),
    )
})

test('a write after a line with no semicolon checks as its own statement — 38.3', () => {
    expect(inFile('after-await/index.abide')).toEqual([])
})

// THE REVERT: drop `*.md` from `AMBIENT_DECLARATIONS`; the import is a module that does not exist
// (TS2307). A `.abide` types it without the declaration, so the import is in a `.ts`.
test('markdown imported as text is a string in a .ts — 34.21', () => {
    expect(inFile('lib/notes.ts')).toEqual([])
})

// 23.9 — A PAGE READS WHAT ITS OWN ROUTE PROMISES: `id` is text, a rest is a list, and nothing else
// is there. THE REVERT: drop the `routeParams` a read of it carries; `params` is the shared
// `Record<string, string | string[]>`, and `id` and `rest` are refused (TS2322) as well as `wrong`,
// three findings where the one is due.
test('route.params in a page is typed by its own route — 23.9', () => {
    expect(
        inFile('routed/[id]/[...rest]/index.abide').map(
            ({ line, column, code }) => ({ line, column, code }),
        ),
    ).toEqual([{ ...place(ROUTED, 'wrong'), code: 2322 }])
    expect(inFile('routed/layout.abide')).toEqual([])
})

// 30.41 — THE QUERY IS TYPED BY ITS DEFAULTS, and written by name as any `Reactive` is (31.4, 31.8):
// a set of some members and a write through one check clean, and a read or a set of the wrong type
// does not. THE REVERT, run: answer `Reactive<QueryDefaults>` from `route.query`; four findings land
// on the right lines' neighbours — the typed read, `query.watch + 1` — and the set of `tab: 3` is
// not among them.
test('route.query is typed by its defaults, read and written by name — 30.41', () => {
    expect(
        inFile('queried/index.abide').map(({ line, column, code }) => ({
            line,
            column,
            code,
        })),
    ).toEqual([
        { ...place(QUERIED, 'wrong'), code: 2322 },
        { ...place(QUERIED, 'tab: 3', 0), code: 2322 },
    ])
})

// 31.16 — THE REVERT, run: drop the member-path arm from `Lowering.lower`, so a write through a path
// is checked as `rec.set(writePath(rec(), […], value))` — a value typed `unknown` — and not one of
// the 8 findings is reported: 0 where 8 are due.
test('a write through a member path is held to the member it writes — 31.16', () => {
    const at = (needle: string, skip = 0) => place(MEMBER_WRITTEN, needle, skip)
    expect(
        inFile('member-written/index.abide').map(({ line, column, code }) => ({
            line,
            column,
            code,
        })),
    ).toEqual([
        { ...at('query.tab = 3'), code: 2322 },
        { ...at("rec.n = 'x'"), code: 2322 },
        { ...at("rec.n += 'x'"), code: 2322 },
        { ...at('rec.deep.s = 1'), code: 2322 },
        { ...at("rec.list[at] = 'z'"), code: 2322 },
        { ...at("rec.keyed['k']"), code: 2322 },
        { ...at('rec.deep.s++'), code: 2356 },
        { ...at('rec.deep.s = 2'), code: 2322 },
    ])
})

// 31.17 — THE REVERT, run: bind only a declaration's own identifier in `declaredNames`, as before a
// pattern's names were asked; every destructured name is the `Reactive` itself, and 9 findings
// land where 2 are due — each read an operator or a member on a `Reactive`, each write a rebinding
// of a constant, and `'nope'` not among them.
test('a name a pattern binds to a Reactive is read and written by name — 31.17', () => {
    expect(
        inFile('destructured/index.abide').map(({ line, column, code }) => ({
            line,
            column,
            code,
        })),
    ).toEqual([
        { ...place(DESTRUCTURED, 'wrong'), code: 2322 },
        { ...place(DESTRUCTURED, "'nope'"), code: 1360 },
    ])
})

// 31.1 — A NAME DECLARED INSIDE A FUNCTION — an arrow's, a function's, a listener's — is read and
// written by name as the page's own is, and one shadowing the page's is held to its own type. THE
// REVERT, run: drop the `innerDeclarations` walks in `readsIn`; 7 findings land where 1 is due —
// each nested `Reactive` handed to a `number` parameter, written as a rebinding, and read as a
// `Reactive` where `wrong` is the one mismatch the author wrote.
//
// AND A BINDING TYPED FROM A READ IS THE VALUE THE READ HANDS IT, nested or not:
// `const [held, day] = [top, today]` holds two values as it runs. THE REVERT, run: drop the `plain`
// direction from `bindingsOfReads`; 5 findings more land on the patterns' names — a call on a value
// (TS2349) inside the function, a record typed by a value (TS2344) at the top.
test('a Reactive declared inside a function is read and written by name — 31.1', () => {
    expect(
        inFile('nested/index.abide').map(({ line, column, code }) => ({
            line,
            column,
            code,
        })),
    ).toEqual([{ ...place(NESTED, 'wrong'), code: 2322 }])
})

// 31.18 — THE REVERT, run: drop the `satisfies` from `checkedWriteParts` and hold the value by
// `__written`'s constraint again, as before; a literal inferred into a type parameter is never
// checked for excess properties, and 1 finding lands where 5 are due — the explicit `set` alone.
test('a write by name is refused a property its set does not take — 31.18', () => {
    expect(
        inFile('excess/index.abide').map(({ line, column, code }) => ({
            line,
            column,
            code,
        })),
    ).toEqual([
        { ...place(EXCESS, 'unknown: 1'), code: 2353 },
        { ...place(EXCESS, 'unknown: 2'), code: 2353 },
        { ...place(EXCESS, 'unknown: 3'), code: 2353 },
        // The explicit `set` call, held by its overloads: `set` declares two (the second for
        // `Bindable`, 49.8), so the checker reports no overload matching, the excess property named
        // in the last one's error.
        { ...place(EXCESS, 'unknown: 4'), code: 2769 },
        { ...place(EXCESS, 'unknown: 5'), code: 2353 },
    ])
})

// 30.26 — A LINK NAMES A PAGE OR A PUBLIC FILE THE APP HAS. `/routed/[id]` is the stale literal a
// page left behind when its route grew a rest segment, and it built an address the server answers
// from another page. THE REVERTS: drop the `Routes` declaration `diagnose` registers; `url` takes
// any literal and the stale one goes unreported, 0 findings where 1 is due. Or drop the public files
// from `routesDeclaration`; `/fonts/face.woff2` is refused too, 3 where 2 are due. Or drop
// `FRAMEWORK_ROUTES`; `/__abide/mcp` is refused too, 3 where 2 are due. `/__abide/client` is no
// address an app fetches, and stays refused.
test('url refuses a literal no page, public file or framework address is at — 30.26', () => {
    expect(
        inFile('linked/index.abide').map(({ line, column, code }) => ({
            line,
            column,
            code,
        })),
    ).toEqual([
        { ...place(LINKED, "'/routed/[id]'"), code: 2345 },
        { ...place(LINKED, "'/__abide/client'"), code: 2345 },
    ])
})

// 27.13 — `Config` IS WIDENED BY WHAT `onConfig`'S DEFAULTS RETURN, with no declaration written.
// THE REVERTS: have `configDeclarations` augment an interface other than `Config`; every field reads
// `unknown`, and the page reports 2 findings where 1 is due. Or drop the name test from
// `configReads`; `middleware` is captured as defaults, and the page reports 3.
test('config is typed by what onConfig defaults — 27.13', () => {
    expect(
        inFile('configured/index.abide').map(({ line, column, code }) => ({
            line,
            column,
            code,
        })),
    ).toEqual([{ ...place(CONFIGURED, 'wrong'), code: 2322 }])
    expect(inFile('configured/elsewhere/index.abide')).toEqual([])
})

// 38.3 — A FINDING IN A COMPONENT'S PROPS TYPE IS REPORTED ONCE, where it was typed, though the
// checked module reads that type twice (its `props` call, and what a tag is held to). THE REVERT:
// drop the de-duplication from `diagnoseSources`; it reads twice.
test("a finding in a component's props type is reported once — 38.3", () => {
    expect(
        inFile('lib/Typo.abide').map(({ line, column, code }) => ({
            line,
            column,
            code,
        })),
    ).toEqual([{ ...place(TYPO, 'Strin'), code: 2552 }])
})

// 33.20 — A DEFAULTED PROP IS NEVER UNDEFINED, so its binding is typed without it. THE REVERT: hand
// `__accessors` no `defaulted` keys; `start.toFixed` reports `start` as possibly undefined (TS18048).
test('a defaulted prop is typed without undefined — 33.20', () => {
    expect(inFile('lib/Defaulted.abide')).toEqual([])
})

// 38.3 — A WRITE UNDOES A NARROWING, as the program it runs as does. THE REVERT: return `undefined`
// from `checkedWriteParts`, so a write is `x.set(3)` — a call, which undoes nothing — and each
// `x.toFixed()` after one reports `x` as possibly null (TS18047).
test('a write narrows the name it writes — 38.3', () => {
    expect(inFile('narrowed/index.abide')).toEqual([])
})

// 31.11 — A CALL ON A NAME BOUND TO A `Reactive` CALLS THE VALUE IT HOLDS: `count(5)` reads `count`
// and calls the number, which the checker refuses at the call (TS2349), the rest of the file still
// checked around it. THE REVERT: lower the call as a read of the `Reactive` again (`count(5)` left as
// written); a `Reactive` has no call signature either, and the finding names it rather than the
// number the author holds.
test('a call on a name calls the value it holds — 31.11', () => {
    const called = inFile('broken/index.abide').filter(
        (diagnosis) => diagnosis.code === 2349,
    )
    expect(called.length).toBe(1)
    expect(called[0]?.message).toContain("Type 'Number' has no call signatures")
    expect(called[0]).toMatchObject(place(BROKEN, 'count(5)'))
})

// AND ONCE, across the app: the page is checked once, however many builds read it.
test('a call of a value that is no function is reported once for the whole app — 31.11', () => {
    expect(
        found.filter(
            (diagnosis) =>
                diagnosis.code === 2349 &&
                diagnosis.path.endsWith('broken/index.abide'),
        ).length,
    ).toBe(1)
})

// THE REVERT: drop the object member of `__Listener`; the wheel listener reports TS2322. Type
// `__onTarget` by `HTMLElementEventMap`; `event.key` is no member of the `Event` it falls back to.
test('a listener is typed by its target, as a function or an object — 32.95, 39.21', () => {
    expect(inFile('listened/index.abide')).toEqual([])
})

// THE REVERT: re-export the default in place of `__directly` in `ShadowHost.standIn`;
// the bound call reports TS2322 too (3 against 2).
test('a direct call takes a prop as its value or a Reactive of it — 38.202', () => {
    expect(
        inFile('lib/direct.ts').map(({ line, code }) => ({ line, code })),
    ).toEqual([
        { line: 6, code: 2322 },
        { line: 7, code: 2322 },
    ])
})

test('a .ts file beside the pages is checked as it stands — 38.3', () => {
    expect(
        inFile('lib/sum.ts').map(({ line, column, code }) => ({
            line,
            column,
            code,
        })),
    ).toEqual([{ line: 1, column: 14, code: 2322 }])
})

// EACH WARNING AT ITS READ, AND NOT AT THE NEAR MISS BESIDE IT: `early` read before the `await`,
// `one` read inside a `map` that runs before the body returns, `flag` deciding between itself, and
// `maybe` whose type admits the fallback.
//
// THE REVERTS, one per clause: drop the `suspendsAhead` check (14.14) in `trackingWarnings` and `one` after the `await` goes unwarned
// (0 against 1); treat every created function as deferred and `[1].map(() => one)` warns (2 against
// 1); drop `read.name !== name` from `decidesARead` and `same` warns (2 against 1); drop
// `admitsNullish` and `maybe ?? …` warns (2 against 1).
test('each tracking warning lands on its read and on no near miss — 14.14, 14.15, 14.16, 14.17', () => {
    const warnings = inFile('warned/index.abide').filter(
        (diagnosis) => diagnosis.category === 'warning',
    )
    const by = (clause: string) =>
        warnings
            .filter((diagnosis) => diagnosis.message.includes(clause))
            .map(({ line, column }) => ({ line, column }))
    expect(by('14.14')).toEqual([place(WARNED, 'one + early')])
    expect(by('14.15')).toEqual([place(WARNED, 'flag ? one')])
    expect(by('14.16')).toEqual([place(WARNED, 'two, 0')])
    expect(by('14.17')).toEqual([place(WARNED, "name ?? 'nobody'")])
    expect(warnings.length).toBe(6)
})

// THE REVERT: drop the `isIgnored` test from the warnings `reactiveReads` places; the two silenced reads are
// warned on (3 against 1).
test('a warning the line above its read names the clause of is not reported — 14.19', () => {
    const warnings = inFile('ignored/index.abide').filter(
        (diagnosis) => diagnosis.category === 'warning',
    )
    expect(warnings.map(({ message }) => message.slice(-15))).toEqual([
        'RULEBOOK 14.16.',
    ])
    expect(warnings[0]).toMatchObject(place(IGNORED, 'two, 0'))
})

// THE REVERT: drop the `sharedModuleWrites` call in `readsIn`; nothing lands (0 against 1). Drop
// `insideFunction` and the handler's `clicks += 1` warns too (2 against 1); drop the `reactive`
// test and `counted += 1` does (2 against 1).
test('a plain let the setup writes in a script module is warned on — 34.18', () => {
    const warned = inFile('shared/index.abide')
        .filter((diagnosis) => diagnosis.message.includes('34.18'))
        .map(({ line, column }) => ({ line, column }))
    expect(warned).toEqual([place(SHARED, 'opened += 1')])
})

// 32.14 — UNKEYED, OVER STATE, OVER A LIST THAT CAN CHANGE: the loops that are all three, less the one
// whose value declares `key` (32.32) — and not the decoy, whose ROWS carry a `key` and whose value does
// not. THE REVERT: drop `holdsState` from `templateWarnings`; the `<b>` loop warns too (3 against 2).
// Drop `canChange` and the constant list warns (3 against 2). Drop `keyedByValue` and `keyed` warns
// (3 against 2).
test('an unkeyed loop over a body holding state warns at its subject — 32.14', () => {
    const loops = inFile('warned/index.abide').filter((diagnosis) =>
        diagnosis.message.includes('32.14'),
    )
    expect(loops.map(({ line, column }) => ({ line, column }))).toEqual([
        place(WARNED, 'rows}<input'),
        place(WARNED, 'decoy}<input'),
    ])
})

// THE REVERTS: answer `undefined` from `fallsBackEmpty` for every `||` and `??`; the second and
// fourth loops go unwarned (1 against 3). Drop `citedAt`; `rows ?? []` is warned under both clauses
// (4 against 3).
test('a {#for} subject falling back to an empty list warns, once — 32.97', () => {
    const warned = (clause: string) =>
        inFile('fallback/index.abide')
            .filter((diagnosis) => diagnosis.message.includes(clause))
            .map(({ line }) => line)
    expect(warned('32.97')).toEqual([9, 10, 12])
    expect(warned('14.17')).toEqual([11])
})

// 33.11 — AN INDEX SIGNATURE BESIDE TYPED PROPS LEAVES THEM TYPED. `size` indexes a record by its
// declared keys and `onclick` is a declared function, under `strict` and `noUncheckedIndexedAccess`
// as an app's own project sets them. THE REVERT: map `__accessors` over `Exclude<keyof Record, …>`
// again; over an index signature that is `string | number`, the named keys go, and `size` and
// `color` are indexes the records refuse (TS7053, 4) and accessors that may be `undefined` (TS2344).
test('an index signature beside typed props leaves them typed — 33.11', async () => {
    const indexed = appFixture({
        'tsconfig.json': JSON.stringify({
            compilerOptions: {
                strict: true,
                target: 'esnext',
                module: 'preserve',
                moduleResolution: 'bundler',
                allowImportingTsExtensions: true,
                noEmit: true,
                skipLibCheck: true,
                noUncheckedIndexedAccess: true,
            },
            include: ['.'],
        }),
        'lib/Button.abide': `<script>
import { props } from '@abide/abide'

const SIZES = { sm: 'p-1', md: 'p-2' }
const COLORS = { stone: 'bg-stone-700', lime: 'bg-lime-700' }

const { size, color, ...attributes } = props<{
    size?: keyof typeof SIZES
    color?: keyof typeof COLORS
    onclick?: (event: MouseEvent) => void
    [attribute: string]: unknown
}>()
</script>

{#if attributes.href}
    <a class="{color ? COLORS[color] : ''} {size ? SIZES[size] : ''}" {...attributes}><slot/></a>
{:else}
    <button class="{color ? COLORS[color] : ''} {size ? SIZES[size] : ''}" {...attributes}><slot/></button>
{/if}`,
        'index.abide': `<script>
import Button from '#src/lib/Button.abide'
</script>
<Button size="sm" color="lime" onclick={(event) => console.log(event.clientX)}>go</Button>`,
    })
    expect(await checkApp(indexed)).toEqual([])
})

// 4.15 WITHOUT `strictNullChecks`, as an app ported from untyped code may run. `undefined` is then
// assignable to a body, so the value opening at it has to be resolved ahead of every body. THE
// REVERT: drop the `initial: undefined` overload at the head of `reactive`'s; `reactive<Thing |
// undefined>(undefined)` is a stream of `Thing`, and `go` is a member `Thing[]` lacks (TS2339, 1).
test('a value opening at undefined is a value with strict off — 4.15', async () => {
    const loose = appFixture({
        'tsconfig.json': JSON.stringify({
            compilerOptions: {
                strict: false,
                target: 'esnext',
                module: 'preserve',
                moduleResolution: 'bundler',
                allowImportingTsExtensions: true,
                noEmit: true,
                skipLibCheck: true,
            },
            include: ['.'],
        }),
        'index.abide': `<script>
import { reactive } from '@abide/abide'

type Thing = { go: () => void }
let thing = reactive<Thing | undefined>(undefined)
const run = () => thing?.go()
</script>
<button onclick={run}>go</button>`,
    })
    expect(await checkApp(loose)).toEqual([])
})

// 31.1, 31.4, 31.15 — A VALUE OPENING AT A READ'S MEMBER IS A `Reactive` THE FILE READS AND WRITES BY
// NAME. In the projection `route.url.pathname` asks a `Reactive<URL>` for a member it does not declare,
// and the error type resolves `reactive`'s overloads to a `Keyed`, so the binding was no `Reactive`.
// THE REVERT: drop the rounds after the first in `reactiveReads`; each write is a string
// assigned to the `Reactive` (TS2322, 2) and the build rebinds the name rather than calling `set`.
test('a value opening at a read member is read and written by name — 31.1', async () => {
    const opened = appFixture({
        'tsconfig.json': JSON.stringify({
            compilerOptions: {
                strict: true,
                target: 'esnext',
                module: 'preserve',
                moduleResolution: 'bundler',
                allowImportingTsExtensions: true,
                noEmit: true,
                skipLibCheck: true,
            },
            include: ['.'],
        }),
        'index.abide': `<script>
import { reactive, route } from '@abide/abide'

let name = reactive('a')
let bookId = reactive(route.url.searchParams.get('book') ?? '')
let shout = reactive(name.toUpperCase())
function clear() {
    bookId = ''
    shout = 'B'
}
</script>
<input bind:value={bookId} />
<button onclick={clear}>{bookId.length} {shout.length}</button>`,
    })
    expect(await checkApp(opened)).toEqual([])
})

// 31.15 — A MEMBER A READ BUILT IS CHECKED AS THE VALUE IT HOLDS: `{ view }` in a memo's body is
// `{ view: view() }` as it runs, so `glance.view.x` is a number and `glance` is the record a
// function declaring plain members takes. THE REVERT: drop `membersOfReads` from `readsIn`'s
// suspects; each of the four accesses is a `View` called (TS2349, 4).
test('a member a read built is checked as its value — 31.15', async () => {
    const built = appFixture({
        'index.abide': `<script>
import { reactive } from '@abide/abide'

type View = { x: number }
let view = reactive<View>({ x: 1 })
let hero = reactive({ frame: 0 })
const glance = reactive(() => ({ view, hero }))
const longhand = reactive(() => ({ view: view, list: [hero] }))
const x: number = glance.view.x
const frame: number = glance.hero.frame
const y: number = longhand.view.x + longhand.list[0].frame
function take(seen: { view: View; hero: { frame: number } }) { return seen }
take(glance)
</script>
<p>{x} {frame} {y}</p>`,
    })
    expect(await checkApp(built)).toEqual([])
})

// 32.78 — AN ELEMENT'S `bind:` IS HELD TO WHAT THE ELEMENT WRITES BACK: a numeric input writes a
// number or `undefined` (32.58), a text field a string — or a number where its value is one — a
// `<select>` one of the value's own strings and a `<select multiple>` a list of them, `checked` and
// `open` a boolean and `files` a list of files, and a `type` written as an expression the union of
// every input's. The binds above the line check clean;
// each below it has a `set` taking what the element never writes. THE REVERT: open every element
// `bind:` with `BIND` in `projectShadow`, as before — the seven below the line report nothing. A
// `reactive(0)` on a numeric input is one of them: a blank field writes `undefined` into it.
test("an element's bind: is held to what the element writes — 32.78", async () => {
    const bound = appFixture({
        'tsconfig.json': JSON.stringify({
            compilerOptions: {
                strict: true,
                target: 'esnext',
                module: 'preserve',
                moduleResolution: 'bundler',
                allowImportingTsExtensions: true,
                noEmit: true,
                skipLibCheck: true,
            },
            include: ['.'],
        }),
        'index.abide': `<script>
import { reactive } from '@abide/abide'

let amount = reactive<number | undefined>(1)
let name = reactive('ada')
let count = reactive(0)
let tags = reactive<string[]>([])
let done = reactive(false)
let files = reactive<File[]>([])
let kind = reactive('text')
let either = reactive<string | number | undefined>('')
let typed = reactive<string | undefined>(undefined)
let size = reactive<'s' | 'm'>('s')
let sizes = reactive<('s' | 'm')[]>([])
</script>
<input type="number" bind:value={amount} />
<input type="RANGE" bind:value={{ get: () => amount, set: (picked) => { amount = picked } }} />
<input bind:value={name} />
<input type="date" bind:value={{ get: () => name, set: (text: string) => { name = text } }} />
<textarea bind:value={name}></textarea>
<input bind:value={either} />
<select bind:value={name}></select>
<select multiple bind:value={tags}></select>
<select bind:value={size}></select>
<select multiple bind:value={sizes}></select>
<input type="checkbox" bind:checked={done} />
<details bind:open={done}></details>
<input type="file" bind:files={files} />
<input type={kind} bind:value={either} />
<input type="number" bind:value={{ get: () => typed, set: (text: string) => { typed = text } }} />
<input type="number" bind:value={name} />
<input type="number" bind:value={count} />
<select multiple bind:value={name}></select>
<input type="checkbox" bind:checked={name} />
<input type="file" bind:files={tags} />
<input type={kind} bind:value={name} />`,
    })
    expect(
        (await checkApp(bound)).map(({ line, code }) => ({ line, code })),
    ).toEqual([
        { line: 30, code: 2322 },
        { line: 31, code: 2345 },
        { line: 32, code: 2345 },
        { line: 33, code: 2345 },
        { line: 34, code: 2345 },
        { line: 35, code: 2345 },
        { line: 36, code: 2345 },
    ])
})

// 32.78 — A SPREAD'S `type` IS READ OFF ITS TYPE: a part that declares no `type` — `hotkeys`' — or a
// text one — `combobox`'s `'text'` — leaves an `<input>`'s `bind:value` a text field's write, where a
// record that may hold any, or a part whose `type` may be numeric, holds it to every input's. The
// three above the line check clean; the two below report the string a field that may be numeric
// cannot hold. THE REVERT: hold every spread on a bound `<input>` to every input's write in
// `bindOpenerOf`, as before — lines 10, 11 and 12 report as well; read only whether a `type` is
// declared, and line 12 does.
test("a spread's type decides whether a bound input may be numeric — 32.78", async () => {
    const bound = appFixture({
        'tsconfig.json': JSON.stringify({
            compilerOptions: {
                strict: true,
                target: 'esnext',
                module: 'preserve',
                moduleResolution: 'bundler',
                allowImportingTsExtensions: true,
                noEmit: true,
                skipLibCheck: true,
            },
            include: ['.'],
        }),
        'index.abide': `<script>
import { hotkeys, reactive } from '@abide/abide'

let name = reactive('ada')
const keys = hotkeys({ Escape: () => (name = '') })
const loose: Record<string, unknown> = {}
const typed = { type: 'number' as string }
const text = { type: 'text' as const }
</script>
<input bind:value={name} {...keys} />
<input {...keys} bind:value={name} />
<input bind:value={name} {...text} />
<input bind:value={name} {...loose} />
<input bind:value={name} {...typed} />`,
    })
    expect(
        (await checkApp(bound)).map(({ line, code }) => ({ line, code })),
    ).toEqual([
        { line: 13, code: 2345 },
        { line: 14, code: 2345 },
    ])
})

// 31.3 — AN `elementSize`, `elementVisible` OR `elementRect` PART IS HELD TO WHAT IT WRITES, its target and its options alike, a
// `Reactive` where a form takes one and a callback's parameter typed by the measurement. The four
// above the line check clean; the four below it are a target taking a measurement it cannot hold,
// and a box that is neither. THE REVERT: type the target of `size`'s callback forms `unknown`; the
// `Reactive` of a string on line 14 checks clean, and lines 10 and 13 lose `next`'s type (7006).
test('an observe part is held to what it writes — 31.3', async () => {
    const measured = appFixture({
        'tsconfig.json': JSON.stringify({
            compilerOptions: {
                strict: true,
                target: 'esnext',
                module: 'preserve',
                moduleResolution: 'bundler',
                allowImportingTsExtensions: true,
                noEmit: true,
                skipLibCheck: true,
            },
            include: ['.'],
        }),
        'index.abide': `<script>
import { elementRect, elementSize, elementVisible, reactive } from '@abide/abide'

let box = reactive<HTMLElement>()
let seen = reactive(false)
let name = reactive('ada')
let border = reactive<'content-box' | 'border-box'>('border-box')
let placed = reactive<{ top: number; left: number }>()
</script>
<div bind:element={box} {...elementSize(name.length > 0 ? (next) => { placed = { top: next.height, left: next.width } } : () => {}, { box: border })}></div>
<p {...elementVisible((visible) => { seen = visible }, { root: box })}></p>
<p {...elementRect((rect) => { placed = rect })}></p>
<p {...elementSize((next) => { placed = { top: next.height, left: 0 } }, { box: 'border-box' })}></p>
<div {...elementSize(name)}></div>
<div {...elementVisible(name)}></div>
<div {...elementRect(seen)}></div>
<div {...elementSize(() => {}, { box: 'margin' })}></div>`,
    })
    expect(
        (await checkApp(measured)).map(({ line, code }) => ({ line, code })),
    ).toEqual([
        { line: 14, code: 2769 },
        { line: 15, code: 2769 },
        { line: 16, code: 2345 },
        { line: 17, code: 2769 },
    ])
})

// 33.23 THROUGH `abide check` — a component typed `& Attributes<'button'>` that spreads its rest onto a
// `<button>`: a caller's static text, a bare attribute, microdata and a typed listener are each held
// to what a button takes, and a `type` it does not take is refused. THE REVERT: drop `Written` from
// `Attributes`; `tabindex="-1"` is text where a number is due and is refused beside `type="banana"`.
test('a component typed by Attributes holds its callers to the element — 33.23', async () => {
    const attributed = appFixture({
        'lib/Button.abide': `<script>
import { props, type Attributes } from '@abide/abide'

const SIZES = { sm: 'p-1', md: 'p-2' }

const { size = 'md', ...attributes } = props<{ size?: keyof typeof SIZES } & Attributes<'button'>>()
</script>

<button class={SIZES[size]} {...attributes}><slot/></button>`,
        'index.abide': `<script>
import Button from '#src/lib/Button.abide'
</script>
<Button size="sm" type="submit" tabindex="-1" disabled itemprop="action" aria-disabled={true} data-id="7" onclick={(event) => console.log(event.currentTarget.form, event.clientX)}>go</Button>
<Button type="banana">no</Button>`,
    })
    expect(
        (await checkApp(attributed)).map(({ path, line, code }) => ({
            file: path.slice(path.lastIndexOf('/') + 1),
            line,
            code,
        })),
    ).toEqual([{ file: 'index.abide', line: 5, code: 2322 }])
})

// 33.26 THROUGH `abide check` — an icon typed `Attributes<'svg'>`: `viewBox` keeps its case on the
// component tag and is typed, and an attribute SVG does not have is refused. THE REVERT: type an SVG
// tag by the HTML derivation; the first icon's `viewBox` is refused beside the second's `radius`.
test('a component typed by Attributes over an SVG element holds its callers to it — 33.26', async () => {
    const icon = appFixture({
        'lib/Icon.abide': `<script>
import { props, type Attributes } from '@abide/abide'

const { class: className = '', ...attributes } = props<Attributes<'svg'>>()
</script>

<svg class="size-6 {className}" fill="none" stroke="currentColor" {...attributes}><slot/></svg>`,
        'index.abide': `<script>
import Icon from '#src/lib/Icon.abide'
</script>
<Icon viewBox="0 0 24 24" stroke-width={1.5} aria-hidden="true"><path d="M0 0"/></Icon>
<Icon radius="4"/>`,
    })
    expect(
        (await checkApp(icon)).map(({ path, line, code }) => ({
            file: path.slice(path.lastIndexOf('/') + 1),
            line,
            code,
        })),
    ).toEqual([{ file: 'index.abide', line: 5, code: 2353 }])
})

// 34.13 — A GENERIC COMPONENT: its body is checked for every `Item` at once, and a caller's
// props infer it. The first caller is right and its handler reads a field only its own type has;
// the second hands a handler for another type, and the third a list the constraint refuses. THE
// REVERT: drop `genericDeclarations` from the projection; `Item` is a name nothing declares and the
// component's own lines are refused (TS2304) beside the two callers.
test('a generic component is checked in its body and inferred at its callers — 34.13', async () => {
    const generic = appFixture({
        'lib/Select.abide': `<script generics="Item extends { id: string; label: string }">
import { props } from '@abide/abide'
const { items, onpick } = props<{ items: Item[]; onpick: (item: Item) => void }>()
const label: string = items[0]?.label ?? ''
</script>
<ul>{#for item of items key item.id}<li onclick={() => onpick(item)}>{item.label}</li>{/for}</ul><p>{label}</p>`,
        'index.abide': `<script>
import Select from '#src/lib/Select.abide'
type Film = { id: string; label: string; year: number }
const films: Film[] = [{ id: 'a', label: 'Alien', year: 1979 }]
function picked(film: Film) { const year: number = film.year; void year }
function other(film: { id: string; label: string; year: string }) { void film }
</script>
<Select items={films} onpick={picked}/>
<Select items={films} onpick={other}/>
<Select items={[{ id: 1 }]} onpick={() => {}}/>`,
    })
    const found = await checkApp(generic)
    expect(
        found.map(({ path, line, code }) => ({
            file: path.slice(path.lastIndexOf('/') + 1),
            line,
            code,
        })),
    ).toEqual([
        { file: 'index.abide', line: 9, code: 2322 },
        { file: 'index.abide', line: 10, code: 2322 },
    ])
})

// 33.27 — A PROP STANDS WHERE A `Selection` IS DUE AS A PAGE'S OWN NAME DOES, typed by nothing but
// its value: the child asks `busy(rows)` and `rows.ready()` of a prop declared as the rows a streamed call yields,
// and the page passes the call. A row's field the value lacks is still refused, so the value's type
// came through. THE REVERT: make `holdsProp` answer false for a position and `busy(rows)` is
// refused (TS2345), and for a member and `rows.ready()` is (TS2339) — each beside the one finding due.
test('a probe takes a prop typed by its value alone — 33.27', async () => {
    const probed = appFixture({
        'runs/sweep.rpc.ts': `import { rpc } from '@abide/abide/server'

export default rpc.POST(async function* () {
    yield { step: 1, label: 'start' }
})
`,
        'lib/Status.abide': `<script>
import { busy, props } from '@abide/abide'
const { rows } = props<{ rows: { step: number; label: string }[] }>()
</script>
<p>{busy(rows) ? 'running' : rows.ready() ? rows.map((row) => row.label).join() : 'waiting'}</p>
<p>{rows.map((row) => row.missing).join()}</p>`,
        'index.abide': `<script>
import { reactive } from '@abide/abide'
import Status from '#src/lib/Status.abide'
import sweep from '#src/runs/sweep.rpc.ts'
const running = reactive(() => sweep())
</script>
<Status rows={running}/>`,
    })
    expect(
        (await checkApp(probed)).map(({ path, line, code }) => ({
            file: path.slice(path.lastIndexOf('/') + 1),
            line,
            code,
        })),
    ).toEqual([{ file: 'Status.abide', line: 6, code: 2339 }])
})

// 32.32 — A VALUE DECLARED IN ANOTHER MODULE KEYS BY ITS `key` TOO, imported under its own name or
// another. THE REVERT: read `key` off the page's own setup text rather than the checker's
// declaration; both imported loops warn (3 against 1).
test('an unkeyed loop over an imported value that declares `key` does not warn — 32.32', async () => {
    const imported = appFixture({
        'lib/rows.ts': `import { reactive } from '@abide/abide'
export const shared = reactive([{ id: 1 }], { key: 'id' })
export const plain = reactive([{ id: 1 }])
`,
        'index.abide': `<script>
import { plain, shared } from '#src/lib/rows.ts'
import { shared as renamed } from '#src/lib/rows.ts'
</script>
{#for row of shared}<input />{/for}
{#for row of renamed}<input />{/for}
{#for row of plain}<input />{/for}
`,
    })
    const loops = (await checkApp(imported)).filter((diagnosis) =>
        diagnosis.message.includes('32.14'),
    )
    expect(loops.map(({ line }) => line)).toEqual([7])
})

// A REFUSAL ONLY THE WHOLE APP CAN SEE is a finding too: a handler whose args leave out a parameter
// of the route its file answers at type-checks, and only the emit refuses it. THE REVERT: skip
// `emitApp` in `compiled` when checking; the check reads 0 refusals where 1 is due.
test('a check reports what only building the whole app refuses — 16.67', async () => {
    const stray = appFixture({
        'index.abide': '<p>hello</p>',
        'media/[id]/getOne.rpc.ts':
            "import { rpc } from '@abide/abide/server'\n\nexport default rpc(() => 1)\n",
    })
    const refused = (await checkApp(stray)).filter((diagnosis) =>
        diagnosis.message.includes('16.67'),
    )
    expect(refused.length).toBe(1)
})

// 38.138, 32.40 — AN INLINE COMPONENT'S PROP NARROWS AS A PAGE'S OWN VALUE DOES: its checked reads
// go through a record declared ahead of the component's head, not through a call, so an `{#if}` on a
// union's tag narrows what its arms read. THE REVERT: leave `declaredAt` unset on an inline prop's
// reads in `propsReads`; each is checked as `part()`, and the two arms report TS2339, 2 where 0.
test("an inline component's prop narrows under {#if} — 38.138, 32.40", async () => {
    const found = await checkApp(
        appFixture({
            'index.abide': `<script>
type Part = { kind: 'a'; a: string } | { kind: 'b'; b: number }
const parts: Part[] = [{ kind: 'a', a: 'x' }]
</script>

{#component Show({ part }: { part: Part })}{#if part.kind === 'a'}<i>{part.a}</i>{:else}<b>{part.b}</b>{/if}{/component}
{#for part of parts}<Show part={part} />{/for}`,
        }),
    )
    expect(found.map((diagnosis) => diagnosis.message)).toEqual([])
})

// 38.33, 34.20 — A REFUSAL OF WHERE A FILE SITS IS A FINDING AT THAT FILE, beside every other the app
// has: a server block under a `public` directory, and a page that does not parse. THE REVERT: refuse
// 34.20 at the app's root (`refusals.at(root, …)` in `appLayout`'s `refusePlace`), as the emit once
// threw it; the finding names the root, not `public/Widget.abide`.
test('a check reports a 34.20 refusal at its file beside a parse refusal — 38.33, 34.20', async () => {
    const found = await checkApp(
        appFixture({
            'index.abide': '<p>home</p>',
            'broken/index.abide':
                '{#component row({ label })}<li>{label}</li>{/component}',
            'public/Widget.abide': `<script server>
const answer = 42
</script>

<p>widget</p>`,
        }),
    )
    const placed = found.filter((diagnosis) =>
        diagnosis.message.includes('34.20'),
    )
    expect(placed.length).toBe(1)
    expect(placed[0]?.path).toEndWith('/public/Widget.abide')
    expect(found.some((diagnosis) => diagnosis.message.includes('32.39'))).toBe(
        true,
    )
})

// 38.33 — WHAT ONLY THE WHOLE APP CAN REFUSE IS FOUND BESIDE A FILE THAT DID NOT PARSE: the emit runs
// over every file that got that far, so one broken page does not hide an rpc file the emit refuses.
// THE REVERT: skip `emitApp` in `compiled` when a refusal was already kept; 16.67 goes unreported, 0
// findings where 1 is due.
test('a check reports an emit refusal beside a parse refusal — 38.33, 16.67', async () => {
    const found = await checkApp(
        appFixture({
            'index.abide': '<p>home</p>',
            'broken/index.abide':
                '{#component row({ label })}<li>{label}</li>{/component}',
            'media/[id]/getOne.rpc.ts':
                "import { rpc } from '@abide/abide/server'\n\nexport default rpc(() => 1)\n",
        }),
    )
    expect(
        found.filter((diagnosis) => diagnosis.message.includes('16.67')).length,
    ).toBe(1)
    expect(found.some((diagnosis) => diagnosis.message.includes('32.39'))).toBe(
        true,
    )
})

// 38.33 — A TREE THE BUILD'S WALK REFUSES (23.18) is a finding at the file, beside every type error
// the rest of the app has. THE REVERT: hand `appFiles` a throwing `Diagnostics` in `appLayout`; the
// check throws the 23.18 refusal and reports nothing else.
test('a check reports a tree refusal at its file beside the type errors — 38.33, 23.18', async () => {
    const stray = appFixture({
        'index.abide': '<script>\nconst label: string = 5\n</script>\n',
        'media/lib/index.abide': '<p>stray</p>',
    })
    const found = await checkApp(stray)
    const tree = found.filter((diagnosis) =>
        diagnosis.message.includes('23.18'),
    )
    expect(tree.length).toBe(1)
    expect(tree[0]?.path).toEndWith('media/lib/index.abide')
    expect(found.some((diagnosis) => diagnosis.code === 2322)).toBe(true)
})

// 38.33, 34.17 — AN EXPORT IN A `.abide` IS A FINDING AT ITS FILE, not the end of the check: the
// rest of the app is checked around it, as a parse refusal is. THE REVERT: let `session.lints`
// project the files `readSources` already refused; the check throws the 34.17 refusal and reports
// nothing else.
test('a check reports an export in a .abide at its file beside the type errors — 38.33, 34.17', async () => {
    const exporting = appFixture({
        'index.abide': '<script>\nconst label: string = 5\n</script>\n',
        'media/index.abide':
            '<script>\nexport const answer = 42\n</script>\n<p>x</p>',
    })
    let found: Diagnosis[] = []
    let thrown = ''
    try {
        found = await checkApp(exporting)
    } catch (error) {
        thrown = String(error)
    }
    expect(thrown).toBe('')
    const exported = found.filter((diagnosis) =>
        diagnosis.message.includes('34.17'),
    )
    expect(exported.length).toBe(1)
    expect(exported[0]?.path).toEndWith('media/index.abide')
    expect(found.some((diagnosis) => diagnosis.code === 2322)).toBe(true)
})

// 38.33, 34.17 — AND ONE ANOTHER FILE IMPORTS: the import brings the refused component back into the
// app, and it is still the one finding at its file. THE REVERT: project only the app's own files
// (`layout.own`) in `compiled`; the import is read unprojected, `session.lints` projects it, and the
// check throws the 34.17 refusal instead of answering.
test('a check reports an export in an imported .abide at its file — 38.33, 34.17', async () => {
    const imported = appFixture({
        'index.abide':
            "<script>\nimport Card from '#src/lib/Card.abide'\nconst label: string = 5\n</script>\n<Card/>",
        'lib/Card.abide':
            '<script>\nexport const answer = 42\n</script>\n<p>card</p>',
    })
    let found: Diagnosis[] = []
    let thrown = ''
    try {
        found = await checkApp(imported)
    } catch (error) {
        thrown = String(error)
    }
    expect(thrown).toBe('')
    const exported = found.filter((diagnosis) =>
        diagnosis.message.includes('34.17'),
    )
    expect(exported.length).toBe(1)
    expect(exported[0]?.path).toEndWith('lib/Card.abide')
    expect(found.some((diagnosis) => diagnosis.code === 2322)).toBe(true)
})

// 38.33 — WHAT THE WHOLE APP REFUSES IS FOUND AT EACH FILE, every one of them, as a file's own
// refusals are: two handlers under a route parameter neither declares are two findings, one at each.
// THE REVERT: hand `emitApp` no `refuse` in `checkApp`; the first refusal throws, and the check
// reports 1 finding at the app's root where 2 are due at the files.
test('a check reports every rpc file refusal at its own file — 38.33, 16.67', async () => {
    const twice = appFixture({
        'index.abide': '<p>home</p>',
        'media/[id]/getOne.rpc.ts':
            "import { rpc } from '@abide/abide/server'\n\nexport default rpc(() => 1)\n",
        'media/[id]/getTwo.rpc.ts':
            "import { rpc } from '@abide/abide/server'\n\nexport default rpc(() => 2)\n",
    })
    const at: string[] = []
    for (const diagnosis of await checkApp(twice))
        if (diagnosis.message.includes('16.67'))
            at.push(relative(realpathSync(twice), diagnosis.path))
    expect(at.sort()).toEqual([
        'media/[id]/getOne.rpc.ts',
        'media/[id]/getTwo.rpc.ts',
    ])
})

// 38.33, 16.39 — WHAT THE CHECKER'S READ OF A HANDLER REFUSES is a finding at the handler's file,
// each one, beside a refusal of another file: two handlers nesting a `Reactive` and an rpc file
// under a route parameter it does not declare are three findings at three files. THE REVERT: let `declaredExports`
// throw what it refuses; the check reads 1 finding at the app's root where 3 are due at the files.
test("a check reports each 16.39 refusal at its file beside another file's — 38.33, 16.39", async () => {
    const nesting = appFixture({
        'index.abide': '<p>home</p>',
        'lib/user.ts': `import { reactive } from '@abide/abide'

export const user = reactive({ name: 'Ada' })
`,
        'people/getProfile.rpc.ts': `import { rpc } from '@abide/abide/server'
import { user } from '../lib/user.ts'

export default rpc(() => ({ user }))
`,
        'people/getRows.rpc.ts': `import { rpc } from '@abide/abide/server'
import { user } from '../lib/user.ts'

export default rpc(() => [{ user }])
`,
        'media/[id]/getTwo.rpc.ts':
            "import { rpc } from '@abide/abide/server'\n\nexport default rpc(() => 2)\n",
    })
    const at: string[] = []
    for (const diagnosis of await checkApp(nesting))
        if (
            diagnosis.category === 'error' &&
            /16\.(39|67)/.test(diagnosis.message)
        )
            at.push(
                `${relative(realpathSync(nesting), diagnosis.path)} ${diagnosis.message.includes('16.39') ? '16.39' : '16.67'}`,
            )
    expect(at.sort()).toEqual([
        'media/[id]/getTwo.rpc.ts 16.67',
        'people/getProfile.rpc.ts 16.39',
        'people/getRows.rpc.ts 16.39',
    ])
})

// 38.33, 23.22 — A STRAY IN AN ADDRESS DIRECTORY is reported where it stands, by the same walk the
// build refuses it with, and the rest of the app is still checked. THE REVERT: drop the `appFiles`
// call collecting refusals in `checkApp`; the check reports the type error alone and the stray
// goes unfound, 0 findings at `media/notes.md` where 1 is due.
test('a check reports a stray file in an address directory at the file — 38.33, 23.22', async () => {
    const stray = appFixture({
        'index.abide': '<script>\nconst label: string = 5\n</script>\n',
        'media/notes.md': '# notes\n',
    })
    const found = await checkApp(stray)
    const tree = found.filter((diagnosis) =>
        diagnosis.message.includes('23.22'),
    )
    expect(tree.length).toBe(1)
    expect(tree[0]?.path).toEndWith('media/notes.md')
    expect(tree[0]?.message).toContain('lib directory')
    expect(found.some((diagnosis) => diagnosis.code === 2322)).toBe(true)
})

// 16.39 —A `Reactive` NESTED IN WHAT A HANDLER RETURNS is refused, by the handler and the path to
// it; one returned whole is adopted (11.12) and is not — `getUser` is listed first, so a refusal
// of it would be the one read. THE REVERT: skip `unwiredIn` in `declaredExports`; the check reads
// 0 refusals where 1 is due, in each app.
test('a handler returning a Reactive nested in its value is refused by path — 16.39', async () => {
    const refusals = async (name: string, handler: string) => {
        const said: string[] = []
        const app = appFixture({
            'index.abide': '<p>hello</p>',
            'lib/user.ts': `import { reactive } from '@abide/abide'

export const user = reactive({ name: 'Ada' })
`,
            'people/getUser.rpc.ts': `import { rpc } from '@abide/abide/server'
import { user } from '../lib/user.ts'

export default rpc(() => user)
`,
            ...(name === ''
                ? {}
                : {
                      [`people/${name}.rpc.ts`]: `import { rpc } from '@abide/abide/server'
import { user } from '../lib/user.ts'

export default ${handler}
`,
                  }),
        })
        for (const diagnosis of await checkApp(app))
            if (diagnosis.message.includes('16.39'))
                said.push(diagnosis.message)
        return said
    }
    const member = await refusals(
        'getProfile',
        'rpc(() => ({ user, since: 1815 }))',
    )
    expect(member.length).toBe(1)
    expect(member[0]).toContain('people/getProfile.rpc.ts')
    expect(member[0]).toContain('`default` returns a `Reactive` at `.user`')
    const item = await refusals(
        'getRows',
        'rpc(async () => [{ owner: { held: user } }])',
    )
    expect(item.length).toBe(1)
    expect(item[0]).toContain('people/getRows.rpc.ts')
    expect(item[0]).toContain(
        '`default` returns a `Reactive` at `[].owner.held`',
    )
    expect(await refusals('', '')).toEqual([])
    // As deep as `argsSchemaOf` walks and no deeper: seven members down is read, eight is past
    // `DEEPEST`. THE REVERT: `walk.depth > DEEPEST` in `unwiredIn` refuses the eighth, 1
    // where 0 is due.
    const deepest = await refusals(
        'getDeep',
        'rpc(() => ({ a: { b: { c: { d: { e: { f: { g: user } } } } } } }))',
    )
    expect(deepest.length).toBe(1)
    expect(deepest[0]).toContain('at `.a.b.c.d.e.f.g`')
    const past = await refusals(
        'getPast',
        'rpc(() => ({ a: { b: { c: { d: { e: { f: { g: { h: user } } } } } } } }))',
    )
    expect(past).toEqual([])
})

// 16.105 — AN ARRAY OR TUPLE ITEM THAT MAY BE `undefined` IS REFUSED, by the handler and the path to
// it: the wire writes it `null`, so a server render calling in process painted `undefined` where the
// browser's copy hydrates `null`. A member that may be `undefined` is left out by the wire and reads
// back `undefined`, so it is not refused, and nor is `null` written for the item. THE REVERT: drop the
// `undefined` test from the item loop in `unwiredIn`; the check reads 0 refusals where 2 are due.
test('a handler answering an array item that may be undefined is refused by path — 16.105', async () => {
    const app = appFixture({
        'index.abide': '<p>hello</p>',
        'charts/getPoints.rpc.ts': `import { rpc } from '@abide/abide/server'

export default rpc(() => ({ points: [1, undefined, 3] }))
`,
        'charts/getPair.rpc.ts': `import { rpc } from '@abide/abide/server'

export default rpc.POST(({ at }: { at: number }): { pair: [number, string | undefined] } => ({ pair: [at, undefined] }))
`,
        'charts/getKept.rpc.ts': `import { rpc } from '@abide/abide/server'

export default rpc(() => ({ points: [1, null, 3], note: undefined as string | undefined }))
`,
    })
    const said: string[] = []
    for (const diagnosis of await checkApp(app))
        if (diagnosis.message.includes('16.105'))
            said.push(
                `${relative(realpathSync(app), diagnosis.path)} ${/at `([^`]*)`/.exec(diagnosis.message)?.[1]}`,
            )
    expect(said.sort()).toEqual([
        'charts/getPair.rpc.ts .pair[1]',
        'charts/getPoints.rpc.ts .points[]',
    ])
})

// 32.6 — A `bind:` WITH NOTHING BOUND IS NO PROP, to the checker as to the build: both key a tag's
// props by `propKeyOf`. THE REVERT: key a `bind:` whatever it holds in `projectShadow`; the checker
// then holds `""` to `Reactive<string>` (TS2322) beside the build's refusal, two answers to one tag.
test('a bind: with nothing bound is refused, and is no prop to the checker — 32.6', async () => {
    const unbound = appFixture({
        'index.abide': `<script>
import Held from '#src/lib/Held.abide'
</script>
<Held bind:value/>`,
        'lib/Held.abide': HELD,
    })
    const codes: number[] = []
    for (const diagnosis of await checkApp(unbound)) codes.push(diagnosis.code)
    // The build's refusal, and the prop the tag never passed.
    expect(codes).toEqual([0, 2741])
})

// THE SAME WARNINGS FROM THE BUILD, which is what `abide build` and `abide dev` print. THE REVERT:
// hand back `[]` for `warnings` in `compileApp`; this reads 0 where 6 are due.
test('a compile carries the warnings a check reports — 14.14, 32.14', async () => {
    const warnedOnly = appFixture({ 'index.abide': WARNED })
    const compiled = await compileApp(warnedOnly)
    expect(compiled.warnings.length).toBe(6)
    expect(compiled.warnings[0]?.path).toEndWith('index.abide')
})

// A FAILURE WHERE ANY FINDING IS AN ERROR, and a success where they are warnings alone — which is
// what `abide check && abide build` in CI rests on. THE REVERT: return 0 from `check` whatever it
// found; the first spawn exits 0 over four errors.
test('abide check fails on an error and passes on warnings alone — 38.3', async () => {
    const all = await spawned(['bun', BIN, 'check', '--root', app], {
        cwd: app,
    })
    expect(all.exitCode).toBe(1)
    const said = all.stdout
    expect(said).toContain(
        `broken/index.abide:${place(BROKEN, 'toUpperCase').line}:`,
    )
    const warned = await spawned(
        ['bun', BIN, 'check', '--root', app, 'warned'],
        { cwd: app },
    )
    expect(warned.exitCode).toBe(0)
    expect(warned.stdout).toContain('0 errors, 6 warnings')
})

// 38.31 — UNDER `noUnusedLocals`, A FILE IS JUDGED BY WHAT ITS AUTHOR READ. The lowering calls the
// framework's own `raw` where a template wrote `raw(x)`, and a `{#try}` binds the failure whether or
// not its catch arm reads it, so both read as unused in the program checked though neither is in
// the file. THE REVERT: have the checked lowering call `this.use('raw')` again, or drop the `void`
// after the catch binding; each page then carries one unused error it never wrote.
test('an author reading raw in markup and a {#try} with no binding check clean under noUnusedLocals — 38.31', async () => {
    const strict = appFixture({
        'tsconfig.json': JSON.stringify({
            compilerOptions: {
                noUnusedLocals: true,
                noUnusedParameters: true,
                strict: true,
                target: 'esnext',
                module: 'preserve',
                moduleResolution: 'bundler',
                allowImportingTsExtensions: true,
                noEmit: true,
                skipLibCheck: true,
            },
        }),
        'index.abide': `<script>
import { raw } from '@abide/abide'
const html = '<b>x</b>'
</script>

<div>{raw(html)}</div>`,
        'tried/index.abide': '{#try}<p>a</p>{:catch}<p>b</p>{/try}',
        'unused/index.abide': `<script>
import { raw } from '@abide/abide'
</script>

<p>x</p>`,
    })
    const found = (await checkApp(strict)).filter(
        (diagnosis) => diagnosis.category === 'error',
    )
    expect(
        found.map((diagnosis) =>
            relative(realpathSync(strict), diagnosis.path),
        ),
    ).toEqual(['unused/index.abide'])
})

// 38.203, 38.204 — EVERY FILE OF THE APP'S PACKAGE IS CHECKED, its tests, scripts and browser specs as well as
// its `src`: `bun check` runs an app's `check` script in place of `tsc`, so what `abide check` skips
// nothing checks. A package nested inside it is its own check's. THE REVERTS: hand
// `diagnoseSources` `rootsUnder` in place of `packageRoots`; `tests/planted.ts` goes unreported, 0
// findings where 1 is due. Drop the nested-package test in `packageRoots`; `nested/planted.ts` is
// reported too, 2 where 1 is due.
test('a check reports every file of the app’s package, and none of a package nested in it — 38.203, 38.204', async () => {
    const planted = 'export const planted: string = 5\n'
    const root = temporaryModule({
        'package.json': JSON.stringify({ name: 'fixture', type: 'module' }),
        'tsconfig.json': JSON.stringify({
            compilerOptions: {
                strict: true,
                module: 'preserve',
                moduleResolution: 'bundler',
                allowImportingTsExtensions: true,
                noEmit: true,
                types: ['bun'],
            },
            include: ['src', 'tests', 'nested'],
        }),
        'src/index.abide': '<p>home</p>',
        'tests/planted.ts': planted,
        'nested/package.json': JSON.stringify({ name: 'nested' }),
        'nested/planted.ts': planted,
    })
    const found = await checkApp(`${root}/src`)
    expect(
        found.map((diagnosis) => relative(realpathSync(root), diagnosis.path)),
    ).toEqual(['tests/planted.ts'])
})

// 38.206 — AN AUGMENTATION IN A FILE THAT IMPORTS NOTHING REPLACES THE MODULE: every import of
// `@abide/abide` in the app reads as missing, and the checker's own errors point at those imports and
// never at the file that did it. So the file is named, at its `declare module`, and the same
// augmentation under an `import` is not. THE REVERT: drop `replacedModules` from `diagnoseSources`;
// the shadowing file goes unnamed, and only the imports it broke are reported.
test('a declare module of abide in a file importing nothing is named at its line — 38.206', async () => {
    const augment = `declare module '@abide/abide' {
    interface Health {
        database: string
    }
}
`
    const root = temporaryModule({
        'package.json': JSON.stringify({ name: 'fixture', type: 'module' }),
        'tsconfig.json': JSON.stringify({
            compilerOptions: {
                strict: true,
                module: 'preserve',
                moduleResolution: 'bundler',
                allowImportingTsExtensions: true,
                noEmit: true,
                types: ['bun'],
            },
            include: ['src', 'types'],
        }),
        'src/index.abide': '<p>home</p>',
        'types/health.d.ts': augment,
        'types/typed.d.ts': `import '@abide/abide'\n\n${augment}`,
    })
    const found = await checkApp(`${root}/src`)
    const named: string[] = []
    for (const diagnosis of found)
        if (diagnosis.message.includes('38.206'))
            named.push(
                `${relative(realpathSync(root), diagnosis.path)}:${diagnosis.line}`,
            )
    expect(named).toEqual(['types/health.d.ts:1'])
})

// 23.38, 38.33 — AN IMPORT ACROSS A BUILD DIRECTORY IS A CHECK'S FINDING at the importer, as it is a
// build's refusal: the layout both walk is where it is read.
//
// THE REVERT: drop the call from `appLayout`; the check finds nothing at `index.abide`.
test('abide check reports an import across a build directory at the importer — 23.38, 38.33', async () => {
    const app = appFixture({
        'index.abide':
            "<script>\nimport { NAME } from '#src/macos/lib/NAME.ts'\n</script>\n\n<p>{NAME}</p>",
        'macos/lib/NAME.ts': "export const NAME = 'macos'\n",
    })
    const found = (await checkApp(app)).filter((finding) =>
        finding.message.includes('RULEBOOK 23.38'),
    )
    expect(
        found.map((finding) => relative(realpathSync(app), finding.path)),
    ).toEqual(['index.abide'])
})

// A SAVE PARSES THE FILE IT WROTE AND NO OTHER, and what is kept is what was parsed: a compile adds its
// scope tokens to the elements it emits and takes them off again. THE REVERTS: hand `appLayout` no
// `parsed` in `openChecker`; the save parses 3 files where 1 is due. Drop `unmark` from `emitSource`; the
// second compile writes each token twice.
test('a kept checker parses what moved alone, and compiles the rest as it did — 38.4', async () => {
    const app = realpathSync(
        appFixture({
            'index.abide': `<script>
import Card from './lib/Card.abide'
</script>
<Card /><p>home</p>
<style>p { color: red }</style>`,
            'lib/Card.abide': '<b>card</b><style>b { color: red }</style>',
            'about.abide': '<p>about</p>',
        }),
    )
    const checker = await openChecker(app)
    const parsed = spyOn(parseAbideModule, 'parseAbide')
    try {
        const { files } = await compileApp(app, checker, 'web')
        parsed.mockClear()
        checker.saw(`${app}/about.abide`)
        checker.current()
        const again = await compileApp(app, checker, 'web')
        expect(parsed).toHaveBeenCalledTimes(1)
        expect(again.files).toEqual(files)
    } finally {
        parsed.mockRestore()
        await checker.close()
    }
})
