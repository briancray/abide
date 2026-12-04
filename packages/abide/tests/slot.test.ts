// 32.18 — `<slot/>`, END TO END. A caller writes markup between a component's tags, the child
// decides where it goes, and the two halves of that sentence live in different files — which is
// the whole difficulty: the MARKUP belongs to the child's document position and the BINDINGS in
// it belong to the caller's scope.
//
// SO THE ASSERTIONS ARE IN PAIRS. A slot that only rendered would pass every string test here
// and be dead: the caller's button, the caller's value, and the caller's `{#if}` all have to go
// on working after they have been mounted inside somebody else's region.

import { afterAll, expect, test } from 'bun:test'

import { parseAbide } from '#compiler'

import { click } from './click.ts'
import { removeTemporaryModules } from './temporaryModule.ts'
import { closeTyped, renderPage } from './typed.ts'

afterAll(closeTyped)
afterAll(removeTemporaryModules)

// The layout shape: chrome of its own, and the caller's markup in the middle of it.
const CARD = `<script>
import { props } from '@abide/abide'

const { title } = props<{ title: string }>()
</script>

<section class="card"><h2>{title}</h2><div class="body"><slot/></div></section>`

// 32.18's second row: children, or a fallback where the caller wrote none.
const NOTE = `<aside><slot>nothing yet</slot></aside>`

// THE REVERT: the throw this replaced — `<Card>` with children was a compile error naming 32.18.
test('a caller writes markup between the tags and the child places it — 32.18', async () => {
    const { html, mount } = await renderPage(
        `<script>
import { reactive } from '@abide/abide'
import Card from './Card.abide'

let clicks = reactive(0)
</script>

<Card title="Totals"><p id="count">{clicks} so far</p><button id="bump" onclick={() => { clicks = clicks + 1 }}>+</button></Card>`,
        { Card: CARD },
    )

    // The child's chrome is around the caller's markup, and the caller's markup is where the
    // child put it rather than where it was written.
    expect(html).toContain('<h2>Totals</h2>')
    expect(html).toContain('<p id="count">0 so far</p>')
    expect(html.indexOf('class="body"')).toBeLessThan(
        html.indexOf('id="count"'),
    )

    // AND IT IS ALIVE. The binding and the listener are the CALLER's, mounted into a region the
    // child owns — which is the half a string assertion cannot see.
    mount()
    click('#bump')
    expect(document.querySelector('#count')?.textContent).toBe('1 so far')
})

test('a slot with no children renders its fallback — 32.18', async () => {
    const { html } = await renderPage(
        `<script>
import Note from './Note.abide'
</script>

<Note/>`,
        { Note: NOTE },
    )
    expect(html).toContain('nothing yet')
})

test('children given win over the fallback — 32.18', async () => {
    const { html } = await renderPage(
        `<script>
import Note from './Note.abide'
</script>

<Note><em id="mine">mine</em></Note>`,
        { Note: NOTE },
    )
    expect(html).toContain('<em id="mine">mine</em>')
    expect(html).not.toContain('nothing yet')
})

// A REGION INSIDE THE SLOT, which is where the addressing is easiest to get wrong: the arm's
// paths are counted from the slot's anchors, and the slot's from the child's.
test('a block inside the children swaps where the child put it — 32.12, 32.18', async () => {
    const { mount } = await renderPage(
        `<script>
import { reactive } from '@abide/abide'
import Card from './Card.abide'

let open = reactive(false)
</script>

<Card title="Details"><button id="toggle" onclick={() => { open = !open }}>toggle</button>{#if open}<p id="shown">shown</p>{/if}</Card>`,
        { Card: CARD },
    )

    mount()
    expect(document.querySelector('#shown')).toBeNull()
    click('#toggle')
    expect(document.querySelector('#shown')?.textContent).toBe('shown')
    click('#toggle')
    expect(document.querySelector('#shown')).toBeNull()
})

// THE CHILD BUILT IN THE BROWSER, which is the lane where the caller's markup is not in the
// document at all: a row the client grew has no server markup behind it, so the child fills its
// own region (32.17) and the slot has to fill from the record the caller handed over.
// 33.16 — `children` is never declared, so passing it twice is a mistake with a silent shape:
// two keys of the same name in one record literal, the last one winning.
test('children as an attribute beside a body is refused — 33.16', async () => {
    const source = `<script>
import Note from './Note.abide'
</script>

<Note children="one">two</Note>`
    // Refused as the file is read, so the formatter and the language server see it too.
    expect(() => parseAbide(source)).toThrow('RULEBOOK 33.16')
})

test('a child grown in the browser fills its slot from the caller — 32.17, 32.18', async () => {
    const { mount } = await renderPage(
        `<script>
import { reactive } from '@abide/abide'
import Card from './Card.abide'

let rows = reactive<string[]>([])
</script>

<button id="add" onclick={() => { rows = [...rows, 'one'] }}>add</button>
{#for row of rows}<Card title="Row"><span class="grown">{row}</span></Card>{/for}`,
        { Card: CARD },
    )

    mount()
    expect(document.querySelectorAll('.grown').length).toBe(0)
    click('#add')
    expect(document.querySelectorAll('.grown').length).toBe(1)
    expect(document.querySelector('.grown')?.textContent).toBe('one')
    // The child's own chrome came with it, so the fill is the whole template rather than the
    // slot's contents dropped into an empty region.
    expect(document.querySelector('.card h2')?.textContent).toBe('Row')
})

// 32.17 — A COMPONENT NAMED FOR A SPECIAL ELEMENT IS STILL A COMPONENT. Every tag was folded to lower
// case for the special-element checks, so `<Slot/>` rendered the caller's children in place of the
// component, `<Window/>` was taken for a listener target and drew nothing, and `<Title/>` read its
// children as text. THE REVERT: fold every tag in `parseAbide` (`tag.name.toLowerCase()` for
// `foldedTag`), and none of the three paragraphs is in the page.
test('a component named Slot, Window or Title is the component, not the element — 32.17', async () => {
    const { html } = await renderPage(
        `<script>
import Slot from './Slot.abide'
import Title from './Title.abide'
import Window from './Window.abide'
</script>

<Slot />
<Window />
<Title />`,
        {
            Slot: '<p id="slot">slot</p>',
            Title: '<p id="title">title</p>',
            Window: '<p id="window">window</p>',
        },
    )
    expect(html).toContain('<p id="slot">slot</p>')
    expect(html).toContain('<p id="window">window</p>')
    expect(html).toContain('<p id="title">title</p>')
})

// 39.4, 39.5 — A COMPONENT IN ANOTHER'S SLOT MOUNTS AFTER IT, so its keyed head wins on the server as
// it does in the browser. The child's head was pushed once its whole body had rendered, by which time
// what it held between its tags had pushed theirs: the server painted the outer `<title>` and the
// browser wrote the inner one on its first change. THE REVERT: take `renderComponent`'s head slot
// after `setUpComponent` rather than before, and the title is Outer.
test('a component in another one’s slot wins the title on the server too — 39.4, 39.5', async () => {
    const { html } = await renderPage(
        `<script>
import Inner from './Inner.abide'
import Outer from './Outer.abide'
</script>

<Outer><Inner /></Outer>`,
        {
            Inner: '<head><title>Inner</title></head><p>inner</p>',
            Outer: '<head><title>Outer</title></head><section><slot /></section>',
        },
    )
    expect(html).toContain('<title>Inner</title>')
    expect(html).not.toContain('<title>Outer</title>')
})
