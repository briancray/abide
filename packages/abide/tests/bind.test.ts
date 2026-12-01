// 32.5, 32.7, 32.8 — AN ELEMENT'S PROPERTY AND A VALUE, KEPT IN STEP BOTH WAYS: the server writes the
// value standing at render into the tag, and the client binds the property where the server left it.

import { afterAll, expect, test } from 'bun:test'

import { File as EmulatedFile } from 'happy-dom'

import { emitClient, parseAbide } from '#compiler'
import { flushSync } from '#shared'

import { removeTemporaryModules } from './temporaryModule.ts'
import {
    clientOf,
    closeTyped,
    mountPage,
    refusal,
    renderPage,
} from './typed.ts'

afterAll(closeTyped)
afterAll(removeTemporaryModules)

const PAGE = `<script>
import { reactive } from '@abide/abide'

let name = reactive('ada')
let age = reactive(36)
let subscribed = reactive(true)
let size = reactive('m')
let toppings = reactive(['cheese'])
let open = reactive(false)
</script>

<input id="name" bind:value={name}>
<input id="age" type="number" bind:value={age}>
<input id="subscribed" type="checkbox" bind:checked={subscribed}>
<input id="s" type="radio" value="s" bind:group={size}>
<input id="m" type="radio" value="m" bind:group={size}>
<input id="cheese" type="checkbox" value="cheese" bind:group={toppings}>
<input id="olives" type="checkbox" value="olives" bind:group={toppings}>
<details id="more" bind:open={open}><summary>more</summary></details>
<p id="out">{name} {age} {subscribed} {size} {toppings.join(',')} {open}</p>`

async function mounted(): Promise<string> {
    return (await mountPage(PAGE)).html
}

// the emulator's own `File`: the global is Bun's, which its `DataTransfer` does not take
const DomFile = EmulatedFile as unknown as typeof File

const input = (id: string) => document.getElementById(id) as HTMLInputElement
const out = () => document.getElementById('out')?.textContent

// 32.5, 32.7, 32.8 — THE SERVER WRITES WHAT STANDS AT RENDER, as the attribute each property
// reflects, and writes no `bind:` attribute at all. THE REVERT: drop the `bound` arm from
// `classifyAttributes`; the tag carries `bind:value="ada"` and no `value`.
test('the server writes a bind as the attribute its property reflects — 32.5, 32.7', async () => {
    const html = await mounted()
    expect(html).toContain('<input id="name" value="ada">')
    expect(html).toContain('<input id="subscribed" type="checkbox" checked>')
    expect(html).toContain('<input id="m" type="radio" value="m" checked>')
    expect(html).toContain('<input id="s" type="radio" value="s">')
    expect(html).toContain(
        '<input id="cheese" type="checkbox" value="cheese" checked>',
    )
    expect(html).not.toContain('bind:')
})

// 32.5 — THE READER'S INPUT IS WRITTEN BACK, and a number stays a number; the value's own writes move
// the property. THE REVERT: drop the listener from `bindProperty`; typing leaves the value at "ada".
test('bind:value reads the property and writes it back on input — 32.5', async () => {
    await mounted()
    const name = input('name')
    name.value = 'grace'
    name.dispatchEvent(new Event('input'))
    const age = input('age')
    age.value = '40'
    age.dispatchEvent(new Event('input'))
    flushSync()
    expect(out()).toStartWith('grace 40 ')
})

// 32.5, 31.8 — A PATH INTO A VALUE IS WRITTEN THROUGH, as `contact.address.city = v` is: the binding
// is handed the path's read and its write. THE REVERT: drop `boundPath` from `Lowering.reference`;
// the binding is handed the city as a string, and what is typed never reaches the value.
test('bind:value on a path into a value writes the path — 32.5, 31.8', async () => {
    const { html } = await mountPage(`<script>
import { reactive } from '@abide/abide'

let contact = reactive({ name: 'Ada', address: { city: 'London' } })
</script>

<input id="city" bind:value={contact.address.city}>
<p id="out">{contact.name} {contact.address.city}</p>`)
    expect(html).toContain('value="London"')
    input('city').value = 'Paris'
    input('city').dispatchEvent(new Event('input'))
    flushSync()
    expect(out()).toBe('Ada Paris')
})

