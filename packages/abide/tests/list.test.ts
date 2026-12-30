// `{#for}` — 32.13, and the first place `nodesMoved` means anything.
//
// TWO CASES, AND THEY ARE DIFFERENT CASES. A two-row swap tells a minimal keyed reconcile from a
// rebuild: both put the right text on screen and only the counts differ. A full REVERSE cannot
// price anything — every row moves either way — but it is what catches a transposition that
// corrupts the middle, which the swap is blind to. CLAUDE.md asks for both and they are both here.

import { afterAll, expect, test } from 'bun:test'
import { AsyncLocalStorage } from 'node:async_hooks' // bun implements AsyncLocalStorage and has no context-carrying api of its own

import { measure } from '@abide/harness/abide'

import type { FollowedHandler } from '#server/mountHandlers.ts'
import { flushSync, reactive } from '#shared'
import { REGION_CLOSE, REGION_OPEN } from '#shared/ANCHORS.ts'
import { List, updateList } from '#ui/List.ts'
import { noUpdate, replaceRow, type Row } from '#ui/rows.ts'
import { EMPTY_SCOPE, Scope } from '#ui/Scope.ts'

import { click } from './click.ts'
import { removeTemporaryModules } from './temporaryModule.ts'
import {
    clientOf,
    closeTyped,
    mountPage,
    refusal,
    renderPage,
} from './typed.ts'
import { warningsWhile } from './warningsWhile.ts'

afterAll(closeTyped)

afterAll(removeTemporaryModules)

const PAGE = `<script>
import { reactive } from '@abide/abide'

let rows = reactive([
    { id: 'ada', name: 'Ada Lovelace' },
    { id: 'grace', name: 'Grace Hopper' },
    { id: 'katherine', name: 'Katherine Johnson' },
    { id: 'dorothy', name: 'Dorothy Vaughan' },
])

function swapTop() {
    const [first, second, ...rest] = rows
    rows = [second, first, ...rest]
}

function reverse() {
    rows = [...rows].reverse()
}
</script>

<ul id="list">{#for row of rows key row.id}<li data-id={row.id}>{row.name}</li>{/for}</ul>
<button id="swap" onclick={swapTop}>swap</button>
<button id="reverse" onclick={reverse}>reverse</button>`

const order = (): string[] =>
    [...document.querySelectorAll('#list li')].map(
        (node) => (node as HTMLElement).getAttribute('data-id') ?? '',
    )

test('the server renders every row, and the list carries no per-row marker', async () => {
    const { html } = await mountPage(PAGE)
    expect(order()).toEqual(['ada', 'grace', 'katherine', 'dorothy'])
    // Two anchors for the region and two for the page (41.9), and nothing per row: a row IS its
    // element, so there is nothing to add to tell rows apart.
    expect((html.match(/<!--/g) ?? []).length).toBe(4)
    expect(html).not.toContain('data-a')
})

// THE COST CASE. A swap of two rows moves ONE node in a minimal keyed reconcile — the second row
// is put before the first and everything else is already where it belongs.
//
// THE REVERT: append every surviving row in order before the closing anchor
// (`parent.insertBefore(existing.node, region.close)`). The resulting ORDER is identical and
// every other test in this file still passes; this one reports 4 elements moved where 1 is due.
// Dropping the cursor check instead is NOT the revert — it breaks the order and fails all four,
// which measures nothing about the mechanism.
test('a two-row swap moves one node', async () => {
    await mountPage(PAGE)
    const before = document.querySelectorAll('#list li')[2] as HTMLElement

    const work = measure(() => {
        click('#swap')
    })

    expect(order()).toEqual(['grace', 'ada', 'katherine', 'dorothy'])
    expect(work.nodesCreated).toBe(0)
    expect(work.elementsMoved).toBe(1)
    // The rows that did not move are the SAME nodes, which is what a rebuild cannot say.
    expect(document.querySelectorAll('#list li')[2]).toBe(before)
})

// 32.32 OVER A CHANNEL — AN ARRAY APPENDED TO AND TRIMMED FROM THE FRONT, keyed by the `key` the value
// declares, makes one row for the message that arrived and keeps every other. Keyed by position, the
// same patch shifts every row's item and the whole list is made again.
//
// THE REVERT: hand back `positional` from `rowKeyOf` whatever the value declares; 100 nodes are
// made where 2 are due.
test('a message at the cap makes one row where the value declares by — 32.32', async () => {
    await mountPage(`<script>
import { reactive } from '@abide/abide'

const turns: { id: number; text: string }[] = []
for (let id = 1; id <= 50; id += 1) turns.push({ id, text: \`message \${id}\` })
let room = reactive(turns, { key: 'id' })

function arrive() {
    room.patch((list) => {
        list.push({ id: 51, text: 'message 51' })
        if (list.length > 50) list.shift()
    })
}
</script>

<ul id="room">{#for turn of room}<li>{turn.text}</li>{/for}</ul>
<button id="arrive" onclick={arrive}>arrive</button>`)
    const work = measure(() => {
        click('#arrive')
    })
    const rows = [...document.querySelectorAll('#room li')]
    expect([
        rows.length,
        rows[0]?.textContent,
        rows.at(-1)?.textContent,
    ]).toEqual([50, 'message 2', 'message 51'])
    expect(`nodes made: ${work.nodesCreated}`).toBe('nodes made: 2')
})

// THE CORRECTNESS CASE. A full reverse prices nothing — every row moves either way — and it is
// the one that catches a reconcile that transposes correctly at the ends and corrupts the middle,
// which the swap above is blind to.
test('a full reverse puts every row in the right place', async () => {
    await mountPage(PAGE)
    const nodes = new Map(
        [...document.querySelectorAll('#list li')].map((node) => [
            (node as HTMLElement).getAttribute('data-id'),
            node,
        ]),
    )

    click('#reverse')

    expect(order()).toEqual(['dorothy', 'katherine', 'grace', 'ada'])
    // Every row is the node it was. A reconcile that rebuilt would pass the order check above and
    // fail this one.
    for (const [id, node] of nodes)
        expect(document.querySelector(`#list li[data-id="${id}"]`)).toBe(node)
})

test('the rows survive a swap with their bindings', async () => {
    await mountPage(PAGE)
    click('#swap')
    click('#reverse')
    expect(order()).toEqual(['dorothy', 'katherine', 'ada', 'grace'])
    expect(
        (document.querySelector('#list li') as HTMLElement).textContent,
    ).toBe('Dorothy Vaughan')
})

// A BODY WITH SEVERAL TOP-LEVEL NODES. `<dl><dt>..</dt><dd>..</dd></dl>` is ordinary HTML and the
// row has no single node that IS it — counting elements between the region's anchors finds four
// rows in a list of two, which is how this was found: the server rendered correctly and the
// client threw `undefined is not an object (evaluating '__row.id')` at mount.
//
// It gets ONE anchor per ROW, which is ~2.5 bytes gzipped a row — not the per-SLOT marker
// `benchGrid.ts` measured doubling a page. A single-element row still carries nothing.
const PAIRS = `<script>
import { reactive } from '@abide/abide'

let rows = reactive([
    { id: 'a', k: 'Ada', v: '1815' },
    { id: 'b', k: 'Grace', v: '1906' },
    { id: 'c', k: 'Katherine', v: '1918' },
])

function reverse() {
    rows = [...rows].reverse()
}
</script>

<dl id="pairs">{#for row of rows key row.id}<dt>{row.k}</dt><dd>{row.v}</dd>{/for}</dl>
<button id="rev" onclick={reverse}>reverse</button>`

const pairText = (): string[] =>
    [...document.querySelectorAll('#pairs > *')].map(
        (node) => node.textContent ?? '',
    )

test('a row with several top-level nodes mounts and reorders whole', async () => {
    const { html } = await mountPage(PAIRS)
    // One anchor a row, plus the region's two. A single-element row would have only the two.
    expect((html.match(/<!--r-->/g) ?? []).length).toBe(3)
    expect(pairText()).toEqual([
        'Ada',
        '1815',
        'Grace',
        '1906',
        'Katherine',
        '1918',
    ])

    const first = document.querySelector('#pairs dt') as HTMLElement
    click('#rev')

    // BOTH nodes of each row moved, and together: a `<dd>` left behind its `<dt>` is the failure
    // this shape has that a single-element row cannot.
    expect(pairText()).toEqual([
        'Katherine',
        '1918',
        'Grace',
        '1906',
        'Ada',
        '1815',
    ])
    // And they are the same nodes — reordered, not rebuilt.
    expect(document.querySelectorAll('#pairs dt')[2]).toBe(first)
})

// THE REVERT: emit no row anchor and count elements instead (`isSingleRooted` returning true
// always). `rowsIn` then finds 6 rows in a list of 3, and the mount throws
// `undefined is not an object` on the fourth — which is what this did before it was built.
test('a single-element row still carries no anchor', async () => {
    const { html } = await mountPage(PAGE)
    expect(html).not.toContain('<!--r-->')
    // The list's pair and the page's.
    expect((html.match(/<!--/g) ?? []).length).toBe(4)
})

// A ROW'S BINDINGS ARE FOUND FROM THE ROW'S NODES — the array the reconcile hands back, whose
// entries are the row's top-level nodes. Starting the walk INSIDE the row element instead walks
// one level too deep.
//
// THE REVERT: start a row's walk at `__row.node?.firstChild` (and a multi-rooted one a node late)
// in `emitComponent`'s `{#for}` arm. Every binding below the row's first child then lands a level
// off, and this reports the wrong counts with NOTHING warned — no kind check fires, because what
// the walk lands on is still the kind it expected. Green before, because no fixture bound
// anything below a row's first child.
const NESTED = `<script>
import { reactive } from '@abide/abide'

let rows = reactive(['a', 'b'])
let count = reactive(0)

function bump() {
    count = count + 1
}
</script>

<ul id="deep">{#for row of rows}<li><b>{count}</b></li>{/for}</ul>
<dl id="pair">{#for row of rows}<dt>k</dt><dd>{count}</dd>{/for}</dl>
<button id="bump" onclick={bump}>bump</button>`

test('a binding below a row’s first child is reached, in both row shapes', async () => {
    const { mount } = await renderPage(NESTED)
    mount()

    click('#bump')

    expect(
        [...document.querySelectorAll('#deep b')].map(
            (node) => node.textContent,
        ),
    ).toEqual(['1', '1'])
    expect(
        [...document.querySelectorAll('#pair dd')].map(
            (node) => node.textContent,
        ),
    ).toEqual(['1', '1'])
})

// A ROW THAT LEFT STOPS READING. Its scope is what the reconcile stops, and it is empty unless the
// row's bindings went through it — so this is a WAKE-UP count and not a value: the value on screen
// is right either way.
//
// THE REVERT: open a row's bindings with `watchEffect` rather than through `__scope.watch`. The
// three rows below drop to one and `bindingRuns` reads 3 instead of 1, forever, because the two
// that left still wake on every write and write into nodes no longer in the document.
const LEAVING = `<script>
import { reactive } from '@abide/abide'

let rows = reactive([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
let count = reactive(0)

function drop() {
    rows = [rows[0]]
}

function bump() {
    count = count + 1
}
</script>

<ul id="leaving">{#for row of rows key row.id}<li>{count}</li>{/for}</ul>
<button id="drop" onclick={drop}>drop</button>
<button id="empty" onclick={() => { rows = [] }}>empty</button>
<button id="tick" onclick={bump}>tick</button>`

