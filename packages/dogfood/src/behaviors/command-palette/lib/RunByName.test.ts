import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import MarkWords from './MarkWords.abide'
import MatchKeywords from './MatchKeywords.abide'
import OpenOnItsKey from './OpenOnItsKey.abide'
import RunByName from './RunByName.abide'
import SayNothingMatches from './SayNothingMatches.abide'
import SearchForWhatIsTyped from './SearchForWhatIsTyped.abide'

// `mod` is ⌘ where the DOM names an Apple platform and Ctrl anywhere else (53.3, 43.53).
const MOD = /Mac/.test(navigator.userAgent)
    ? { metaKey: true }
    : { ctrlKey: true }

const dialog = () => document.querySelector('dialog') as HTMLDialogElement
const input = () => dialog().querySelector('input') as HTMLInputElement
const options = () =>
    [...dialog().querySelectorAll('[role=option]')].map((option) =>
        option.textContent?.trim(),
    )
const ran = () =>
    [...document.querySelectorAll('p')]
        .find((line) => line.textContent?.startsWith('Ran:'))
        ?.textContent?.trim()

function press(key: string, init: KeyboardEventInit = {}) {
    ;(document.activeElement ?? document.body).dispatchEvent(
        new KeyboardEvent('keydown', {
            key,
            bubbles: true,
            cancelable: true,
            ...init,
        }),
    )
    flushSync()
}

function type(text: string) {
    input().value = text
    input().dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
}

async function open() {
    ;(document.querySelector('button') as HTMLButtonElement).click()
    flushSync()
    await Promise.resolve()
}

// 51.65 — THE BINDING OPENS IT AND SHUTS IT, from the page and from its own input. THE REVERT: drop
// the `hotkeys` listener from `commandPalette` — Ctrl+J opens nothing.
test('its key opens the palette with its input focused, and shuts it again', async () => {
    using _palette = await mount(OpenOnItsKey({}))
    expect(dialog().open).toBe(false)
    press('j', MOD)
    await Promise.resolve()
    expect(dialog().open).toBe(true)
    expect(document.activeElement).toBe(input())
    expect(options()).toEqual(['Say hello', 'Say goodbye'])
    press('j', MOD)
    expect(dialog().open).toBe(false)
})

// `commandPalette`'S PARTS on the `<dialog>` the file writes: named by its `label`, the combobox input
// and the list of options, opened on its own `hotkey`.
// THE REVERT: drop `palette.input` from the input, and it is no combobox.
test('the palette opens on its key, lists what is typed and runs it', async () => {
    using _palette = await mount(OpenOnItsKey({}))
    press('j', MOD)
    await Promise.resolve()
    expect(dialog().getAttribute('aria-label')).toBe('Jump anywhere')
    expect(input().getAttribute('role')).toBe('combobox')
    type('good')
    expect(options()).toEqual(['Say goodbye'])
    press('Enter')
    expect(dialog().open).toBe(false)
    expect(ran()).toBe('Ran: Say goodbye')
})

// 51.66 — EVERY WORD TYPED IS IN THE LABEL OR A KEYWORD, and where none is, `empty` shows. THE REVERT:
// match the label alone — "wave" lists nothing.
test('typing lists the commands whose label or keywords hold every word', async () => {
    {
        using _keywords = await mount(MatchKeywords({}))
        await open()
        type('wave')
        expect(options()).toEqual(['Say hello'])
        type('say leave')
        expect(options()).toEqual(['Say goodbye'])
        type('zebra')
        expect(options()).toEqual([])
    }
    using _empty = await mount(SayNothingMatches({}))
    await open()
    expect(dialog().querySelector('[role=status]')).toBeNull()
    type('zz')
    expect(dialog().querySelector('[role=status]')?.textContent?.trim()).toBe(
        'Nothing matches.',
    )
})

// 51.67, 51.68, 51.71 — THE ARROWS MOVE THE ACTIVE COMMAND AND ENTER RUNS IT, the palette shut first,
// and opened again it lists every command afresh. THE REVERT: run without shutting — the dialog stays
// open over the readout.
test('an arrow and Enter run the command, and the palette shuts', async () => {
    using _palette = await mount(RunByName({}))
    await open()
    const first = input().getAttribute('aria-activedescendant')
    expect(document.getElementById(first ?? '')?.textContent).toBe('Say hello')
    press('ArrowDown')
    const second = input().getAttribute('aria-activedescendant')
    expect(document.getElementById(second ?? '')?.textContent).toBe(
        'Say goodbye',
    )
    press('Enter')
    expect(dialog().open).toBe(false)
    expect(ran()).toBe('Ran: Say goodbye')
    // Opened again, it lists every command afresh.
    await open()
    expect(input().value).toBe('')
    expect(options()).toHaveLength(2)
})

// 51.69 — ESCAPE IS THE DIALOG'S: the input lets it through, and the dialog cancels on it.
test('Escape is left to the dialog', async () => {
    using _palette = await mount(RunByName({}))
    await open()
    const escape = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
    })
    input().dispatchEvent(escape)
    expect(escape.defaultPrevented).toBe(false)
})

// 51.107 — THE WORDS TYPED ARE MARKED where the label holds them. THE REVERT: mark the query whole
// rather than each word — "he say" is in no label as one run, and nothing is marked.
test('each word typed is marked in the labels it is in', async () => {
    using _marks = await mount(MarkWords({}))
    await open()
    type('he say')
    expect(options()).toEqual(['Say hello'])
    expect(
        [...dialog().querySelectorAll('mark[data-command-palette-match]')].map(
            (mark) => mark.textContent,
        ),
    ).toEqual(['Say', 'he'])
})

// 51.221 — THE INPUT WRITES `query`, so commands built from it are listed again as it changes, and
// 51.71 empties it as the palette opens. THE REVERT: drop `query` from the options — the app's copy
// stays blank, and no Search for is ever listed.
test('commands built from what is typed are listed as it changes', async () => {
    using _palette = await mount(SearchForWhatIsTyped({}))
    await open()
    expect(options()).toEqual(['Say hello'])
    type('lunch')
    expect(options()).toEqual(['Search for lunch'])
    type('lunch spots')
    expect(options()).toEqual(['Search for lunch spots'])
    press('Enter')
    expect(ran()).toBe('Ran: Search for lunch spots')
    await open()
    expect(input().value).toBe('')
    expect(options()).toEqual(['Say hello'])
})