// 32.5, 31.8 — A STEP IS ANY IDENTIFIER, not an ASCII one. THE REVERT: test a step against
// `[A-Za-z_$][\w$]*`; the bind is lowered as a plain read and the server writes `value=""`.
test('bind:value on a path whose step is spelled outside ASCII writes the path — 32.5, 31.8', async () => {
    const { html } = await mountPage(`<script>
import { reactive } from '@abide/abide'

let contact = reactive({ ñame: 'Ada' })
</script>

<input id="city" bind:value={contact.ñame}>
<p id="out">{contact.ñame}</p>`)
    expect(html).toContain('value="Ada"')
    input('city').value = 'Zoë'
    input('city').dispatchEvent(new Event('input'))
    flushSync()
    expect(out()).toBe('Zoë')
})

// 32.5, 31.8 — A COMPUTED SEGMENT IS PART OF THE PATH, and its key is read when the input writes, so
// the write lands on the entry the key names then and the read follows the key. THE REVERT: hold
// `boundPath` to names and dots; the server writes `value=""`, and past that `#out` stays at `1 2`.
test('bind:value through a computed key writes the entry the key names — 32.5, 31.8', async () => {
    const { html } = await mountPage(`<script>
import { reactive } from '@abide/abide'

let params = reactive({ a: 1, b: 2 })
const sliders = [{ k: 'a' as const }, { k: 'b' as const }]
let key = reactive<'a' | 'b'>('b')
</script>

{#for s of sliders key s.k}<input id={'f' + s.k} type="range" bind:value={params[s.k]}>{/for}
<input id="top" type="range" bind:value={params[key]}>
<button id="flip" onclick={() => { key = 'a' }}>flip</button>
<p id="out">{params.a} {params.b}</p>`)
    expect(html).toContain('id="top" type="range" value="2"')
    input('fa').value = '7'
    input('fa').dispatchEvent(new Event('input'))
    flushSync()
    expect(out()).toBe('7 2')
    input('top').value = '9'
    input('top').dispatchEvent(new Event('input'))
    flushSync()
    expect(out()).toBe('7 9')
    document.getElementById('flip')?.click()
    flushSync()
    expect(input('top').value).toBe('7')
    input('top').value = '4'
    input('top').dispatchEvent(new Event('input'))
    flushSync()
    expect(out()).toBe('4 9')
})

// 32.76 — AN OPTIONAL STEP IS REFUSED, where it compiled to the read and wrote nothing back. A `?.`
// inside a computed key is the key's own read and binds. THE REVERT: drop the `QuestionDotToken`
// arm from `boundPath`; `params?.a` compiles.
test('a bind through an optional step is refused — 32.76', async () => {
    const page = (operand: string) =>
        clientOf(`<script>
import { reactive } from '@abide/abide'
let params = reactive<{ a: number } | undefined>({ a: 1 })
let keys = reactive<{ k: 'a' } | undefined>({ k: 'a' })
</script>
<input bind:value={${operand}}>`)
    expect(await refusal(page('params?.a'))).toContain('RULEBOOK 32.76')
    expect(await refusal(page('params![keys?.k ?? "a"]'))).toBe('')
})

// 32.7 — A BOOLEAN BIND IS A BOOLEAN, both ways.
test('bind:checked and bind:open are booleans both ways — 32.7', async () => {
    await mounted()
    const box = input('subscribed')
    expect(box.checked).toBe(true)
    box.checked = false
    box.dispatchEvent(new Event('change'))
    const details = document.getElementById('more') as HTMLDetailsElement
    details.open = true
    details.dispatchEvent(new Event('toggle'))
    flushSync()
    expect(out()).toContain(' false m cheese true')
    expect(box.hasAttribute('checked')).toBe(false)
})

// 32.8 — A GROUP COMPARES AGAINST EACH INPUT'S OWN VALUE: a radio group holds the one chosen, and a
// checkbox group the list of those checked, in the order they were.
test('bind:group holds the radio chosen, or the boxes checked — 32.8', async () => {
    await mounted()
    const small = input('s')
    small.checked = true
    small.dispatchEvent(new Event('change'))
    const olives = input('olives')
    olives.checked = true
    olives.dispatchEvent(new Event('change'))
    flushSync()
    expect(out()).toContain(' s cheese,olives ')
    expect(input('m').checked).toBe(false)
    expect(input('s').getAttribute('group')).toBeNull()
})

