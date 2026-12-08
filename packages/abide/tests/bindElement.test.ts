// 32.9 — THE NODE, WHERE THE VALUE IS NOT ENOUGH. Focus, `scrollIntoView`, a measurement, a
// canvas, a third-party widget: the handful of things a page cannot express as a value need the
// real element, and this is how it arrives.
//
// THE DISPOSER IS THE HALF WORTH TESTING. Both forms hand the node over and a test that only
// reads it back passes against a binding that never tears anything down — so what a widget
// actually depends on is asserted through a region that LEAVES.

import { afterAll, expect, test } from 'bun:test'

import { emitClient, parseAbide } from '#compiler'
import { flushSync } from '#shared'
import { UNEXPECTED } from '#shared/UNEXPECTED.ts'
import { holdWhileLeaving, leave } from '#ui/leave.ts'

import { click } from './click.ts'
import { removeTemporaryModules } from './temporaryModule.ts'
import { closeTyped, mountPage } from './typed.ts'

afterAll(closeTyped)
afterAll(removeTemporaryModules)

// THE REVERT: what this replaced. `bind:element=""` was written into the markup — inert, ignored
// by a browser, and the node never reached anything.
test('a callback is handed the node, and the server writes no attribute — 32.9', async () => {
    const { html } = await mountPage(`<script>
import { reactive } from '@abide/abide'

let tag = reactive('')
</script>

<input id="field" bind:element={(node) => { tag = node.tagName }}>
<p id="seen">{tag}</p>`)

    expect(html).not.toContain('bind:element')
    flushSync()
    expect(document.querySelector('#seen')?.textContent).toBe('INPUT')
})

test('a Reactive takes the node — 32.9', async () => {
    await mountPage(`<script>
import { reactive } from '@abide/abide'

let field = reactive<HTMLInputElement>()
let note = reactive('')
</script>

<input id="field" bind:element={field} value="typed">
<button id="read" onclick={() => { note = field.value }}>read</button>
<p id="seen">{note}</p>`)

    click('#read')
    expect(document.querySelector('#seen')?.textContent).toBe('typed')
})

// 32.9's `Disposer`, which is what a third-party widget wants: set up where the node arrives and
// torn down where it goes. THE REVERT: drop the `stops.push` and the count stays at 0 — the
// widget is left running over nodes that have left the document.
test('the disposer runs when the region holding the node leaves — 32.9', async () => {
    ;(globalThis as { __TORN__?: number }).__TORN__ = 0
    await mountPage(`<script>
import { reactive } from '@abide/abide'

let open = reactive(true)
</script>

<button id="toggle" onclick={() => { open = !open }}>toggle</button>
{#if open}<div id="widget" bind:element={() => () => { (globalThis as { __TORN__?: number }).__TORN__ = ((globalThis as { __TORN__?: number }).__TORN__ ?? 0) + 1 }}>widget</div>{/if}`)

    expect(document.querySelector('#widget')).not.toBeNull()
    expect((globalThis as { __TORN__?: number }).__TORN__).toBe(0)
    click('#toggle')
    expect(document.querySelector('#widget')).toBeNull()
    expect((globalThis as { __TORN__?: number }).__TORN__).toBe(1)
})

// 32.9 — A LIST IS EACH OF ITS CALLBACKS: every one handed the node and every `Disposer` run when
// it leaves, in the list's order. THE REVERT: hand a list over as one value
// (`handOver(element, value)` for an array too); nothing in it is called, and the log reads `` and
// `` where it reads `ab` and `AB`.
test('a list hands the node to each, and runs each disposer — 32.9', async () => {
    ;(globalThis as { __LOG__?: string }).__LOG__ = ''
    await mountPage(`<script>
import { reactive } from '@abide/abide'

let open = reactive(true)
const log = (entry: string) => () => {
    ;(globalThis as { __LOG__?: string }).__LOG__ += entry
    return () => { (globalThis as { __LOG__?: string }).__LOG__ += entry.toUpperCase() }
}
</script>

<button id="toggle" onclick={() => { open = !open }}>toggle</button>
{#if open}<div id="widget" bind:element={[log('a'), log('b')]}>widget</div>{/if}`)

    flushSync()
    expect((globalThis as { __LOG__?: string }).__LOG__).toBe('ab')
    click('#toggle')
    expect((globalThis as { __LOG__?: string }).__LOG__).toBe('abAB')
})