test('a row that left stops reading', async () => {
    const { mount } = await renderPage(LEAVING)
    mount()

    const three = measure(() => {
        click('#tick')
    })
    expect(three.bindingRuns).toBe(3)

    click('#drop')
    expect(document.querySelectorAll('#leaving li').length).toBe(1)

    const one = measure(() => {
        click('#tick')
    })
    expect(one.bindingRuns).toBe(1)
})

// THE ROW BINDS ITS OWN NAME rather than the emitted markup being rewritten by a regex over the
// item. THE REVERT: `replaceAll(new RegExp('\\b' + item + '\\b', 'g'), '__row')` over the emitted
// expression. The static text below is a JSON string in that expression, so a row the CLIENT makes
// renders `__row profile` where the SERVER wrote `user profile` — and `{#for [a, b] of pairs}`
// throws `Invalid regular expression` out of the compiler itself.
test('the loop variable is a parameter, not a rewrite of emitted text', async () => {
    const client = await clientOf(
        '<script>let rows = reactive([])</script>{#for user of rows}<p>user profile</p>{/for}',
        ['rows'],
    )
    expect(client).toContain('"user profile"')
    expect(client).not.toContain('__row profile')

    expect(
        await refusal(
            clientOf(
                '<script>let rows = reactive([])</script>{#for [a, b] of rows}<p>{a}</p>{/for}',
                ['rows'],
            ),
        ),
    ).toBe('')
})

// A KEY THAT SURVIVES AND A VALUE THAT DOES NOT — the branch every permuting case above is blind
// to, since they keep every row object. A REFETCH reaches it: the same ids come back under new
// objects, so the key says "already here" and the value says "different" — and 32.67 keeps the
// row and writes the new object into it.
//
// THE REVERT, run: drop and remake a kept key whose value changed. The text is right either way;
// this reports 0 of 4 rows kept where 4 are due.
const REFETCH = `<script>
import { reactive } from '@abide/abide'

let rows = reactive([
    { id: 'ada', name: 'Ada Lovelace' },
    { id: 'grace', name: 'Grace Hopper' },
    { id: 'katherine', name: 'Katherine Johnson' },
    { id: 'dorothy', name: 'Dorothy Vaughan' },
])

function refetch() {
    rows = rows.map((row) => ({ id: row.id, name: row.name.toUpperCase() }))
}

function replaceMiddle() {
    rows = rows.map((row, at) => at === 1 || at === 2 ? { id: row.id, name: row.name + '!' } : row)
}
</script>

<ul id="refetched">{#for row of rows key row.id}<li data-id={row.id}>{row.name}</li>{/for}</ul>
<button id="refetch" onclick={refetch}>refetch</button>
<button id="middle" onclick={replaceMiddle}>middle</button>`

const refetched = (): string[] =>
    [...document.querySelectorAll('#refetched li')].map(
        (node) => node.textContent ?? '',
    )

test('a refetch that keeps every key and replaces every value keeps every row — 32.67', async () => {
    await mountPage(REFETCH)
    const before = [...document.querySelectorAll('#refetched li')]
    expect(refetched()).toEqual([
        'Ada Lovelace',
        'Grace Hopper',
        'Katherine Johnson',
        'Dorothy Vaughan',
    ])
    click('#refetch')

    expect(refetched()).toEqual([
        'ADA LOVELACE',
        'GRACE HOPPER',
        'KATHERINE JOHNSON',
        'DOROTHY VAUGHAN',
    ])
    const after = [...document.querySelectorAll('#refetched li')]
    const kept = before.filter((node, at) => node === after[at]).length
    expect(`${kept} of 4 rows kept`).toBe('4 of 4 rows kept')
})

// AND THE ROWS AROUND A REPLACED VALUE ARE NOT TOUCHED: this replaces two of four and asks whether
// the other two are the same nodes.
test('a row given a new value between two that survive keeps its neighbors', async () => {
    await mountPage(REFETCH)
    const first = document.querySelectorAll('#refetched li')[0] as HTMLElement
    const last = document.querySelectorAll('#refetched li')[3] as HTMLElement

    click('#middle')

    expect(refetched()).toEqual([
        'Ada Lovelace',
        'Grace Hopper!',
        'Katherine Johnson!',
        'Dorothy Vaughan',
    ])
    expect(document.querySelectorAll('#refetched li')[0]).toBe(first)
    expect(document.querySelectorAll('#refetched li')[3]).toBe(last)
})

// 32.67 — A KEPT KEY KEEPS ITS ROW when the value under it is a NEW OBJECT, which is what an
// immutable update makes: `rows.map((row) => row.id === id ? { ...row, name } : row)`. The row's
// item is a cell the new object is written into, so its bindings update the nodes already there —
// and the focus, selection and open `<details>` that live in those nodes stay.
//
// THE REVERT, run: drop a kept key whose value changed and make it again, as `reconcile` did. The
// text still updates — which is why the refetch cases above stayed green — while the `<li>` and the
// focused `<input>` are new nodes, and focus falls to the body.
const EDITED = `<script>
import { reactive } from '@abide/abide'

let rows = reactive([
    { id: 'ada', name: 'Ada Lovelace' },
    { id: 'grace', name: 'Grace Hopper' },
    { id: 'katherine', name: 'Katherine Johnson' },
])

function rename() {
    rows = rows.map((row) => row.id === 'grace' ? { ...row, name: 'Grace Brewster Hopper' } : row)
}
</script>

<ul id="list">{#for row of rows key row.id}<li data-id={row.id}><input id={'edit-' + row.id} />{row.name}</li>{/for}</ul>
<button id="rename" onclick={rename}>rename</button>`

test('a kept key over a new object keeps its row, its text updated and its focus held — 32.67, 14.5', async () => {
    await mountPage(EDITED)
    const row = document.querySelector('#list li[data-id="grace"]') as Element
    const input = document.querySelector('#edit-grace') as HTMLInputElement
    input.focus()
    expect(document.activeElement).toBe(input)

    click('#rename')

    expect(textOf('grace')).toBe('Grace Brewster Hopper')
    expect(document.querySelector('#list li[data-id="grace"]')).toBe(row)
    expect(document.activeElement).toBe(input)
})

// A ROW IS WRITTEN WHOLE BEFORE IT IS INSERTED. A slot reading the item alone is the row's `make`'s
// to write, and its `update`'s to write again (32.67): bound instead, it was written by a binding's
// first run AFTER the row was in the document — four records a row where one is due, on every row
// a list ever made, to speed up the one edit that rewrites a row's item.
//
// THE REVERT, run: count every read of a row's item as live in `Lowering.isLive`, which is what
// this lane first shipped. Each row is then inserted with an empty text node, which is appended and
// written, and its attribute written — 12 records for 3 rows where 3 are due.
test('a row reading its item is written before it is inserted — 32.67', async () => {
    await mountPage(
        EDITED.replace("<input id={'edit-' + row.id} />", '').replace(
            '<button id="rename"',
            `<button id="grow" onclick={() => { rows = [...rows, { id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }] }}>grow</button>
<button id="rename"`,
        ),
    )
    const list = document.querySelector('#list') as Element
    const observer = new MutationObserver(() => {})
    observer.observe(list, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
    })
    click('#grow')
    const records = observer.takeRecords().length
    observer.disconnect()
    expect(textOf('b')).toBe('B')
    expect(`${records} records for 3 rows`).toBe('3 records for 3 rows')
})

// WHAT ITS `update` DOES NOT REACH READS THE ROW'S CELL: a region of the row and a binding over the
// item and something else follow the new value too, and a listener reads the value standing when
// it runs.
//
// THE REVERT, run: drop `moveItem` from `updateRow`. The text the `update` writes still moves, and
// the listener reads the record; the `{#if}` keeps its arm and the class its old value.
test("a kept row's regions, mixed bindings and listeners take the new value — 32.67", async () => {
    await mountPage(`<script>
import { reactive } from '@abide/abide'

let rows = reactive([{ id: 'a', name: 'Ada', done: false }])
let selected = reactive('')
let heard = reactive('')

function finish() {
    rows = rows.map((row) => ({ ...row, name: 'Ada L.', done: true }))
    selected = 'a'
}
</script>

<ul id="list">{#for row of rows key row.id}<li data-id={row.id} class:on={selected === row.id && row.done} onclick={() => { heard = row.name }}>{row.name}{#if row.done}<b>done</b>{/if}</li>{/for}</ul>
<p id="heard">{heard}</p>
<button id="finish" onclick={finish}>finish</button>`)
    const row = document.querySelector('#list li') as HTMLElement
    click('#finish')
    row.click()
    flushSync()
    expect(document.querySelector('#list li')).toBe(row)
    expect([
        row.textContent,
        row.classList.contains('on'),
        document.querySelector('#heard')?.textContent,
    ]).toEqual(['Ada L.done', true, 'Ada L.'])
})

// A BOUND SLOT OF A KEPT ROW IS ITS BINDING'S ALONE. A run that reads the item beside something
// else is kept written by a watch, and the new item reaches it by rerunning that watch (through the
// row's cell, made on the row's first new item — `updateRow`) — so the node
// the run stands as (a text node, or a `raw` value's anchored markup, 32.26) and what the run reads
// are each held in one place. Written by the row's `update` as well, the update swapped the run's
// node out from under the watch, and the watch's next write landed on a detached one.
//
// THE REVERT, run: let `rowUpdate` write a run its mount watches, as the keyed lane shipped. Each
// row's watch is left holding the node a flip detached, throws "this text run is not in a
// document" on its next write and is stopped, and the rows fall a step behind from there.
const FLIPPED = `<script>
import { reactive, raw } from '@abide/abide'

let rows = reactive([{ id: 'a', html: '', text: 'plain' }])
let suffix = reactive('!')

function toMarkup() { rows = rows.map((row) => ({ ...row, html: '<b>' + row.id + '</b>' })) }
function toText() { rows = rows.map((row) => ({ ...row, html: '' })) }
function add() { rows = [...rows, { id: 'b', html: '', text: 'made' }] }
</script>

<ul id="list">{#for row of rows key row.id}<li data-id={row.id}>{row.html ? raw(row.html) : row.text}{suffix}</li>{/for}</ul>
<button id="markup" onclick={toMarkup}>markup</button>
<button id="text" onclick={toText}>text</button>
<button id="add" onclick={add}>add</button>
<button id="suffix" onclick={() => { suffix = suffix + '!' }}>suffix</button>`

test('a kept row flipping a run between raw markup and text keeps writing the run it holds — 32.67, 32.26', async () => {
    await mountPage(FLIPPED)
    const shown = (): string =>
        [...document.querySelectorAll('#list li')]
            .map((row) =>
                (row.textContent ?? '').concat(
                    row.querySelector('b') === null ? '' : ' (b)',
                ),
            )
            .join(' | ')
    const steps: string[] = [shown()]
    // The painted row first, then a row the browser made, each through both shapes and a write to
    // the other value it reads between every flip.
    for (const id of [
        'markup',
        'suffix',
        'text',
        'suffix',
        'add',
        'markup',
        'suffix',
        'text',
        'suffix',
    ]) {
        click(`#${id}`)
        steps.push(shown())
    }
    expect(steps).toEqual([
        'plain!',
        'a! (b)',
        'a!! (b)',
        'plain!!',
        'plain!!!',
        'plain!!! | made!!!',
        'a!!! (b) | b!!! (b)',
        'a!!!! (b) | b!!!! (b)',
        'plain!!!! | made!!!!',
        'plain!!!!! | made!!!!!',
    ])
})