// 32.117 — IN THE BROWSER, A MEMBER NOT LANDED KEEPS WHAT IT LAST WROTE, as a slot does (32.23), and
// its siblings are still written. THE REVERT: drop the \`held\` loop from \`bindSpread\`; the title
// written before is removed while the member is in flight — \`null\` where 'north' is due.
test('a spread member in flight keeps its attribute, and its siblings are written — 32.117', async () => {
    const { mount } = await renderPage(`<script>
import { NotLanded, reactive } from '@abide/abide'

let place = reactive<string | undefined>('north')
let count = reactive(1)
const part = {
    get title() {
        if (place === undefined) throw new NotLanded({}, 'place')
        return place
    },
    get 'data-count'() {
        return String(count)
    },
}
</script>

<p id="held" {...part}>p</p>
<button id="lose" onclick={() => { place = undefined; count = 2 }}>lose</button>`)
    mount()
    const held = document.getElementById('held') as HTMLElement
    expect(held.getAttribute('title')).toBe('north')
    ;(document.getElementById('lose') as HTMLElement).click()
    flushSync()
    expect([
        held.getAttribute('title'),
        held.getAttribute('data-count'),
    ]).toEqual(['north', '2'])
})

const SPREAD = `<script>
import { reactive } from '@abide/abide'

let attrs = reactive<Record<string, unknown>>({ title: 'first', 'data-kind': 'card', hidden: false, id: 'ignored' })
</script>

<div id="card" {...attrs}>card</div>
<button id="swap" onclick={() => { attrs = { title: 'second', hidden: true } }}>swap</button>`

// 32.11 — AN ELEMENT'S SPREAD IS WRITTEN BY THE SERVER AND KEPT WRITTEN BY THE CLIENT: a key the tag
// names itself is the tag's, `false` writes nothing, `true` is bare, and a key the value stops
// carrying is removed. THE REVERT: skip `removeAttribute` in `bindSpread`; `data-kind` outlives the
// value that carried it.
test('a spread writes attributes, and keeps them in step with the value — 32.11', async () => {
    const { html, mount } = await renderPage(SPREAD)
    expect(html).toContain(
        '<div id="card" title="first" data-kind="card">card</div>',
    )
    mount()
    ;(document.getElementById('swap') as HTMLElement).click()
    flushSync()
    const card = document.getElementById('card') as HTMLElement
    expect(card.getAttribute('title')).toBe('second')
    expect(card.hasAttribute('hidden')).toBe(true)
    expect(card.hasAttribute('data-kind')).toBe(false)
})

const SPREAD_BUTTON = `<script>
import { props } from '@abide/abide'
const { ...rest } = props<{ value?: string; type?: string }>()
</script>
<button {...rest}><slot/></button>`

const SPREAD_TWICE = `<script>
import Button from './Button.abide'
const ok = { type: 'submit', value: 'confirm' }
const no = { type: 'button', value: 'cancel' }
</script>

{#if ok.type}<div><Button {...ok}>Okay</Button><Button {...no}>Cancel</Button></div>{/if}`

// 32.11 — TWO COMPONENT SPREADS IN ONE ARM share the arm's function body, so the region each is found
// at is named apart. THE REVERT: name it `__spreadAt` for every spread in `emitComponent`; the arm
// declares the one `const` twice and the module does not parse.
test('two component spreads in one {#if} arm each hand their record — 32.11', async () => {
    const { client } = await mountPage(SPREAD_TWICE, { Button: SPREAD_BUTTON })
    expect(() =>
        new Bun.Transpiler({ loader: 'js' }).transformSync(client),
    ).not.toThrow()
    const buttons = [...document.querySelectorAll('button')]
    expect(buttons.map((button) => button.getAttribute('value'))).toEqual([
        'confirm',
        'cancel',
    ])
    expect(buttons.map((button) => button.getAttribute('type'))).toEqual([
        'submit',
        'button',
    ])
})

const SPREAD_LISTENERS = `<script>
import { reactive } from '@abide/abide'

const heard = (globalThis as unknown as { heard: string[] }).heard
let attrs = reactive<Record<string, unknown>>({ onClick: () => heard.push('first'), onfocus: 'text' })
</script>

<p id="target" {...attrs}>target</p>
<button id="next" onclick={() => { attrs = { onclick: () => heard.push('second') } }}>next</button>
<button id="none" onclick={() => { attrs = {} }}>none</button>`