// 32.38 — AN EXIT: a `Disposer` handing back a thenable keeps the element in the document until it
// settles, which is where `element.animate(…).finished` goes. An arm's swap and a row the reconcile
// drops both hold it, and the arm's replacement is in place beside it meanwhile. THE REVERT: have
// `leave` remove the node whatever is leaving; `#leaving` is gone at the swap, where it is due to
// stay until the exit settles.
test('a disposer handing back a thenable holds the element until it settles — 32.38', async () => {
    const exits: (() => void)[] = []
    ;(globalThis as { __EXIT__?: () => Promise<void> }).__EXIT__ = () =>
        new Promise<void>((done) => exits.push(done))
    await mountPage(`<script>
import { reactive } from '@abide/abide'

let open = reactive(true)
let rows = reactive([1, 2, 3])
const exit = () => () => (globalThis as { __EXIT__?: () => Promise<void> }).__EXIT__?.()
</script>

<button id="toggle" onclick={() => { open = !open }}>toggle</button>
<button id="drop" onclick={() => { rows = [1, 3] }}>drop</button>
{#if open}<p id="leaving" bind:element={exit}>arm</p>{:else}<p id="arrived">other</p>{/if}
<ul>{#for row of rows key row}<li id={\`row\${row}\`} bind:element={exit}>{row}</li>{/for}</ul>`)

    click('#toggle')
    expect(document.querySelector('#leaving')).not.toBeNull()
    expect(document.querySelector('#arrived')).not.toBeNull()
    click('#drop')
    expect(document.querySelector('#row2')).not.toBeNull()
    expect(exits.length).toBe(2)
    for (const done of exits) done()
    await Promise.resolve()
    await Promise.resolve()
    expect(document.querySelector('#leaving')).toBeNull()
    expect(document.querySelector('#row2')).toBeNull()
    expect(document.querySelector('#row3')).not.toBeNull()
})

// 32.66 THROUGH A COMPONENT SWAPPED IN ITS REGION (32.35): the leaving one's exit holds `#first`
// while the arriving one asks whether the region is empty. THE REVERT, run: drop the anchor move
// from `emptyRegion`; the held `#first` reads as painted markup and `#second` never builds.
test('a component swapped in while the last one is leaving builds its own markup — 32.66', async () => {
    const exits: (() => void)[] = []
    ;(globalThis as { __EXIT__?: () => Promise<void> }).__EXIT__ = () =>
        new Promise<void>((done) => exits.push(done))
    await mountPage(
        `<script>
import { reactive } from '@abide/abide'
import First from './First.abide'
import Second from './Second.abide'

let count = reactive(0)
let swapped = reactive(false)
let Shown = reactive(() => (swapped ? Second : First))
</script>

<button id="swap" onclick={() => { swapped = true }}>swap</button>
<button id="bump" onclick={() => { count = count + 1 }}>bump</button>
<div id="host"><Shown count={count}/></div>`,
        {
            First: `<script>
const exit = () => () => (globalThis as { __EXIT__?: () => Promise<void> }).__EXIT__?.()
</script>

<p id="first" bind:element={exit}>first</p>`,
            Second: `<script>
import { props } from '@abide/abide'

const { count } = props<{ count: number }>()
</script>

<p id="second">{count}</p>`,
        },
    )

    click('#swap')
    expect(document.querySelector('#first')).not.toBeNull()
    expect(document.querySelector('#second')?.textContent).toBe('0')
    click('#bump')
    expect(document.querySelector('#second')?.textContent).toBe('1')
    for (const done of exits) done()
    await Promise.resolve()
    await Promise.resolve()
    expect(document.querySelector('#first')).toBeNull()
    expect(document.querySelector('#second')?.textContent).toBe('1')
})