// WHAT A BOUND SLOT READS FOLLOWS THE NEW ITEM. A slot that reads another value only for some items
// reads it once the item it is handed does — the watch reruns, so it subscribes to what this item
// makes it read.
//
// THE REVERT, run: the keyed lane's code — a bound slot reading the item off the row's record, and
// the row's `update` writing it. The update writes the new item's value once, outside the watch,
// which never subscribed to `other`: both slots keep `one` after `other` moves. Dropping
// `rerunItems` from `updateRow` reports the same, the watches never reading the cell made there.
test('a kept row subscribes to what its new item makes a slot read — 32.67', async () => {
    await mountPage(`<script>
import { reactive } from '@abide/abide'

let rows = reactive([{ id: 'a', follows: false, text: 'own' }])
let other = reactive('one')
</script>

<ul id="list">{#for row of rows key row.id}<li title={row.follows ? other : row.text}>{row.follows ? other : row.text}</li>{/for}</ul>
<button id="follow" onclick={() => { rows = rows.map((row) => ({ ...row, follows: true })) }}>follow</button>
<button id="other" onclick={() => { other = 'two' }}>other</button>`)
    const row = document.querySelector('#list li') as HTMLElement
    click('#follow')
    click('#other')
    expect(document.querySelector('#list li')).toBe(row)
    expect([row.textContent, row.title]).toEqual(['two', 'two'])
})

// A ROW THAT NEVER TAKES A NEW ITEM ALLOCATES NO CELL FOR IT. Its bindings over the item and
// something else read the item off the row's record (`itemOf`), and the cell is made on the row's
// first new item (`updateRow`) — the select-row shape, `class={row.id === selected ? … : …}`, on
// every row of most lists. A count of cells, not a value: a row holding one renders the same.
//
// THE REVERT, run: read a binding's item through the row's cell in `Lowering.itemRead` (drop its
// `binding` arm), which is what the first cut of this fix shipped. Every row then holds a cell from
// its mount — `4 of 4 rows hold a cell` where 0 are due, and 4 where 1 is after one row moves.
test('a row with a bound slot over its item makes its cell on its first new item, not before — 32.67', async () => {
    const { scope } = await mountPage(`<script>
import { reactive } from '@abide/abide'

let rows = reactive([{ id: 'a', label: 'A' }])
let selected = reactive('b')
</script>

<ul id="list">{#for row of rows key row.id}<li class={row.id === selected ? 'danger' : ''}>{row.label}{row.id === selected ? '*' : ''}</li>{/for}</ul>
<button id="grow" onclick={() => { rows = [...rows, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }, { id: 'd', label: 'D' }] }}>grow</button>
<button id="relabel" onclick={() => { rows = rows.map((row) => row.id === 'c' ? { ...row, id: 'c', label: 'C!' } : row) }}>relabel</button>
<button id="select" onclick={() => { selected = 'c' }}>select</button>`)
    const list = (scope.children ?? []).find(
        (child) => child instanceof List,
    ) as List
    const cells = (): string =>
        `${list.rows.filter((row) => row.item !== null).length} of ${list.rows.length} rows hold a cell`
    click('#grow')
    expect(cells()).toBe('0 of 4 rows hold a cell')
    click('#relabel')
    click('#select')
    expect(cells()).toBe('1 of 4 rows hold a cell')
    expect(
        [...document.querySelectorAll('#list li')].map(
            (row) => `${row.className}:${row.textContent}`,
        ),
    ).toEqual([':A', ':B', 'danger:C!*', ':D'])
})

// A PATTERN'S NAMES ARE EACH READ THROUGH THE ROW'S CELL, so a destructured row takes a new value
// in place as a named one does.
test('a destructured row takes a new value in place — 32.67', async () => {
    await mountPage(
        EDITED.replace(
            "{#for row of rows key row.id}<li data-id={row.id}><input id={'edit-' + row.id} />{row.name}</li>{/for}",
            '{#for { id, name } of rows key id}<li data-id={id}>{name}</li>{/for}',
        ),
    )
    expect(document.querySelector('#list input')).toBeNull()
    const row = document.querySelector('#list li[data-id="grace"]') as Element
    const work = measure(() => {
        click('#rename')
    })
    expect(textOf('grace')).toBe('Grace Brewster Hopper')
    expect(document.querySelector('#list li[data-id="grace"]')).toBe(row)
    expect(work.nodesCreated).toBe(0)
})

// 32.116 — A ROW'S ITEM IS BOUND AS A `for…of` BINDS ONE: an object pattern renamed, defaulted and
// nested, and an array pattern, each name in scope in the body and the key — rendered by the server
// and then mounted over by the client. THE REVERT: take the head's first comma at any depth in
// `forSeparators`; the item is then `{ row: { label }`, which the emitters write into a parameter
// list, and the module fails to parse — `Expected ")" but found "for"`.
test('a row item is a destructuring pattern, as a for…of binds one — 32.116', async () => {
    const { html, mount } = await renderPage(`<script>
import { reactive } from '@abide/abide'

let bars = reactive([{ row: { label: 'a' }, gauge: 1 }, { row: { label: 'b' } }])
let pairs = reactive([['x', 2]])
</script>
<ul id="bars">{#for { row: { label }, gauge = 0 }, at of bars key label}<li data-key={label}>{at}:{label}={gauge}</li>{/for}</ul>
<ul id="pairs">{#for [name, count] of pairs key name}<li>{name}*{count}</li>{/for}</ul>`)
    expect(html).toContain('>0:a=1</li>')
    expect(html).toContain('>1:b=0</li>')
    expect(html).toContain('>x*2</li>')
    mount()
    expect(
        [...document.querySelectorAll('#bars li, #pairs li')].map(
            (row) => row.textContent,
        ),
    ).toEqual(['0:a=1', '1:b=0', 'x*2'])
})

// THE WORK, against the hand-written arm: the same edit by hand writes one text node's `data` and
// touches nothing else. THE REVERT above reports 3 nodes created and 3 moved where the vanilla arm creates and moves 0.
test('a kept key over a new object creates and moves no node, as the vanilla arm does — 32.67', async () => {
    document.body.innerHTML =
        '<ul id="vanilla"><li><input>Grace Hopper</li></ul>'
    const text = (document.querySelector('#vanilla li') as Element)
        .lastChild as Text
    const vanilla = measure(() => {
        text.data = 'Grace Brewster Hopper'
    })

    await mountPage(EDITED)
    const work = measure(() => {
        click('#rename')
    })

    const counted = (of: typeof work): string =>
        `${of.nodesCreated} created, ${of.elementsMoved} moved, ${of.dataWrites} text written`
    expect(counted(work)).toBe(counted(vanilla))
    expect(counted(work)).toBe('0 created, 0 moved, 1 text written')
})

// A ROW THAT DID NOT CHANGE IS NOT WRITTEN, and NaN is the value that made `===` say otherwise:
// `NaN === NaN` is false, so the row never matched itself. This is a WORK assertion and it has to
// be — the text on screen is `NaN` before and after either way, which is why no case above sees it.
//
// THE REVERT, run: compare with `existing.data !== value`. The row is kept either way (32.67), but
// the NaN row is rewritten on every reconcile for a value that never moved — 1 slot write where 0
// are due.
const NUMBERS = `<script>
import { reactive } from '@abide/abide'

let nums = reactive([1, Number.NaN, 3])

function append() {
    nums = [...nums, 4]
}
</script>

<ul id="nums">{#for n of nums}<li>{n}</li>{/for}</ul>
<button id="append" onclick={append}>append</button>`

test('a row whose value is NaN is not remade or rewritten', async () => {
    const { mount } = await renderPage(NUMBERS)
    mount()

    const before = [...document.querySelectorAll('#nums li')]
    const work = measure(() => {
        click('#append')
    })
    const after = [...document.querySelectorAll('#nums li')]

    expect(after.map((node) => node.textContent)).toEqual([
        '1',
        'NaN',
        '3',
        '4',
    ])
    expect(before.map((node, at) => node === after[at])).toEqual([
        true,
        true,
        true,
    ])
    // The list's own rerun, and no write for the NaN row.
    expect(`${work.wakes} wakes, ${work.bindingRuns} slot writes`).toBe(
        '1 wakes, 0 slot writes',
    )
})

// 32.15 — `{#for}` OVER AN ASYNC ITERABLE RENDERS EACH ITEM AS IT ARRIVES AND APPENDS RATHER THAN
// RECONCILING, and 41.3 is the server's half: the render is not held for an unfinished stream, so
// the region goes out empty and the client fills it.
//
// THE REVERT, IN TWO PLACES. Drop the `Symbol.asyncIterator` guard in `emitComponent`'s `{#for}`
// and the server render throws `__list is not iterable` — a page that does not render at all where
// an empty region is due. Put `lsN_list` back to a bare `[...__l]` and `mount` throws the same
// TypeError, which `warnMismatch` does not answer, so the whole page's bindings go with it: 0 rows
// where 3 are due, from a page that server-rendered fine.
const ASYNC_PAGE = `<script>
async function* ticks() {
    yield 'first'
    yield 'second'
    yield 'third'
}

const arriving = ticks()
</script>

<ul id="stream">{#for row of arriving}<li>{row}</li>{/for}</ul>`

test('a for over an async iterable appends each item as it arrives', async () => {
    const { html, mount } = await renderPage(ASYNC_PAGE)

    // 41.3 — NOTHING INLINE, and the anchors are still there for the client to fill between.
    expect(html).toContain('<ul id="stream"><!--[--><!--]--></ul>')
    expect(html).not.toContain('<li>')

    mount()

    // The pump is microtasks; one macrotask turn drains every one of them.
    await Bun.sleep(0)

    expect(
        [...document.querySelectorAll('#stream li')].map(
            (node) => node.textContent,
        ),
    ).toEqual(['first', 'second', 'third'])
})

// 41.14, 41.15 — A REPEATED `key` KEY. Two tasks sharing a status is the ordinary way to reach one,
// and the map a reconcile holds its rows in cannot hold two under one key. The row it shadowed was
// unreachable from every one of the three places the reconcile cleans up through, so it was never
// stopped and its nodes were never removed: the list grew by one on EVERY reconcile and a watch
// nothing owned kept writing into nodes standing outside it. The screen was right the whole time —
// the extra row renders the value it always did — which is why this is a count and not a value.
//
// THE REVERT: `for (const row of current) held.set(row.key, row)`, with the shadow block and the
// warning taken out. The MOUNT alone reports 4 `<li>` where 3 are due — `first`, `second`,
// `third`, `first` — then 5 after one write and 6 after two, which is the growth stated as a
// count. `bindingRuns` reports 7 where 3 are due and the warning count reports 0 where 1 is.
const REPEATED = `<script>
import { reactive } from '@abide/abide'

let tasks = reactive([
    { id: 'a', status: 'done', label: 'first' },
    { id: 'b', status: 'done', label: 'second' },
    { id: 'c', status: 'open', label: 'third' },
])
let tick = reactive(0)

function touch() {
    tasks = [...tasks]
}

function bump() {
    tick = tick + 1
}
</script>

<ul id="repeated">{#for task of tasks key task.status}<li>{task.label} {tick}</li>{/for}</ul>
<button id="touch" onclick={touch}>touch</button>
<button id="bump" onclick={bump}>bump</button>`