// 32.11 — A FUNCTION UNDER \`on<event>\` IS A LISTENER, any case, replaced when the value hands over
// another and removed when it stops carrying one. THE REVERT: skip \`removeEventListener\` in
// \`bindSpread\`; the click after \`none\` is heard as 'second' again.
//
// 32.4 — A NON-FUNCTION UNDER \`on<event>\` IS NEITHER A LISTENER NOR MARKUP, on the server or the
// client: a string there written as an attribute is an inline handler, script compiled from data.
// THE REVERT: let a non-function \`on<event>\` member fall through to \`attributeText\` in
// \`spreadEntries\`; the server writes \`onfocus="text"\` into the tag.
test('a spread binds its on<event> functions as listeners, and keeps them in step — 32.11', async () => {
    const heard: string[] = []
    ;(globalThis as unknown as { heard: string[] }).heard = heard
    const { html, mount } = await renderPage(SPREAD_LISTENERS)
    expect(html).toContain('<p id="target">target</p>')
    mount()
    const target = document.getElementById('target') as HTMLElement
    expect(target.hasAttribute('onfocus')).toBe(false)
    target.click()
    ;(document.getElementById('next') as HTMLElement).click()
    flushSync()
    target.click()
    ;(document.getElementById('none') as HTMLElement).click()
    flushSync()
    target.click()
    expect(heard).toEqual(['first', 'second'])
})

const NUMERIC = `<script>
import { reactive } from '@abide/abide'

let price = reactive<number | undefined>(1)
</script>

<input id="price" bind:value={price}>
<p id="out">{typeof price} {price}</p>`

const type = (field: HTMLInputElement, text: string) => {
    field.value = text
    field.dispatchEvent(new Event('input'))
    flushSync()
}

// 32.59 — TEXT THAT READS AS THE VALUE IS LEFT AS TYPED: `2.` is a decimal point on its way, and
// `0.10` a trailing zero the reader put there. THE REVERT: drop the `numberFromText` early return
// from `bindValue`'s watch; the field reads `2` after `2.` is typed.
test('a numeric bind leaves text that already reads as the value — 32.59', async () => {
    await mountPage(NUMERIC)
    const price = input('price')
    type(price, '2.')
    expect(price.value).toBe('2.')
    type(price, '2.5')
    expect(out()).toBe('number 2.5')
    type(price, '0.10')
    expect(price.value).toBe('0.10')
    expect(out()).toBe('number 0.1')
})

// 32.58 — A BLANK FIELD IS `undefined`, AND THE BIND STAYS NUMERIC: the digit typed after it is a
// number, and text that reads as none writes nothing. THE REVERT: decide `numeric` from the
// standing value at each write, as the listener did; `5` after a blank is written as the string.
test('a numeric bind writes undefined for a blank field and stays numeric — 32.58', async () => {
    await mountPage(NUMERIC)
    const price = input('price')
    type(price, '')
    expect(out()).toBe('undefined ')
    type(price, '-')
    expect(out()).toBe('undefined ')
    expect(price.value).toBe('-')
    type(price, '5')
    expect(out()).toBe('number 5')
})

// 32.60 — A COMPOSITION IS ONE WRITE, on its end. THE REVERT: drop the `composing` check from the
// `input` listener; the value reads the half-composed `k` before the composition ends.
test('bind:value writes once when a composition ends — 32.60', async () => {
    await mountPage(PAGE)
    const name = input('name')
    name.dispatchEvent(new Event('compositionstart'))
    type(name, 'k')
    expect(out()).toStartWith('ada ')
    name.value = 'か'
    name.dispatchEvent(new Event('compositionend'))
    flushSync()
    expect(out()).toStartWith('か ')
})

const CHOOSE = `<script>
import { reactive } from '@abide/abide'

let note = reactive('first\\n<b>')
let size = reactive(2)
let sizes = [1, 2, 3]
let tags = reactive(['a', 'c'])
</script>

<textarea id="note" bind:value={note}></textarea>
<select id="size" bind:value={size}>{#for one of sizes}<option value={one}>{one}</option>{/for}</select>
<select id="tags" multiple bind:value={tags}><option>a</option><option value="b">b</option><option>c</option></select>
<p id="out">{tags.join(',')}</p>`