// 32.38 — UNTIL THE LAST EXIT SETTLES, where an arm holds two elements leaving, or one element two exits.
// THE REVERT: key `LEAVING` by its element and remove what one exit held; the arm is gone as its first
// settles.
test('an arm holding two exits stays until both settle — 32.38', async () => {
    const exits: (() => void)[] = []
    ;(globalThis as { __EXIT__?: () => Promise<void> }).__EXIT__ = () =>
        new Promise<void>((done) => exits.push(done))
    await mountPage(`<script>
import { reactive } from '@abide/abide'

let open = reactive(true)
const exit = () => () => (globalThis as { __EXIT__?: () => Promise<void> }).__EXIT__?.()
</script>

<button id="toggle" onclick={() => { open = !open }}>toggle</button>
{#if open}<div id="arm"><p bind:element={exit}>a</p><p bind:element={exit}>b</p></div>{/if}`)
    click('#toggle')
    expect(exits.length).toBe(2)
    exits[0]?.()
    await Promise.resolve()
    await Promise.resolve()
    expect(document.querySelector('#arm')).not.toBeNull()
    exits[1]?.()
    await Promise.resolve()
    await Promise.resolve()
    expect(document.querySelector('#arm')).toBeNull()
})

// 32.38 — AND ONE ELEMENT WITH TWO. THE REVERT is the same: the second exit's record replaces the first's,
// and the element goes as either settles.
test('an element with two exits stays until both settle — 32.38', async () => {
    const element = document.body.appendChild(document.createElement('p'))
    const first = Promise.withResolvers<void>()
    const second = Promise.withResolvers<void>()
    holdWhileLeaving(element, first.promise)
    holdWhileLeaving(element, second.promise)
    leave(element)
    second.resolve()
    await Bun.sleep(1)
    expect(element.isConnected).toBe(true)
    first.resolve()
    await Bun.sleep(1)
    expect(element.isConnected).toBe(false)
})

// 32.38 THROUGH AN EMPTIED LIST, which clears its region in one write where nothing is leaving.
// THE REVERT, run: drop `anyLeaving()` from `emptyRegion`'s guard; every row is gone at the
// clear, where each is due to stay until its exit settles.
test('an emptied list holds a leaving row until its exit settles — 32.38', async () => {
    const exits: (() => void)[] = []
    ;(globalThis as { __EXIT__?: () => Promise<void> }).__EXIT__ = () =>
        new Promise<void>((done) => exits.push(done))
    await mountPage(`<script>
import { reactive } from '@abide/abide'

let rows = reactive([1, 2, 3])
const exit = () => () => (globalThis as { __EXIT__?: () => Promise<void> }).__EXIT__?.()
</script>

<button id="empty" onclick={() => { rows = [] }}>empty</button>
<ul>{#for row of rows key row}<li id={\`row\${row}\`} bind:element={exit}>{row}</li>{/for}</ul>`)

    click('#empty')
    expect(document.querySelectorAll('ul li').length).toBe(3)
    expect(exits.length).toBe(3)
    for (const done of exits) done()
    await Promise.resolve()
    await Promise.resolve()
    expect(document.querySelectorAll('ul li').length).toBe(0)
})

// 32.68 — CONNECTED WHEN HANDED OVER. `focus()`, `scrollIntoView()` and a layout read do nothing
// on a detached node, and a region's build makes its nodes before it inserts them. Every shape
// a node arrives in by a build: an arm, a row a list grew by, a row in a list an arm built, and a
// component an arm built. THE REVERT: call the callback from `bindElement` directly, and every
// one of these reads `false`.
test('a callback is handed a node already in the document — 32.68', async () => {
    const seen: string[] = []
    ;(globalThis as { __CONNECTED__?: string[] }).__CONNECTED__ = seen
    await mountPage(`<script>
import { reactive } from '@abide/abide'

let open = reactive(false)
let items = reactive([1])
const note = (name: string) => (node: Element) => {
    ;(globalThis as { __CONNECTED__?: string[] }).__CONNECTED__?.push(name + ':' + node.isConnected)
}
</script>

{#component Child()}<i bind:element={note('component')}>child</i>{/component}
<button id="open" onclick={() => { open = true }}>open</button>
<button id="grow" onclick={() => { items = [...items, items.length + 1] }}>grow</button>
{#for item of items key item}<b bind:element={note('row')}>{item}</b>{/for}
{#if open}<input id="field" bind:element={note('arm')}>{#for item of items key item}<s bind:element={note('armed row')}>{item}</s>{/for}<Child />{/if}`)

    seen.length = 0
    click('#open')
    click('#grow')
    expect(seen.toSorted()).toEqual(
        [
            'arm:true',
            'armed row:true',
            'component:true',
            'row:true',
            'armed row:true',
        ].toSorted(),
    )
})