test('a repeated {#for} key keeps the last row, drops what it shadows, and warns once', async () => {
    const { mount } = await renderPage(REPEATED)

    // Only the reconcile's own lines, and only while the clicks below run — `console.warn` is the
    // stand-in for `log.named` everywhere in this seam, so the channel is what tells them apart.
    const hydrate = warningsWhile(() => {
        mount()

        const rows = (): string[] =>
            [...document.querySelectorAll('#repeated li')].map(
                (node) => (node.textContent ?? '').split(' ')[0] ?? '',
            )
        expect(rows()).toEqual(['first', 'second', 'third'])

        // One reconcile. The shadowed row is stopped and removed rather than left standing, so the
        // list is the length the subject is — and stays it on the second write.
        click('#touch')
        expect(rows()).toEqual(['first', 'second', 'third'])
        click('#touch')
        expect(rows()).toEqual(['first', 'second', 'third'])

        // THE WAKE-UP COUNT, which is the half no output can show: a row nothing stopped wakes on
        // every write for the life of the page and writes into nodes outside the region.
        const woke = measure(() => {
            click('#bump')
        })
        expect(woke.bindingRuns).toBe(3)
    }, 'abide:hydrate')

    // 41.15 — ONCE FOR THE BLOCK. The key repeats on every reconcile the region ever runs, and
    // three writes have now gone through it.
    expect(hydrate).toHaveLength(1)
    expect(hydrate[0]).toContain(
        'abide: a {#for} key is repeated in this list, so the last row under it is the one kept and the rows it shadows are dropped. RULEBOOK 41.14.',
    )
})

// A RERUN IS NOT A NEW SOURCE. The subject expression is read inside a watch, so any OTHER
// reactive it touches reruns it with the SAME iterable — and the append stopped every row,
// removed every node and started a second pump over an async generator already run to completion.
// The list went permanently blank with nothing said about it.
//
// THE REVERT: drop the `list.pumping === source` return in `List.ts`. This reports `['a']` after the rerun where `['a','b']` is due, and `['a']` at the end
// where `['a','b','c']` is.
test('a second call with the same source does not restart the pump', async () => {
    document.body.replaceChildren()
    const host = document.createElement('ul')
    const open = document.createComment(REGION_OPEN)
    const close = document.createComment(REGION_CLOSE)
    host.append(open, close)
    document.body.append(host)
    const region = { open, close }

    let release = (): void => {}
    const held = new Promise<void>((settle) => {
        release = settle
    })
    async function* arriving(): AsyncGenerator<string> {
        yield 'a'
        yield 'b'
        await held
        yield 'c'
    }
    const source = arriving()

    const make = (parent: Node, item: { data: unknown }): Node[] => {
        const row = (parent.ownerDocument as Document).createElement('li')
        row.textContent = String(item.data)
        return [row]
    }
    const mount = (): Scope => new Scope()
    const key = (item: unknown): unknown => item
    const text = (): string[] =>
        [...host.querySelectorAll('li')].map((node) => node.textContent ?? '')

    const builders = { make, mount, update: noUpdate, reindex: noUpdate }
    const list = new List(region, false, key, () => builders)
    updateList(list, source)
    await Bun.sleep(0)
    expect(text()).toEqual(['a', 'b'])

    // The watch reruns over an unrelated write and hands back the same iterable.
    updateList(list, source)
    await Bun.sleep(0)
    expect(text()).toEqual(['a', 'b'])

    release()
    await Bun.sleep(0)
    expect(text()).toEqual(['a', 'b', 'c'])
})

// THE CASE THE FOUR-ROW SWAP ABOVE IS BLIND TO, and the reason it needs 200 rows: WHICH two rows
// swap decides whether the old forward walk was optimal or catastrophic, and at n=4 every swap is
// adjacent. A cursor that only advances when a row is already in place gets stuck on the first
// row it moved past, so every row between the two ends is dragged in front of it.
//
// THE REVERT, run: the forward walk this replaced. The ORDER is identical, every other test in
// this file passes, and the counts go 2 -> 197 on the distant swap and 1 -> 1 on the adjacent one
// — so a gate written only at n=4 could never have failed. It cost more wall clock in chromium to
// swap two rows (30.4 µs) than to reverse the whole list (29.2 µs).
const REORDERS = 200

// SEEDED AS A SERVED PAGE'S LIST IS: the rows are painted markup, and the first update hydrates
// them, so the reorder below is the second update — the reconcile — and nothing hand-builds a row.
function seeded(): {
    region: { open: Comment; close: Comment }
    data: { id: number }[]
} {
    const data: { id: number }[] = []
    for (let at = 0; at < REORDERS; at += 1) data.push({ id: at })
    document.body.innerHTML = '<ul id="wide"></ul>'
    const list = document.getElementById('wide') as HTMLElement
    const open = document.createComment(REGION_OPEN)
    const close = document.createComment(REGION_CLOSE)
    list.append(open)
    for (let at = 0; at < REORDERS; at += 1) {
        const item = document.createElement('li')
        item.setAttribute('data-id', String(at))
        list.append(item)
    }
    list.append(close)
    return { region: { open, close }, data }
}

function reorder(permute: (order: number[]) => number[]): {
    moved: number
    order: string[]
} {
    const { region, data } = seeded()
    const order: number[] = []
    for (let at = 0; at < REORDERS; at += 1) order.push(at)
    const wantedOrder = permute(order)
    const wanted = wantedOrder.map((at) => data[at] as object)
    const list = new List(
        region,
        false,
        (item) => (item as { id: number }).id,
        () => ({
            make: () => [document.createElement('li')],
            mount: () => new Scope(),
            update: noUpdate,
            reindex: noUpdate,
        }),
    )
    updateList(list, data)
    const work = measure(() => {
        updateList(list, wanted)
    })
    return {
        moved: work.elementsMoved ?? -1,
        order: [...document.querySelectorAll('#wide li')].map(
            (node) => (node as HTMLElement).getAttribute('data-id') ?? '',
        ),
    }
}

test('swapping two DISTANT rows moves two nodes, not the rows between them', () => {
    const wanted: string[] = []
    for (let at = 0; at < REORDERS; at += 1) wanted.push(String(at))
    wanted[1] = String(REORDERS - 2)
    wanted[REORDERS - 2] = '1'

    const result = reorder((order) => {
        const copy = [...order]
        copy[1] = REORDERS - 2
        copy[REORDERS - 2] = 1
        return copy
    })
    // The whole result, not its edges: a guard that BRACKETS its changes is right at both ends
    // and wrong between, which is exactly what this case is for.
    expect(result.order).toEqual(wanted)
    expect(`moved: ${result.moved}`).toBe('moved: 2')
})

test('a full reverse of 200 rows still transposes correctly', () => {
    const wanted: string[] = []
    for (let at = REORDERS - 1; at >= 0; at -= 1) wanted.push(String(at))
    const result = reorder((order) => [...order].reverse())
    expect(result.order).toEqual(wanted)
    // Every row genuinely moves, so this prices nothing — it is here because it is what catches a
    // transposition the two-row cases report clean.
    expect(`moved: ${result.moved}`).toBe(`moved: ${REORDERS - 1}`)
})

// A LIST EMPTIED CLEARS ITS REGION IN ONE WRITE when the region is all its parent holds, and puts
// the anchors back. Chromium, clearing 2,000 rows on perf-compare's /complex: 6.1–6.3 -> 5.6–5.7
// ms over two runs, level with Svelte, which clears the same way.
//
// COUNTED AS THE CALLS ABIDE MAKES, because nothing downstream of them can tell the two apart: the
// DOM counters tally a node removed by `textContent` and one removed by `remove()` the same, and
// happy-dom implements the clear as a removal per child, so a MutationObserver here reports 204
// records where Chromium reports 2. What the change buys is one crossing into the engine where
// there were 200, and that is the number asked for.
//
// THE REVERT, run: delete the `data.length === 0` branch at the top of `reconcile`. The document
// is identical and every other test here passes; this reports 200 removals where 0 are due.
test('emptying a list clears its region in one write', () => {
    const { region, data } = seeded()
    const list = new List(
        region,
        false,
        (item) => (item as { id: number }).id,
        () => ({
            make: () => [document.createElement('li')],
            mount: () => new Scope(),
            update: noUpdate,
            reindex: noUpdate,
        }),
    )
    updateList(list, data)
    const parent = document.getElementById('wide') as HTMLElement
    const remove = Element.prototype.remove
    let removals = 0
    Element.prototype.remove = function (this: Element) {
        removals += 1
        remove.call(this)
    }
    try {
        updateList(list, [])
    } finally {
        Element.prototype.remove = remove
    }
    expect([...parent.childNodes]).toEqual([region.open, region.close])
    expect(`removals: ${removals}`).toBe('removals: 0')
})

// A NEW ASYNC SOURCE EMPTIES WHAT THE LAST ONE APPENDED THE SAME WAY — one write, not a removal a
// row — because it is the same job as an empty array, and `clearList` is the one that does it.
//
// THE REVERT, run: `for (const row of list.rows) dropRow(row)` in place of `clearList` in
// `appendRows`. The document is identical; this reports 50 removals where 0 are due.
test('a new async source empties the rows the last one appended in one write', async () => {
    document.body.innerHTML = '<ul id="streamed"></ul>'
    const host = document.getElementById('streamed') as HTMLElement
    const open = document.createComment(REGION_OPEN)
    const close = document.createComment(REGION_CLOSE)
    host.append(open, close)
    async function* count(
        prefix: string,
        many: number,
    ): AsyncGenerator<string> {
        for (let at = 0; at < many; at += 1) yield `${prefix}${at}`
    }
    const list = new List(
        { open, close },
        false,
        (item) => item,
        () => ({
            make: (parent: Node, item: { data: unknown }) => {
                const row = (parent.ownerDocument as Document).createElement(
                    'li',
                )
                row.textContent = String(item.data)
                return [row]
            },
            mount: () => new Scope(),
            update: noUpdate,
            reindex: noUpdate,
        }),
    )
    updateList(list, count('a', 50))
    await Bun.sleep(0)
    expect(host.querySelectorAll('li').length).toBe(50)

    const remove = Element.prototype.remove
    let removals = 0
    Element.prototype.remove = function (this: Element) {
        removals += 1
        remove.call(this)
    }
    try {
        updateList(list, count('b', 1))
    } finally {
        Element.prototype.remove = remove
    }
    expect(`removals: ${removals}`).toBe('removals: 0')
    await Bun.sleep(0)
    expect(
        [...host.querySelectorAll('li')].map((node) => node.textContent),
    ).toEqual(['b0'])
})