// 32.61 — THE PAINTED PAGE CARRIES THE VALUE before a script runs: a textarea's as its text, a
// select's as `selected` on the option it selects, however the option was rendered. THE REVERT:
// drop the `within` arms from `renderPosition`; the textarea renders empty and no option is
// selected.
test('the server writes a textarea text and a select option selected — 32.61', async () => {
    const { html } = await renderPage(CHOOSE)
    expect(html).toContain('<textarea id="note">\nfirst\n&lt;b&gt;</textarea>')
    expect(html).toContain('<option value="2" selected>2</option>')
    expect(html).not.toContain('<option value="1" selected>')
    expect(html).toContain('<option selected>a</option>')
    expect(html).toContain('<option value="b">b</option>')
    expect(html).toContain('<option selected>c</option>')
})

// 32.62 — A `<select multiple>` HOLDS A LIST: what is selected, read and written per option. THE
// REVERT: drop the `multiple` arm from `bindValue`; the watch writes the list as the select's one
// value, `a,c`, which no option has, and hydration deselects both options the server selected.
test('bind:value on a select multiple holds the selected values — 32.62', async () => {
    await mountPage(CHOOSE)
    const tags = document.getElementById('tags') as HTMLSelectElement
    const options = tags.options
    expect([...options].map((option) => option.selected)).toEqual([
        true,
        false,
        true,
    ])
    ;(options[0] as HTMLOptionElement).selected = false
    ;(options[1] as HTMLOptionElement).selected = true
    tags.dispatchEvent(new Event('change'))
    flushSync()
    expect(out()).toBe('b,c')
})

const LATE = `<script>
import { reactive } from '@abide/abide'

let size = reactive(2)
let tags = reactive(['b'])
let sizes = reactive([1])
let letters = reactive(['a'])
</script>

<select id="size" bind:value={size}>{#for one of sizes}<option value={one}>{one}</option>{/for}</select>
<select id="tags" multiple bind:value={tags}>{#for one of letters}<option>{one}</option>{/for}</select>
<button id="grow" onclick={() => ((sizes = [1, 2]), (letters = ['a', 'b']))}>grow</button>`

// 32.62 — AN OPTION THAT ARRIVES AFTER THE VALUE IS SELECTED WHEN IT IS THE VALUE: the value's
// watch reads no option, so nothing else wakes for one. THE REVERT: drop `chooseOnNewOptions` from
// `bindValue`; the select stays on `1` and the multiple one selects nothing.
test('an option that arrives after the value is selected — 32.62', async () => {
    await mountPage(LATE)
    document.getElementById('grow')?.click()
    flushSync()
    // The observer reports on a microtask.
    await Bun.sleep(0)
    expect((document.getElementById('size') as HTMLSelectElement).value).toBe(
        '2',
    )
    const tags = document.getElementById('tags') as HTMLSelectElement
    expect([...tags.options].map((option) => option.selected)).toEqual([
        false,
        true,
    ])
})

// 32.8 — A GROUP COMPARES AGAINST THE INPUT'S OWN VALUE WHEREVER IT COMES FROM, an expression
// included: a radio list built from data is served with its chosen option checked, a number stays a
// number in the group, and a value that moves rechecks its input.
//
// THE REVERTS: compare against `'on'` for a `value={expr}` in `boundMarkup`, and the served page
// checks nothing — this reports `null` where `2` is due; compare against the element's `value`
// property in `bindGroup`, and the moved value never checks `#moving` — `false` where `true` is due.
test('bind:group compares against a value={expr} — 32.8', async () => {
    const { html, mount } = await renderPage(`<script>
import { reactive } from '@abide/abide'

let choice = reactive(2)
const options = [{ id: 1 }, { id: 2 }, { id: 3 }]
let size = reactive('m')
let mine = reactive('s')
</script>

<main>{#for option of options key option.id}<input id={'o' + option.id} type="radio" name="o" value={option.id} bind:group={choice}>{/for}
<input id="moving" type="radio" value={mine} bind:group={size}>
<button id="move" onclick={() => { mine = 'm' }}>move</button>
<p id="out">{typeof choice} {choice}</p></main>`)
    expect(html.match(/id="o(\d)"[^>]* checked/)?.[1] ?? null).toBe('2')
    mount()
    flushSync()
    input('o3').click()
    flushSync()
    expect(out()).toBe('number 3')
    expect(input('moving').checked).toBe(false)
    ;(document.getElementById('move') as HTMLElement).click()
    flushSync()
    expect(input('moving').checked).toBe(true)
})