test('a callback can focus the node an arm just built — 32.68', async () => {
    await mountPage(`<script>
import { reactive } from '@abide/abide'

let open = reactive(false)
</script>

<button id="open" onclick={() => { open = true }}>open</button>
{#if open}<input id="field" bind:element={(node) => (node as HTMLInputElement).focus()}>{/if}`)

    click('#open')
    expect(document.activeElement?.id).toBe('field')
})

// 32.68 — AND WHOLE: what the element holds has built. A form whose `<input>` comes from an
// `<Input>` component, focused from the form's callback, is the shape an app wrote. THE REVERT,
// run: push the element units ahead of the regions in `emitRegion`, and the form is handed over
// before its `<Input>` builds — `input=false`, and nothing is focused.
test('a callback is handed a node whose components have built — 32.68', async () => {
    await mountPage(
        `<script>
import { reactive } from '@abide/abide'
import Input from './Input.abide'

let open = reactive(false)
let draft = reactive('')
</script>

<button id="open" onclick={() => { open = true }}>open</button>
{#if open}<form bind:element={(form) => form.querySelector('input')?.focus()}><Input bind:value={draft}/></form>{/if}`,
        {
            Input: `<script>
import { props } from '@abide/abide'

const { value = '' } = props<{ value?: string }>()
</script>

<input id="composer" bind:value={value}>`,
        },
    )

    click('#open')
    expect(document.activeElement?.id).toBe('composer')
})

// 32.69 — THE REVERT: key `bind:element` in `propKeyOf` like any `bind:`; the tag builds, and the
// callback is passed as a prop named `element` that nothing calls.
test('bind:element on a component is refused — 32.69', () => {
    let refused = 'parsed'
    try {
        emitClient(parseAbide('<Input bind:element={(node) => node.focus()}/>'))
    } catch (thrown) {
        refused = (thrown as Error).message
    }
    expect(refused).toContain('RULEBOOK 32.69')
})

// 32.99 — A SPREAD CARRIES AN ELEMENT BINDING under `bind:element`: handed the connected node at mount,
// written as no attribute, and its `Disposer` run when the region leaves — what lets a behavior
// set a property or place a popover from inside the one spread. THE REVERT: drop the
// `bindSpreadElement` call `emitClient` makes for a spread; the log stays `` where `c` is due.
test("a spread's bind:element is handed the node, and its disposer runs when it leaves — 32.99", async () => {
    ;(globalThis as { __SPREAD__?: string }).__SPREAD__ = ''
    const { html } = await mountPage(`<script>
import { reactive } from '@abide/abide'

let open = reactive(true)
const parts = {
    'data-box': 'box',
    'bind:element': (node: Element) => {
        ;(globalThis as { __SPREAD__?: string }).__SPREAD__ += node.isConnected ? 'c' : 'x'
        return () => { (globalThis as { __SPREAD__?: string }).__SPREAD__ += 'C' }
    },
}
</script>

<button id="toggle" onclick={() => { open = !open }}>toggle</button>
{#if open}<div id="widget" {...parts}>widget</div>{/if}`)

    expect(html).not.toContain('bind:element')
    flushSync()
    expect(document.querySelector('#widget')?.getAttribute('data-box')).toBe(
        'box',
    )
    expect((globalThis as { __SPREAD__?: string }).__SPREAD__).toBe('c')
    click('#toggle')
    expect((globalThis as { __SPREAD__?: string }).__SPREAD__).toBe('cC')
})