// A LIST WHOSE REGION HAS LEFT THE DOCUMENT STILL STOPS ITS ROWS when it empties: there is nothing
// to clear, but every row was a live reader until then. Driven on the `List` itself: a page's
// region leaves with its owner, whose scope stops the rows before any source can move.
//
// THE REVERT, run: return from `clearList` on a `null` parent ahead of the loop stopping the rows;
// this reports 2 wakes where 0 are due.
test('emptying a list out of the document stops its rows', () => {
    const host = document.createElement('ul')
    const open = document.createComment(REGION_OPEN)
    const close = document.createComment(REGION_CLOSE)
    host.append(open, close)
    const tick = reactive(0)
    let wakes = 0
    const list = new List(
        { open, close },
        false,
        (item) => item,
        () => ({
            make: () => [document.createElement('li')],
            mount: () => {
                const scope = new Scope()
                scope.watch(() => {
                    tick.get()
                    wakes += 1
                })
                return scope
            },
            update: noUpdate,
            reindex: noUpdate,
        }),
    )
    list.hydrating = false
    updateList(list, ['a', 'b'])
    for (const node of [...host.childNodes]) node.remove()
    updateList(list, [])
    wakes = 0
    tick.set(1)
    flushSync()
    expect(`wakes: ${wakes}`).toBe('wakes: 0')
})

// THE SIBLINGS ARE NOT THE REGION'S. A list sharing its parent with other nodes cannot clear the
// parent, so it removes row by row and leaves what stands around it — and an emptied region
// refills between anchors that are still where they were.
test('an emptied list keeps the nodes beside it, and refills', async () => {
    await mountPage(`<script>
import { reactive } from '@abide/abide'

let rows = reactive(['a', 'b', 'c'])
</script>

<ul id="shared"><li id="head">head</li>{#for row of rows key row}<li>{row}</li>{/for}<li id="tail">tail</li></ul>
<ul id="alone">{#for row of rows key row}<li>{row}</li>{/for}</ul>
<button id="clear" onclick={() => { rows = [] }}>clear</button>
<button id="fill" onclick={() => { rows = ['x', 'y'] }}>fill</button>`)
    const text = (selector: string): string[] =>
        [...document.querySelectorAll(`${selector} li`)].map(
            (node) => node.textContent ?? '',
        )
    click('#clear')
    expect([text('#shared'), text('#alone')]).toEqual([['head', 'tail'], []])
    click('#fill')
    expect([text('#shared'), text('#alone')]).toEqual([
        ['head', 'x', 'y', 'tail'],
        ['x', 'y'],
    ])
})

// THE ROWS OF AN EMPTIED LIST ARE STOPPED, though no row is dropped one at a time.
//
// THE REVERT, run: drop the `row.scope.stop()` loop from `clear` in `reconcile.ts`; the tick wakes
// 3 bindings over rows no longer in the document.
test('an emptied list stops reading', async () => {
    const { mount } = await renderPage(LEAVING)
    mount()
    click('#empty')
    expect(document.querySelectorAll('#leaving li').length).toBe(0)
    const woke = measure(() => {
        click('#tick')
    })
    expect(`binding runs: ${woke.bindingRuns}`).toBe('binding runs: 0')
})

// A SUBJECT THAT WAS ASYNC AND IS NOW A LIST stops the pump. The reconcile re-keys nothing, so a
// pump left running kept inserting before the closing anchor after the reconciled list — rows
// nothing would ever remove or stop.
//
// THE REVERT: drop `list.pumping = null` from `updateList`. This reports `['x', 'c']` where
// `['x']` is due.
test('a list arriving in place of a stream stops the stream', async () => {
    document.body.replaceChildren()
    const host = document.createElement('ul')
    const open = document.createComment(REGION_OPEN)
    const close = document.createComment(REGION_CLOSE)
    host.append(open, close)
    document.body.append(host)

    let release = (): void => {}
    const held = new Promise<void>((settle) => {
        release = settle
    })
    async function* arriving(): AsyncGenerator<string> {
        yield 'a'
        await held
        yield 'c'
    }
    const make = (parent: Node, item: { data: unknown }): Node[] => {
        const row = (parent.ownerDocument as Document).createElement('li')
        row.textContent = String(item.data)
        return [row]
    }
    const list = new List(
        { open, close },
        false,
        (item) => item,
        () => ({
            make,
            mount: () => new Scope(),
            update: noUpdate,
            reindex: noUpdate,
        }),
    )
    const text = (): string[] =>
        [...host.querySelectorAll('li')].map((node) => node.textContent ?? '')

    updateList(list, arriving())
    await Bun.sleep(0)
    expect(text()).toEqual(['a'])

    updateList(list, ['x'])
    release()
    await Bun.sleep(0)
    expect(text()).toEqual(['x'])
})

// 12.13 — A STOPPED LIST LETS GO OF ITS SOURCE NOW, not at the source's next item. A feed that has
// gone quiet produces none, and the cursor the pump was parked on held its subscription — and the
// list and its region — for as long as the feed stayed silent. THE REVERT: drop the
// `iterator.return` from `stopPump`; `returned` reads false where true is due.
test('a list stopped while its source is quiet returns the source at once — 12.13', async () => {
    document.body.replaceChildren()
    const host = document.createElement('ul')
    const open = document.createComment(REGION_OPEN)
    const close = document.createComment(REGION_CLOSE)
    host.append(open, close)
    document.body.append(host)

    let returned = false
    let handed = false
    // One item, then silence: the next `next()` never settles.
    const quiet: AsyncIterable<string> = {
        [Symbol.asyncIterator]: () => ({
            next: () => {
                if (handed) return new Promise<IteratorResult<string>>(() => {})
                handed = true
                return Promise.resolve({ value: 'a', done: false })
            },
            return: () => {
                returned = true
                return Promise.resolve({ value: undefined, done: true })
            },
        }),
    }
    const make = (parent: Node, item: { data: unknown }): Node[] => {
        const row = (parent.ownerDocument as Document).createElement('li')
        row.textContent = String(item.data)
        return [row]
    }
    const list = new List(
        { open, close },
        false,
        (item) => item,
        () => ({
            make,
            mount: () => new Scope(),
            update: noUpdate,
            reindex: noUpdate,
        }),
    )
    updateList(list, quiet)
    await Bun.sleep(0)
    expect(host.querySelectorAll('li')).toHaveLength(1)

    list.stop()
    expect(returned).toBe(true)
})

// A ROW'S BUILD IS NOT THE LIST'S READ. `make` evaluates a row's attributes as it builds them, and
// under the list's watch that subscribed the whole list to whatever a row read — a `class:danger`
// on `selected` cost a full reconcile on the next `selected` write. THE REVERT: call `settleList`
// tracked from `updateList`; this reports 1 list run where 0 are due.
test('a value a row read while it was built does not rerun the list', () => {
    document.body.replaceChildren()
    const host = document.createElement('ul')
    const open = document.createComment(REGION_OPEN)
    const close = document.createComment(REGION_CLOSE)
    host.append(open, close)
    document.body.append(host)

    const selected = reactive('a')
    const rows = reactive(['a', 'b'])
    const make = (parent: Node, item: { data: unknown }): Node[] => {
        const row = (parent.ownerDocument as Document).createElement('li')
        row.className = selected.get() === item.data ? 'danger' : ''
        return [row]
    }
    const list = new List(
        { open, close },
        false,
        (item) => item,
        () => ({
            make,
            mount: () => new Scope(),
            update: noUpdate,
            reindex: noUpdate,
        }),
    )
    let listRuns = 0
    const scope = new Scope()
    scope.watch(() => {
        listRuns += 1
        updateList(list, rows.get())
    })
    flushSync()
    const built = listRuns
    selected.set('b')
    flushSync()
    expect(listRuns - built).toBe(0)
    scope.stop()
})

// THE SUBJECT IS READ ONCE ON LOAD, and the rows are hydrated against that one read. Read twice —
// once to hydrate and again on the watch's first run — a subject building FRESH items matched no
// row by identity, so every row the server sent was written again before anyone touched the page
// (32.67). THE REVERT, run: reconcile the hydrated rows against a second copy of the items; this
// reports 7 wakes where 4 are due.
const FRESH = `<script>
import { reactive } from '@abide/abide'

let rows = reactive([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
</script>

<ul id="fresh">{#for row of rows.map((r) => ({ ...r })) key row.id}<li>{row.id}</li>{/for}</ul>`

test('a subject building fresh items keeps the rows the server sent', async () => {
    const { mount } = await renderPage(FRESH)
    const sent = [...document.querySelectorAll('#fresh li')]
    const work = measure(() => {
        mount()
        flushSync()
    })
    const kept = [...document.querySelectorAll('#fresh li')].filter(
        (node, at) => node === sent[at],
    )
    expect(sent).toHaveLength(3)
    expect(kept).toHaveLength(3)
    // The list's run and each row's one binding, once.
    expect(work.wakes).toBe(4)
})

// 41.10 THROUGH THE COUNTS, which is the only truth hydration has. A hydrating run wires row `at`
// to item `at` BY POSITION, so a document holding fewer rows than the client computes items has
// items with no node — and `updateList` used to RETURN on the hydrate, so reconcile never ran and
// the missing rows never arrived. The list looked right and was dead: the `{#for}` kept whatever
// the server happened to send for the life of the page.
//
// 41.4 IS THE ZERO CASE OF THIS and is what found it — a subject still in flight paints no rows at
// all — but zero is not the shape to gate on, because a guard written for it (`found.length === 0`)
// is right at one end and wrong everywhere else. Three-of-five is the case that tells a count
// check from a zero check, the way CLAUDE.md's two-row swap tells a reconcile from a rebuild.
//
// THE REVERT: return `true` from `hydrate` whenever `found.length === 0` is false — this reports
// 3 rows where 5 are due, with no warning and no throw.
const FIVE = `<script>
import { reactive } from '@abide/abide'

let rows = reactive([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }])
</script>

<ul id="five">{#for row of rows key row.id}<li>{row.id}</li>{/for}</ul>`

test('a document holding fewer rows than the client computes reconciles — 41.10', async () => {
    const { mount } = await renderPage(FIVE)
    // THE DIVERGENCE, made by hand because no shape in this suite produces one: the document is
    // short two rows, exactly as a server that rendered against a smaller list would leave it.
    const painted = [...document.querySelectorAll('#five li')]
    expect(painted).toHaveLength(5)
    for (const node of painted.slice(3)) node.remove()
    expect(document.querySelectorAll('#five li')).toHaveLength(3)

    const said = warningsWhile(mount)
    expect(
        [...document.querySelectorAll('#five li')].map((n) => n.textContent),
    ).toEqual(['a', 'b', 'c', 'd', 'e'])
    // AND IT SAID SO. Repairing the divergence in silence is 41.10 half applied \u2014 the rows come
    // back either way, so the warning is the only thing that reports a document and a client that
    // disagree. THE REVERT: return `false` from `hydrate` without warning; the rows still arrive
    // and this reports [].
    expect(said.filter((line) => line.includes('41.10'))).toHaveLength(1)
    expect(said.join(' ')).toContain('holds 3 rows')
})