// 32.8 — A GROUP WRITE TOUCHES THE INPUTS IT MOVES, and no other: every input of the group reruns
// its compare, and only the one leaving and the one arriving write `checked`. Counted as writes of the
// property, which the checked states cannot show. THE REVERT: write `bound.checked` unguarded in
// `bindGroup`; moving the choice across five radios writes 5, against 2.
test('a group write sets checked only on the inputs it moves — 32.8', async () => {
    await mountPage(`<script>
import { reactive } from '@abide/abide'

let choice = reactive(1)
const options = [1, 2, 3, 4, 5]
</script>

<main>{#for option of options}<input type="radio" name="g" value={option} bind:group={choice}>{/for}
<button id="pick" onclick={() => { choice = 2 }}>pick</button></main>`)
    flushSync()
    const descriptor = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(document.createElement('input')),
        'checked',
    ) as PropertyDescriptor
    let writes = 0
    const prototype = Object.getPrototypeOf(document.createElement('input'))
    Object.defineProperty(prototype, 'checked', {
        ...descriptor,
        set(on: boolean) {
            writes += 1
            descriptor.set?.call(this, on)
        },
    })
    try {
        ;(document.getElementById('pick') as HTMLElement).click()
        flushSync()
    } finally {
        Object.defineProperty(prototype, 'checked', descriptor)
    }
    expect(writes).toBe(2)
})

// 32.72 — A BIND AND SOMETHING ELSE WRITING ONE VALUE IS REFUSED. The server wrote both — two
// `value=` attributes, or two `<option selected>` — and the browser kept whichever came first, and
// the client moved with whichever wrote last.
//
// THE REVERT: drop the `refuseTwoOwners` call from `classifyAttributes`, and every one of these
// compiles.
test('a bind beside another writer of its value is refused — 32.72', () => {
    const refusedFor = (template: string): string => {
        try {
            emitClient(parseAbide(template))
        } catch (thrown) {
            return (thrown as Error).message
        }
        return 'compiled'
    }
    for (const template of [
        '<input type="checkbox" bind:checked={on} checked={other}>',
        '<input type="checkbox" bind:checked={on} checked>',
        '<input bind:value={name} value={other}>',
        '<input bind:value={name} value="ada">',
        '<input type="radio" value="a" bind:group={pick} checked>',
        '<details bind:open={open} open></details>',
        '<select bind:value={size}><option value="s" selected>s</option></select>',
        '<select bind:value={size}>{#if wide}<option value="l" selected={big}>l</option>{/if}</select>',
        '<textarea bind:value={text}>draft</textarea>',
    ])
        expect(refusedFor(template)).toContain('RULEBOOK 32.72')
    // NOT ONE OWNER'S VALUE: a group's `value` is what it compares against, and a select with no
    // `selected` is the bind's alone.
    expect(
        refusedFor('<input type="radio" value={id} bind:group={pick}>'),
    ).toBe('compiled')
    expect(
        refusedFor(
            '<select bind:value={size}><option value="s">s</option></select>',
        ),
    ).toBe('compiled')
})

// 32.73 — A FILE INPUT'S FILES ARE A LIST, picked or written, with or without `multiple`, and the
// server writes none of it. THE REVERT: emit `bindProperty` for `bind:files`; a pick leaves the
// list empty, and a list written in never reaches the input. A PICK IS NOT HANDED BACK: drop
// `holdsFiles` and the input's list is rebuilt from the one it just reported.
test('bind:files holds the files picked, and hands the input a list written in — 32.73', async () => {
    const { html } = await mountPage(`<script>
import { reactive } from '@abide/abide'

let files = reactive([])
</script>

<input id="files" type="file" multiple bind:files={files}>
<button id="drop" onclick={() => { files = files.slice(1) }}>drop</button>
<button id="clear" onclick={() => { files = [] }}>clear</button>
<p id="out">{files.length} {files.map((file) => file.name).join(',')}</p>`)
    expect(html).toContain('<input id="files" type="file" multiple>')
    const picker = input('files')
    const first = new DomFile(['a'], 'a.png', { type: 'image/png' })
    const second = new DomFile(['b'], 'b.png', { type: 'image/png' })
    const transfer = new DataTransfer()
    transfer.items.add(first)
    transfer.items.add(second)
    const picked = transfer.files
    picker.files = picked
    picker.dispatchEvent(new Event('change'))
    flushSync()
    expect(out()).toBe('2 a.png,b.png')
    expect(picker.files).toBe(picked)
    ;(document.getElementById('drop') as HTMLButtonElement).click()
    flushSync()
    expect(out()).toBe('1 b.png')
    expect(picker.files?.length).toBe(1)
    expect(picker.files?.[0]).toBe(second)
    ;(document.getElementById('clear') as HTMLButtonElement).click()
    flushSync()
    expect(out()).toBe('0 ')
    expect(picker.files?.length ?? 0).toBe(0)
})