// 32.99 — A SPREAD THAT COMES TO CARRY A BINDING IS HANDED THE ELEMENT THEN, and one that stops
// carrying it runs its disposer. THE REVERT: return from `bindSpreadElement` where the value carries
// no binding at mount; the log stays `` where `c` is due.
test('a spread that comes to carry a bind:element binds it, and disposes it when it stops — 32.99', async () => {
    ;(globalThis as { __LATE__?: string }).__LATE__ = ''
    await mountPage(`<script>
import { reactive } from '@abide/abide'

let open = reactive(false)
const parts = {
    'bind:element': (node: Element) => {
        ;(globalThis as { __LATE__?: string }).__LATE__ += node.isConnected ? 'c' : 'x'
        return () => { (globalThis as { __LATE__?: string }).__LATE__ += 'C' }
    },
}
</script>

<button id="late-toggle" onclick={() => { open = !open }}>toggle</button>
<div id="late" {...(open ? parts : {})}>widget</div>`)
    flushSync()
    expect((globalThis as { __LATE__?: string }).__LATE__).toBe('')
    click('#late-toggle')
    flushSync()
    expect((globalThis as { __LATE__?: string }).__LATE__).toBe('c')
    click('#late-toggle')
    flushSync()
    expect((globalThis as { __LATE__?: string }).__LATE__).toBe('cC')
})

// 32.99, 32.117 — A SPREAD OVER A VALUE NOT YET LANDED WAITS FOR IT rather than throwing out of the
// mount, and writes and binds once it lands. THE REVERT: read the spread outside its watch, as
// `bindSpreadElement` did; the mount throws `NotLanded`.
test('a spread over a value not landed mounts, and binds when it lands — 32.99', async () => {
    ;(globalThis as { __LANDED__?: string }).__LANDED__ = ''
    await mountPage(`<script>
import { reactive } from '@abide/abide'

const deal = reactive(new Promise<string>((resolve) => {
    ;(globalThis as { __LAND__?: (name: string) => void }).__LAND__ = resolve
}))
const part = (name: string) => ({
    'data-deal': name,
    'bind:element': () => { (globalThis as { __LANDED__?: string }).__LANDED__ += name },
})
</script>

<div id="landing" {...part(deal.get())}>deal</div>`)
    flushSync()
    expect(document.querySelector('#landing')?.getAttribute('data-deal')).toBe(
        null,
    )
    ;(globalThis as { __LAND__?: (name: string) => void }).__LAND__?.('acme')
    await Bun.sleep(0)
    flushSync()
    expect(document.querySelector('#landing')?.getAttribute('data-deal')).toBe(
        'acme',
    )
    expect((globalThis as { __LANDED__?: string }).__LANDED__).toBe('acme')
})

// 32.99 — EVERY `bind:element` AN ELEMENT CARRIES IS HANDED IT, written or spread, in source order,
// none replacing another: two parts and a ref on one element all reach it. THE REVERT: drop the
// `bindSpreadElement` call `emitClient` makes for a spread; the log reads `w` where `wab` is due.
test('a written bind:element and two spread ones are each handed the element, in source order — 32.99', async () => {
    ;(globalThis as { __ORDER__?: string }).__ORDER__ = ''
    await mountPage(`<script>
const log = (mark: string) => (node: Element) => {
    ;(globalThis as { __ORDER__?: string }).__ORDER__ += node.id === 'both' ? mark : '?'
}
const first = { 'bind:element': log('a') }
const second = { 'bind:element': log('b') }
</script>

<div id="both" bind:element={log('w')} {...first} {...second}></div>`)
    flushSync()
    expect((globalThis as { __ORDER__?: string }).__ORDER__).toBe('wab')
})

// 50.23, 50.48, 49.12 — WHAT A PART NEEDS IN THE MARKUP, THE SERVER WRITES: a hint's description and
// a popover's `popover`, there before any script runs, and an attribute the element writes itself
// beats the part's (33.12). THE REVERT: drop `aria-description` from `tip`'s part; the markup holds
// only `data-tooltip-anchor`.
test('the server writes a tip part’s aria-description and a popover part’s popover, and an explicit one wins — 50.23, 50.48', async () => {
    const { html } = await mountPage(`<script>
import { popover, tooltip } from '@abide/abide'
</script>

<button id="tipped" {...tooltip.tip('Saves the deal')}>Save</button>
<button id="own" aria-description="Mine" {...tooltip.tip('Saves the deal')}>Save</button>
<div id="floating" {...popover().popover}>panel</div>`)
    expect(html).toContain('aria-description="Saves the deal"')
    expect(html).toContain('aria-description="Mine"')
    expect(html).not.toContain('bind:element')
    expect(html).toMatch(/id="floating"[^>]*popover="manual"/)
})