// 41.10 THE OTHER WAY ROUND: the document holds MORE rows than the client computes. The rows past
// the last item have no item, and wiring them anyway handed `undefined` to the key — `row.id` threw
// a TypeError, which is not a `Mismatch`, so the page died instead of warning and rebuilding. The
// divergence is made by hand as above: the server painted five, and a client whose subject is
// three hydrates against those five nodes.
//
// THE REVERT: wire every row the document holds before comparing lengths — the mount throws
// TypeError: undefined is not an object (evaluating 'row.id') and none of this is reached.
const THREE = `<script>
import { reactive } from '@abide/abide'

let rows = reactive([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
</script>

<ul id="three">{#for row of rows key row.id}<li>{row.id}</li>{/for}</ul>`

test('a document holding more rows than the client computes warns and rebuilds — 41.10', async () => {
    const { mount } = await renderPage(THREE)
    const painted = [...document.querySelectorAll('#three li')]
    expect(painted).toHaveLength(3)
    let last = painted[2] as Element
    for (const id of ['d', 'e']) {
        const extra = last.cloneNode(true) as Element
        extra.textContent = id
        last.after(extra)
        last = extra
    }
    expect(document.querySelectorAll('#three li')).toHaveLength(5)

    const said = warningsWhile(mount)
    expect(
        [...document.querySelectorAll('#three li')].map((n) => n.textContent),
    ).toEqual(['a', 'b', 'c'])
    expect(said.filter((line) => line.includes('41.10'))).toHaveLength(1)
    expect(said.join(' ')).toContain('holds 5 rows')
})

// 41.10 WITH THE MISSING ROW FIRST, which is the disagreement a page kept for one visitor shows
// another: every row the document holds is some other item's, and `raw()` is adopted as it stands. A
// row wired by its place kept that other item's markup beside its own text.
//
// THE REVERT: wire the rows both sides hold, `Math.min(found.length, items.length)` of them, and
// reconcile only the rest; the first row reads `<b>b</b>a`.
const MARKED = `<script>
import { raw, reactive } from '@abide/abide'

let rows = reactive([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
</script>

<ul id="marked">{#for row of rows key row.id}<li>{raw('<b>' + row.id + '</b>')}<i>{row.id}</i></li>{/for}</ul>`

test("a document short its first row keeps no other row's markup — 41.10", async () => {
    const { mount } = await renderPage(MARKED)
    document.querySelector('#marked li')?.remove()
    expect(document.querySelectorAll('#marked li')).toHaveLength(2)

    const said = warningsWhile(mount)
    expect(
        [...document.querySelectorAll('#marked li')].map((row) => [
            row.querySelector('b')?.textContent,
            row.querySelector('i')?.textContent,
        ]),
    ).toEqual([
        ['a', 'a'],
        ['b', 'b'],
        ['c', 'c'],
    ])
    expect(said.filter((line) => line.includes('41.10'))).toHaveLength(1)
})

// 32.32 — A `{#for}` WITH NO KEY OVER A `Reactive` NAMED ALONE KEYS BY THAT VALUE'S `key`. The page
// is `PAGE` with the key moved off the block and onto the value, so the counts are the ones the
// written key earns above.
//
// THE REVERT: emit `written` whatever the subject in `emitList`. The order still comes out right —
// a positional list remakes every row where it stands — and the swap reports 4 nodes created where
// 0 are due.
function keyedPage(key: string, subject = 'rows'): string {
    return `<script>
import { reactive } from '@abide/abide'

let rows = reactive([
    { id: 'ada', name: 'Ada Lovelace' },
    { id: 'grace', name: 'Grace Hopper' },
    { id: 'katherine', name: 'Katherine Johnson' },
    { id: 'dorothy', name: 'Dorothy Vaughan' },
], { key: ${key} })

function swapTop() {
    const [first, second, ...rest] = rows
    rows = [second, first, ...rest]
}

function reverse() {
    rows = [...rows].reverse()
}
</script>

<ul id="list">{#for row of ${subject}}<li data-id={row.id}>{row.name}</li>{/for}</ul>
<button id="swap" onclick={swapTop}>swap</button>
<button id="reverse" onclick={reverse}>reverse</button>`
}

const nodesById = (): Map<string | null, Element> =>
    new Map(
        [...document.querySelectorAll('#list li')].map((node) => [
            node.getAttribute('data-id'),
            node,
        ]),
    )

test('a {#for} with no key takes the property its value names on `key`', async () => {
    await mountPage(keyedPage(`'id'`))
    const before = document.querySelectorAll('#list li')[2] as HTMLElement

    const work = measure(() => {
        click('#swap')
    })

    expect(order()).toEqual(['grace', 'ada', 'katherine', 'dorothy'])
    expect(work.nodesCreated).toBe(0)
    expect(work.elementsMoved).toBe(1)
    expect(document.querySelectorAll('#list li')[2]).toBe(before)
})

test('a {#for} with no key takes the function its value declares on `key`, and reverses whole', async () => {
    await mountPage(keyedPage('(row) => row.id'))
    const nodes = nodesById()

    click('#reverse')

    expect(order()).toEqual(['dorothy', 'katherine', 'grace', 'ada'])
    for (const [id, node] of nodes)
        expect(document.querySelector(`#list li[data-id="${id}"]`)).toBe(node)
})

// A SUBJECT COMPUTED FROM THE VALUE declared no `key` of its own, and stays positional (32.13):
// every row is rewritten where it stands rather than moved.
test('a {#for} over a value computed from one declaring `key` stays positional', async () => {
    await mountPage(keyedPage(`'id'`, 'rows.slice()'))
    const nodes = nodesById()

    click('#reverse')

    expect(order()).toEqual(['dorothy', 'katherine', 'grace', 'ada'])
    for (const [id, node] of nodes)
        expect(document.querySelector(`#list li[data-id="${id}"]`)).not.toBe(
            node,
        )
})

// 5.7 — A PATCH MUTATES IN PLACE, so the list's next run finds every key over the SAME object and
// `reconcile` keeps the row. The row reads its item through the row's cell (32.67), which the patch
// is written into as a new value would be.
//
// THE REVERT, for this and the three 32.33 cases below it: `patchedSince` answering false. Every row
// is kept, and each of the four reports the text it showed before the patch.
test('a row patched in place shows the patch', async () => {
    await mountPage(
        keyedPage(`'id'`).replace(
            '<button id="reverse"',
            `<button id="rename" onclick={() => rows.patch((list) => { list[1].name = 'Grace Brewster Hopper' })}>rename</button>
<button id="reverse"`,
        ),
    )
    click('#rename')
    expect(
        document.querySelector('#list li[data-id="grace"]')?.textContent,
    ).toBe('Grace Brewster Hopper')
})

// 32.33 — AND ONLY THAT ROW. The array is written by nothing but a mutation of its own, so the rows
// whose items the patch never reached are the same nodes.
const PATCHED = (subject: string, mutation: string): string => `<script>
import { reactive } from '@abide/abide'

let rows = reactive([
    { id: 'ada', name: 'Ada Lovelace', place: { city: 'London' } },
    { id: 'grace', name: 'Grace Hopper', place: { city: 'New York' } },
    { id: 'katherine', name: 'Katherine Johnson', place: { city: 'Hampton' } },
])
</script>

<ul id="list">{#for row of ${subject} key row.id}<li data-id={row.id}>{row.name}, {row.place.city}</li>{/for}</ul>
<button id="patch" onclick={() => rows.patch((list) => { ${mutation} })}>patch</button>`

const textOf = (id: string): string | null | undefined =>
    document.querySelector(`#list li[data-id="${id}"]`)?.textContent

test('a patch updates the one row it wrote to in place — 32.33, 32.67', async () => {
    await mountPage(PATCHED('rows', `list[1].name = 'Grace Brewster Hopper'`))
    const nodes = nodesById()

    const work = measure(() => {
        click('#patch')
    })

    expect(textOf('grace')).toBe('Grace Brewster Hopper, New York')
    for (const [id, node] of nodes)
        expect(document.querySelector(`#list li[data-id="${id}"]`)).toBe(node)
    // THE ROW IT WROTE TO IS KEPT TOO, and only its one changed text is written.
    expect(work.nodesCreated).toBe(0)
    expect(work.dataWrites).toBe(1)
})

// 32.33 THROUGH A `Map`, which no proxy can watch: a row over `[...byId.values()]` shows the item a
// patch wrote through `byId.get(id)`. THE REVERT: drop `markHeld` from `recordWrites`' unwrappable
// root; the row keeps showing 1.
test("a list over a Map's values shows a patch written through get — 32.33", async () => {
    await mountPage(`<script>
import { reactive } from '@abide/abide'

const byId = reactive(new Map([['a', { id: 'a', n: 1 }], ['b', { id: 'b', n: 2 }]]))
const rows = reactive(() => [...byId.values()])
</script>

<ul id="list">{#for row of rows key row.id}<li data-id={row.id}>{row.n}</li>{/for}</ul>
<button id="patch" onclick={() => byId.patch((held) => { const row = held.get('a'); if (row) row.n = 9 })}>p</button>`)
    click('#patch')
    expect(textOf('a')).toBe('9')
    expect(textOf('b')).toBe('2')
})

// THE CASE A KEY ON THE VALUE CANNOT REACH: the list walks a new array built from the value, over the
// same objects, so what was written travels with the object rather than with the value.
test('a list over an array computed from a patched value shows the patch', async () => {
    await mountPage(
        PATCHED(
            'rows.filter(() => true)',
            `list[2].name = 'Katherine G. Johnson'`,
        ),
    )
    click('#patch')
    expect(textOf('katherine')).toBe('Katherine G. Johnson, Hampton')
})

// A WRITE BELOW THE ROW'S OWN OBJECT. The row reads `row.place.city`, and the object written is
// `place` — so the whole path down to it is what the patch marks.
test('a patch nested below a row updates that row', async () => {
    await mountPage(PATCHED('rows', `list[0].place.city = 'Marylebone'`))
    click('#patch')
    expect(textOf('ada')).toBe('Ada Lovelace, Marylebone')
})

test('a patch that adds a row makes that row alone', async () => {
    await mountPage(
        PATCHED(
            'rows',
            `list.push({ id: 'dorothy', name: 'Dorothy Vaughan', place: { city: 'Hampton' } })`,
        ),
    )
    const nodes = nodesById()

    const work = measure(() => {
        click('#patch')
    })

    expect(order()).toEqual(['ada', 'grace', 'katherine', 'dorothy'])
    // ONE ROW: its `<li>` and the text inside it.
    expect(work.nodesCreated).toBe(2)
    for (const [id, node] of nodes)
        expect(document.querySelector(`#list li[data-id="${id}"]`)).toBe(node)
})

// ONE OBJECT UNDER TWO ROWS, reached through the second only AFTER the write. The early stop in
// `mark` never climbs to a parent it has not met, so a parent met late is marked where it is met.
// THE REVERT: drop the `mark(parent)` at the end of `adopt`, and Grace keeps "Arlington".
test('an object two rows share is fresh in both once the patch reaches it through each', async () => {
    await mountPage(`<script>
import { reactive } from '@abide/abide'

const office = { city: 'Arlington' }
let rows = reactive([
    { id: 'ada', name: 'Ada', place: office },
    { id: 'grace', name: 'Grace', place: office },
])
</script>

<ul id="list">{#for row of rows key row.id}<li data-id={row.id}>{row.name}, {row.place.city}</li>{/for}</ul>
<button id="patch" onclick={() => rows.patch((list) => { list[0].place.city = 'Crystal City'; void list[1].place })}>patch</button>`)
    click('#patch')
    expect(textOf('ada')).toBe('Ada, Crystal City')
    expect(textOf('grace')).toBe('Grace, Crystal City')
})