// 32.74 — A `bind:` AN ELEMENT HAS NO PROPERTY FOR IS A BUILD ERROR, where it compiled to an attribute
// that bound nothing. THE REVERT: drop the check from `refuseBinds`; `bind:file` compiles.
test('a bind an element has no property for is refused — 32.74', () => {
    const refusedFor = (template: string): string => {
        try {
            emitClient(parseAbide(template))
        } catch (thrown) {
            return (thrown as Error).message
        }
        return 'compiled'
    }
    for (const template of [
        '<input type="file" bind:file={picked}>',
        '<input bind:vlaue={name}>',
        '<div bind:={x}></div>',
    ])
        expect(refusedFor(template)).toContain('RULEBOOK 32.74')
    for (const template of [
        '<input type="file" bind:files={picked}>',
        '<div bind:element={node}></div>',
    ])
        expect(refusedFor(template)).toBe('compiled')
})

// 32.75 — THE BIND WRITES FIRST: an author's listener for the event a bind listens on reads the
// operand the bind just wrote, written before the bind or after it. THE REVERT: emit an element's
// handler units ahead of its bind units in `elementUnits`; every handler reads the value standing
// before the event, `0  | ada | false`.
test('an on<event> beside a bind reads the value the bind just wrote — 32.75', async () => {
    await mountPage(`<script>
import { reactive } from '@abide/abide'

let picked = reactive([])
let name = reactive('ada')
let agreed = reactive(false)
let seenFiles = reactive('')
let seenName = reactive('')
let seenAgreed = reactive('')
</script>

<input id="files" type="file" onchange={() => { seenFiles = picked.length + ' ' + picked.map((file) => file.name).join(',') }} bind:files={picked}>
<input id="name" bind:value={name} oninput={() => { seenName = name }}>
<input id="agreed" type="checkbox" onchange={() => { seenAgreed = String(agreed) }} bind:checked={agreed}>
<p id="out">{seenFiles} | {seenName} | {seenAgreed}</p>`)
    const transfer = new DataTransfer()
    transfer.items.add(new DomFile(['a'], 'a.png', { type: 'image/png' }))
    const picker = input('files')
    picker.files = transfer.files
    picker.dispatchEvent(new Event('change'))
    const name = input('name')
    name.value = 'grace'
    name.dispatchEvent(new Event('input'))
    const agreed = input('agreed')
    agreed.checked = true
    agreed.dispatchEvent(new Event('change'))
    flushSync()
    expect(out()).toBe('1 a.png | grace | true')
})

// 32.8, 32.27 — AN INPUT'S OWN VALUE IS THE ONE THE BROWSER READS. THE REVERT: compare the bytes as written;
// the input is served unchecked, and choosing the other writes `A&amp;B` into the group.
test('bind:group compares against a static value decoded — 32.8, 32.27', async () => {
    const { html } = await mountPage(`<script>
import { reactive } from '@abide/abide'

let team = reactive('R&D')
</script>

<input id="rd" type="radio" value="R&amp;D" bind:group={team}>
<input id="ab" type="radio" value="A&amp;B" bind:group={team}>
<p id="out">{team}</p>`)
    expect(html).toContain('value="R&amp;D" checked>')
    expect(input('rd').checked).toBe(true)
    input('ab').checked = true
    input('ab').dispatchEvent(new Event('change'))
    flushSync()
    expect(out()).toBe('A&B')
})