// 32.109 — A LISTENER IS ADDED BESIDE ANOTHER OF ITS EVENT, NEVER INSTEAD OF IT: a written one and
// two spreads' all run on one click — the written one first, then the spreads' in source order — so a
// part's `onclick` survives an app's own. THE REVERT: count an `on<event>` among the names
// `explicitNames` hands a spread; the button runs `w` alone where `wab` is due.
test('a written listener and two spread ones of one event each run, the written one first — 32.109', async () => {
    ;(globalThis as { __CLICKS__?: string }).__CLICKS__ = ''
    await mountPage(`<script>
const log = (mark: string) => () => {
    ;(globalThis as { __CLICKS__?: string }).__CLICKS__ += mark
}
const first = { onclick: log('a') }
const second = { onclick: log('b') }
</script>

<button id="mixed" {...first} onclick={log('w')} {...second}>mixed</button>`)
    flushSync()
    click('#mixed')
    expect((globalThis as { __CLICKS__?: string }).__CLICKS__).toBe('wab')
})

// 32.9 — A CALLBACK MAY BE ASYNC: a widget imported on demand is set up after an await, and its
// `Disposer` arrives later than the node. What the binding owes is the teardown the sync form gets.
type AsyncWidget = { __GATE__?: Promise<void>; __TORN__?: number }
const widget = globalThis as AsyncWidget

const ASYNC_PAGE = `<script>
import { reactive } from '@abide/abide'

type Widget = { __GATE__?: Promise<void>; __TORN__?: number }
let open = reactive(true)
</script>

<button id="toggle" onclick={() => { open = !open }}>toggle</button>
{#if open}<div id="widget" bind:element={async () => {
    await (globalThis as Widget).__GATE__
    return () => { (globalThis as Widget).__TORN__ = ((globalThis as Widget).__TORN__ ?? 0) + 1 }
}}>widget</div>{/if}`

// THE REVERT: hand the callback's answer back only where it is a function (the sync path alone),
// and the promise's disposer is never run — the count stays at 0 after the gate opens.
test('an async callback whose node left before it settled is disposed once it settles — 32.9', async () => {
    const gate = Promise.withResolvers<void>()
    widget.__GATE__ = gate.promise
    widget.__TORN__ = 0
    await mountPage(ASYNC_PAGE)
    flushSync()
    click('#toggle')
    expect(document.querySelector('#widget')).toBeNull()
    expect(widget.__TORN__).toBe(0)
    gate.resolve()
    await Bun.sleep(0)
    expect(widget.__TORN__).toBe(1)
})

// THE REVERT: the same — a settled promise's disposer is never kept, and leaving tears nothing down.
test('an async callback settled while bound is disposed when its node leaves, once — 32.9', async () => {
    const gate = Promise.withResolvers<void>()
    widget.__GATE__ = gate.promise
    widget.__TORN__ = 0
    await mountPage(ASYNC_PAGE)
    flushSync()
    gate.resolve()
    await Bun.sleep(0)
    expect(widget.__TORN__).toBe(0)
    click('#toggle')
    expect(widget.__TORN__).toBe(1)
    click('#toggle')
    click('#toggle')
    await Bun.sleep(0)
    expect(widget.__TORN__).toBe(2)
})

// THE REVERT: leave the promise unwatched, and its rejection reaches no `onError` — an unhandled
// rejection nobody hears.
test('an async callback that rejects is handed to onError — 32.9, 12.6', async () => {
    const report = UNEXPECTED.report
    const reported: unknown[] = []
    UNEXPECTED.report = (error) => reported.push(error)
    try {
        await mountPage(
            `<div bind:element={async () => { throw new Error('the widget failed') }}>widget</div>`,
        )
        flushSync()
        await Bun.sleep(0)
        expect(reported.map((error) => (error as Error).message)).toEqual([
            'the widget failed',
        ])
    } finally {
        UNEXPECTED.report = report
    }
})