// A ROW THAT BINDS NOTHING OPENS NO SCOPE — a hydrated row and a made one alike hold the one shared
// empty scope, so a static row costs no `Scope` and no `stops` array — a row reading its item alone
// included, whose slots its `update` rewrites (32.67). A count of allocations, not a
// value: a row with a scope of its own renders the same. THE REVERT: emit the scope and `try` for an
// empty body in `mountFunction`; this reports 5 of 5 rows with a scope of their own where 0 are due.
const STATIC_ROWS = `<script>
import { reactive } from '@abide/abide'

let rows = reactive([{ id: 'a' }, { id: 'b' }, { id: 'c' }])

function more() {
    rows = [...rows, { id: 'd' }, { id: 'e' }]
}
</script>

<ul id="static-rows">{#for row of rows key row.id}<li>{row.id}</li>{/for}</ul>
<button id="more" onclick={more}>more</button>`

test('a row that binds nothing allocates no scope, hydrated or made', async () => {
    const { mount } = await renderPage(STATIC_ROWS)
    const page = mount() as Scope
    click('#more')
    expect(document.querySelectorAll('#static-rows li').length).toBe(5)
    const list = (page.children ?? []).find(
        (child): child is List => child instanceof List,
    ) as List
    const owned = list.rows.filter((row) => row.scope !== EMPTY_SCOPE)
    expect(`${owned.length} of ${list.rows.length} rows own a scope`).toBe(
        `0 of 5 rows own a scope`,
    )
})

// A ROW THAT THROWS WHILE IT IS MADE leaves the list as the document has it. The walk places rows
// from the end, so the rows after the one that threw are already standing when it does.
// THE REVERT, run: without `reconcile`'s catch, `list.rows` kept the dropped `b` and never recorded
// `c` and `d`, so the next reconcile made them again — the document read a, c, d, c, d.
test('a row that throws while made leaves no row unrecorded — 41.14', () => {
    const host = document.createElement('ul')
    const open = document.createComment(REGION_OPEN)
    const close = document.createComment(REGION_CLOSE)
    host.append(open, close)
    document.body.append(host)
    const make = (parent: Node, item: { data: unknown }): Node[] => {
        if (item.data === 'boom') throw new Error('boom')
        const row = (parent.ownerDocument as Document).createElement('li')
        row.textContent = String(item.data)
        return [row]
    }
    const builders = {
        make,
        mount: (): Scope => new Scope(),
        update: noUpdate,
        reindex: noUpdate,
    }
    const list = new List(
        { open, close },
        false,
        (item: unknown) => item,
        () => builders,
    )
    const text = (): string[] =>
        [...host.querySelectorAll('li')].map((node) => node.textContent ?? '')

    updateList(list, ['a', 'b'])
    expect(() => updateList(list, ['a', 'boom', 'c', 'd'])).toThrow('boom')
    updateList(list, ['a', 'c', 'd'])
    expect(text()).toEqual(['a', 'c', 'd'])
    host.remove()
})

// A COPY THAT HAS NOT LANDED HAS NOTHING AT HYDRATION. The server painted the owner's list; the copy
// in the browser is busy until its load settles, so it holds nothing on the client's first run —
// and an empty list against three painted rows was a mismatch, the block rebuilt and a warning on
// `abide:hydrate`. The block's read aborts instead (2.12), the painted rows stand (32.23), and the
// value is reconciled against them when it lands (41.8). The copy here is a value over a load
// still in flight.
//
// THE REVERT, run: answer `undefined` for a value that has not landed in `readIndirect` rather than
// throwing `NotLanded`. This reports one `abide:hydrate` warning ("holds 3 rows where this {#for}
// computes 0") and the painted rows replaced rather than adopted.
test('a {#for} over a copy that has not landed adopts the rows the server painted — 41.8', async () => {
    const turns = ['ask', 'answer', 'follow-up']
    const side = globalThis as { transcriptSubject?: unknown }
    side.transcriptSubject = reactive<string[]>([...turns])
    const { mount } = await renderPage(`<script>
const transcript = (globalThis as { transcriptSubject?: any }).transcriptSubject
</script>

<ul id="transcript">{#for turn of transcript.get()}<li>{turn}</li>{/for}</ul>`)
    const painted = document.querySelector('#transcript li')

    const landed = Promise.withResolvers<string[]>()
    const copy = reactive<string[]>(landed.promise)
    side.transcriptSubject = copy
    const warned: string[] = []
    const warn = console.warn
    console.warn = (...args: unknown[]) => void warned.push(args.join(' '))
    try {
        mount()
        flushSync()
        // Still busy, so the painted rows are what stands — and what is adopted once it lands.
        await Bun.sleep(0)
        flushSync()
        // Set where the load is in flight, and the load settled after it superseded.
        copy.set([...turns])
        landed.resolve([...turns])
        await Bun.sleep(0)
        flushSync()
    } finally {
        console.warn = warn
        side.transcriptSubject = undefined
    }
    expect({
        rows: [...document.querySelectorAll('#transcript li')].map(
            (node) => node.textContent,
        ),
        adopted: document.querySelector('#transcript li') === painted,
        warnings: warned.filter((line) => line.includes('abide:hydrate')),
    }).toEqual({ rows: turns, adopted: true, warnings: [] })
})

// THE SAME ADOPTION OVER THE WIRE, end to end: a `GET` over a `global` value behind the mux in this
// process, its copy the one `wire` builds in the browser, loaded over a fetch held past the mount
// and then followed (18.3), each mux frame arriving in a task of its own as a web socket's do. The
// rows the server painted are adopted when the answer lands (41.8), and a patch the mux then carries
// is reconciled into them rather than rebuilding the block (41.10).
//
// THE REVERT, run: the one above's — `undefined` for a value not landed rather than `NotLanded` —
// and the same warning, the painted rows replaced (adopted: false, 1 warning).
test('a {#for} over a followed GET adopts the rows the server painted, over the mux — 41.8, 41.10', async () => {
    const { Mux } = await import('#server/answerSocket.ts')
    const { Followers } = await import('#server/Followers.ts')
    const { rpc } = await import('#shared/rpc.ts')
    const { resetSocketWire } = await import('#ui/socketWire.ts')
    const { wire } = await import('#ui/wire.ts')
    // AN ORIGIN OF THIS CASE'S OWN, for `followWire.test.ts`'s reason: the browser's follows are
    // process-wide, keyed by address.
    const address = 'http://list-follow.test/transcript'
    const turns = ['ask', 'answer', 'follow-up']
    const handler = rpc((): string[] => [...turns], {
        global: true,
    }) as unknown as {
        (): Promise<string[]>
        address: string
        patch(mutate: (list: string[]) => void): void
    }
    handler.address = '/transcript'
    const row = {
        address: handler.address,
        rungs: [],
        copy: undefined,
        handler: handler as unknown as FollowedHandler['handler'],
    }
    const mux = new Mux(
        (address) => (address === row.address ? row : undefined),
        new Followers(),
        undefined,
    )
    // A web socket whose far end is the mux above: every frame either way is its own task. A frame
    // down is delivered OUTSIDE the connection's request scope, as a browser's is — a timer set
    // inside it carries that scope, and the copy's writes land in the scope's own copy instead.
    const outside = AsyncLocalStorage.snapshot()
    class LoopbackSocket {
        static OPEN = 1
        readyState = 0
        onopen: (() => void) | null = null
        onmessage: ((event: { data: string }) => void) | null = null
        onclose: (() => void) | null = null
        onerror: (() => void) | null = null
        down: string[] = []
        connection = mux.connect(
            new Request('http://list-follow.test/__abide/socket'),
            {
                send: (text: string) => {
                    this.down.push(text)
                    if (this.down.length === 1) this.deliverDown()
                },
                close() {},
            },
        )
        // One frame per task, the next not before the last was handled.
        deliverDown(): void {
            setTimeout(
                () =>
                    outside(() => {
                        this.onmessage?.({ data: this.down.shift() as string })
                        if (this.down.length !== 0) this.deliverDown()
                    }),
                1,
            )
        }
        constructor() {
            setTimeout(() => {
                this.readyState = 1
                this.onopen?.()
            }, 0)
        }
        send(text: string): void {
            setTimeout(() => void this.connection.message(text), 0)
        }
        close(): void {}
    }
    const side = globalThis as {
        transcriptSubject?: unknown
        WebSocket: unknown
        fetch: unknown
    }
    // WHAT THE SERVER PAINTED: the handler's rows as its call in the render answers them.
    side.transcriptSubject = reactive<string[]>(await handler())
    const { mount } = await renderPage(`<script>
const transcript = (globalThis as { transcriptSubject?: any }).transcriptSubject
</script>

<ul id="transcript">{#for turn of transcript.get()}<li>{turn}</li>{/for}</ul>`)
    const painted = document.querySelector('#transcript li')

    const realSocket = side.WebSocket
    const realFetch = side.fetch
    side.WebSocket = LoopbackSocket
    // THE ANSWER IS HELD PAST THE MOUNT, so the copy has not landed when the block first runs. It
    // names no version, so the follow is sent the value standing.
    const answered = Promise.withResolvers<void>()
    side.fetch = async () => {
        await answered.promise
        return new Response(JSON.stringify(turns), {
            headers: { 'content-type': 'application/json' },
        })
    }
    // THE MUX IS THIS CASE'S, whatever ran first: a page's muxes stand for its life.
    resetSocketWire()
    const warned: string[] = []
    const warn = console.warn
    console.warn = (...args: unknown[]) => void warned.push(args.join(' '))
    const call = wire('GET', address) as () => unknown
    const copy = reactive(() => call()) as unknown as {
        busy(): boolean
    }
    const settle = async (): Promise<void> => {
        for (let task = 0; task < 20; task += 1) {
            await Bun.sleep(1)
            flushSync()
        }
    }
    try {
        side.transcriptSubject = copy
        mount()
        flushSync()
        answered.resolve()
        await settle()
        handler.patch((list) => {
            list.push('more')
        })
        flushSync()
        await settle()
    } finally {
        console.warn = warn
        side.WebSocket = realSocket
        side.fetch = realFetch
        side.transcriptSubject = undefined
        resetSocketWire()
        mux.closeAll(1000, 'the case is over')
    }
    expect({
        rows: [...document.querySelectorAll('#transcript li')].map(
            (node) => node.textContent,
        ),
        adopted: document.querySelector('#transcript li') === painted,
        warnings: warned.filter((line) => line.includes('abide:hydrate')),
        landed: !copy.busy(),
    }).toEqual({
        rows: [...turns, 'more'],
        adopted: true,
        warnings: [],
        landed: true,
    })
})

// 32.111 — A ROW'S INDEX IS WHERE THE ROW STANDS NOW. A kept row is moved, not remade (32.29), so
// an index handed to the row once, when it was made, goes on reading where it was made: remove the
// second of three and the last row still reads "3.". Every way a row's index is read is here — a
// run beside the item, a run alone, an attribute, a live binding, a listener and a region of the
// row — because each is lowered by a different path.
//
// THE REVERT, run: write `existing.at = at` in the reconcile's placement walk where it calls
// `reindexRow`. The rows behind a removal read "3. Core22|2" where "2. Core11|1" is due, and only the
// listener, which reads the record's `at` when it runs, is right.
const INDEXED = `<script>
import { reactive } from '@abide/abide'

let deals = reactive([
    { id: 'a', name: 'Acme' },
    { id: 'b', name: 'Bolt' },
    { id: 'c', name: 'Core' },
    { id: 'd', name: 'Dyne' },
])
let picked = reactive(1)
let heard = reactive('')

function removeSecond() { deals = deals.filter((deal) => deal.id !== 'b') }
function removeLast() { deals = deals.slice(0, -1) }
function insertFirst() { deals = [{ id: 'z', name: 'Zeta' }, ...deals] }
function reverse() { deals = [...deals].reverse() }
</script>

<ol id="deals">{#for deal, index of deals key deal.id}<li data-at={index} class:picked={index === picked} onclick={() => { heard = deal.id + '@' + index }}>{index + 1}. {deal.name}<b>{index}</b>{#if deal.name}<i>{index}</i>{/if}</li>{/for}</ol>
<p id="heard">{heard}</p>
<button id="remove-second" onclick={removeSecond}>remove second</button>
<button id="remove-last" onclick={removeLast}>remove last</button>
<button id="insert-first" onclick={insertFirst}>insert first</button>
<button id="reverse" onclick={reverse}>reverse</button>`

/** Each row as `text|data-at|picked|what its listener hears`. */
function indexed(): string[] {
    const rows: string[] = []
    for (const row of document.querySelectorAll('#deals li')) {
        ;(row as HTMLElement).click()
        flushSync()
        rows.push(
            `${row.textContent}|${row.getAttribute('data-at')}|${row.classList.contains('picked')}|${document.querySelector('#heard')?.textContent}`,
        )
    }
    return rows
}

test('a row behind a removed one reads its new index — 32.111', async () => {
    await mountPage(INDEXED)
    click('#remove-second')
    expect(indexed()).toEqual([
        '1. Acme00|0|false|a@0',
        '2. Core11|1|true|c@1',
        '3. Dyne22|2|false|d@2',
    ])
})

test('a row behind an inserted one reads its new index — 32.111', async () => {
    await mountPage(INDEXED)
    click('#insert-first')
    expect(indexed()).toEqual([
        '1. Zeta00|0|false|z@0',
        '2. Acme11|1|true|a@1',
        '3. Bolt22|2|false|b@2',
        '4. Core33|3|false|c@3',
        '5. Dyne44|4|false|d@4',
    ])
})

test('a reordered row reads its new index — 32.111', async () => {
    await mountPage(INDEXED)
    click('#reverse')
    expect(indexed()).toEqual([
        '1. Dyne00|0|false|d@0',
        '2. Core11|1|true|c@1',
        '3. Bolt22|2|false|b@2',
        '4. Acme33|3|false|a@3',
    ])
})

// THE WORK: a row whose position did not change runs nothing. Removing the last row moves no row,
// and removing the second moves the two behind it — each of those writes its four index readers
// (two runs, one attribute, one class) and its region's run, and the row in front writes nothing.
//
// THE REVERT, run: call `reindexRow` for every survivor rather than for one whose position
// changed — "7 wakes, 15 slot writes" where 1 wake and 0 writes are due.
test('a row whose index did not change runs nothing — 32.111', async () => {
    await mountPage(INDEXED)
    const unmoved = measure(() => {
        click('#remove-last')
    })
    expect(
        `${unmoved.wakes} wakes, ${unmoved.bindingRuns} slot writes, ${unmoved.dataWrites} text written`,
    ).toBe('1 wakes, 0 slot writes, 0 text written')
})

// AND A ROW THAT MOVED WRITES ITS INDEX'S READERS AND NOTHING ELSE. Removing the second of four
// moves the two behind it. Each writes its two runs and its attribute from the row's `reindex`,
// and wakes its two watches reading the index cell — the class and the region's run — so 5 slot
// writes and 3 text writes a row, beside the list's own wake; the row in front writes nothing.
//
// THE REVERTS, run: with no `reindexRow` at all, "1 wakes, 0 slot writes, 0 text written, 0
// attributes set"; called for every survivor, "7 wakes, 15 slot writes"; and with the static proof
// treating an index read as reactive (`proveSlots`), "11 wakes" — every run becomes a watch.
test('a row a removal moved writes only what reads its index — 32.111', async () => {
    await mountPage(INDEXED)
    const moved = measure(() => {
        click('#remove-second')
    })
    expect(
        `${moved.wakes} wakes, ${moved.bindingRuns} slot writes, ${moved.dataWrites} text written, ${moved.attributesSet} attributes set`,
    ).toBe('5 wakes, 10 slot writes, 6 text written, 2 attributes set')
})

// AN INDEX NOTHING BINDS ALLOCATES NOTHING A ROW: a run reading it is written by the row's
// `reindex` from the position the reconcile hands it, and no row makes an index cell.
//
// THE REVERT, run: drop the `one.index === -1` exemption from `proveSlots`. The run is then a watch
// reading the cell — "2 of 2 rows hold an index cell" where 0 are due.
test('a row whose index only a run reads holds no index cell — 32.111', async () => {
    const { scope } = await mountPage(`<script>
import { reactive } from '@abide/abide'

let deals = reactive([{ id: 'a', name: 'Acme' }, { id: 'b', name: 'Bolt' }, { id: 'c', name: 'Core' }])
</script>

<ol id="deals">{#for deal, index of deals key deal.id}<li>{index + 1}. {deal.name}</li>{/for}</ol>
<button id="remove-first" onclick={() => { deals = deals.slice(1) }}>remove first</button>`)
    const list = (scope.children ?? []).find(
        (child) => child instanceof List,
    ) as List
    click('#remove-first')
    expect({
        rows: [...document.querySelectorAll('#deals li')].map(
            (row) => row.textContent,
        ),
        cells: `${list.rows.filter((row) => row.index !== null).length} of ${list.rows.length} rows hold an index cell`,
    }).toEqual({
        rows: ['1. Bolt', '2. Core'],
        cells: '0 of 2 rows hold an index cell',
    })
})

// 41.14 — AND ONE THAT THROWS AS IT IS MOUNTED, its nodes already placed. THE REVERT: leave
// its nodes in `makeRow`'s catch; the row stands for good, and the next list reads a, boom, c.
test('a row that throws while mounted is not left standing — 41.14', () => {
    const host = document.createElement('ul')
    const open = document.createComment(REGION_OPEN)
    const close = document.createComment(REGION_CLOSE)
    host.append(document.createElement('hr'), open, close)
    document.body.append(host)
    const builders = {
        make: (parent: Node, item: { data: unknown }): Node[] => {
            const row = (parent.ownerDocument as Document).createElement('li')
            row.textContent = String(item.data)
            return [row]
        },
        mount: (item: { data: unknown }): Scope => {
            if (item.data === 'boom') throw new Error('boom')
            return new Scope()
        },
        update: noUpdate,
        reindex: noUpdate,
    }
    const list = new List(
        { open, close },
        false,
        (item: unknown) => item,
        () => builders,
    )
    updateList(list, ['a'])
    expect(() => updateList(list, ['a', 'boom'])).toThrow('boom')
    updateList(list, ['a', 'c'])
    expect(host.textContent).toBe('ac')
    expect(host.querySelectorAll('hr')).toHaveLength(1)
    host.remove()
})

// 12.13 — THE ITERATOR IS RETURNED WHEN THE PUMP IS, a row's throw among the ways it ends. THE REVERT: drop
// the stop in `appendRows`'s catch; the source is never told, `returned: false`.
test('a row that throws returns the source it came from — 12.13', async () => {
    const host = document.createElement('ul')
    const open = document.createComment(REGION_OPEN)
    const close = document.createComment(REGION_CLOSE)
    host.append(open, close)
    document.body.append(host)
    const builders = {
        make: (): Node[] => {
            throw new Error('boom')
        },
        mount: (): Scope => new Scope(),
        update: noUpdate,
        reindex: noUpdate,
    }
    const list = new List(
        { open, close },
        false,
        (item: unknown) => item,
        () => builders,
    )
    let returned = false
    let asked = 0
    const source: AsyncIterable<number> = {
        [Symbol.asyncIterator]: () => ({
            next: async () => ({ done: false, value: (asked += 1) }),
            return: async () => {
                returned = true
                return { done: true, value: undefined }
            },
        }),
    }
    updateList(list, source)
    await Bun.sleep(2)
    expect(`returned: ${returned}`).toBe('returned: true')
    updateList(list, source)
    await Bun.sleep(2)
    expect(asked).toBe(1)
    host.remove()
})

// THE REVERT: leave its nodes in `makeRow`'s catch; the row of an async source stands for good, `aboom`.
test('a row of an async source that throws while mounting is not left standing — 32.15', async () => {
    const host = document.createElement('ul')
    const open = document.createComment(REGION_OPEN)
    const close = document.createComment(REGION_CLOSE)
    host.append(open, close)
    document.body.append(host)
    const list = new List(
        { open, close },
        false,
        (item: unknown) => item,
        () => ({
            make: (parent: Node, item: { data: unknown }): Node[] => {
                const row = (parent.ownerDocument as Document).createElement(
                    'li',
                )
                row.textContent = String(item.data)
                return [row]
            },
            mount: (item: { data: unknown }): Scope => {
                if (item.data === 'boom') throw new Error('boom')
                return new Scope()
            },
            update: noUpdate,
            reindex: noUpdate,
        }),
    )
    updateList(
        list,
        (async function* () {
            yield 'a'
            yield 'boom'
        })(),
    )
    await Bun.sleep(5)
    expect(host.textContent).toBe('a')
    updateList(list, ['x'])
    expect(host.textContent).toBe('x')
    host.remove()
})

// 41.10, 41.14 — A ROW REBUILT OVER A MISMATCH IS THE ONE STANDING. THE REVERT: remove from the node it was made
// with; that is out of the document, and the rebuilt row stays, `boomx`.
test('a row that throws again once rebuilt is not left standing — 41.10, 41.14', () => {
    const host = document.createElement('ul')
    const open = document.createComment(REGION_OPEN)
    const close = document.createComment(REGION_CLOSE)
    host.append(open, close)
    document.body.append(host)
    const make = (parent: Node, item: { data: unknown }): Node[] => {
        const row = (parent.ownerDocument as Document).createElement('li')
        row.textContent = String(item.data)
        return [row]
    }
    const list = new List(
        { open, close },
        false,
        (item: unknown) => item,
        () => ({
            make,
            mount: (row: Row): Scope => {
                if (row.data !== 'boom') return new Scope()
                replaceRow(row, make as never, row.at)
                throw new Error('boom')
            },
            update: noUpdate,
            reindex: noUpdate,
        }),
    )
    expect(() => updateList(list, ['boom'])).toThrow('boom')
    updateList(list, ['x'])
    expect(host.textContent).toBe('x')
    host.remove()
})
