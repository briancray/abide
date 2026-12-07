import { afterEach, expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount, settled } from '@abide/harness/abide'

import AskForText from './AskForText.abide'
import AskYesOrNo from './AskYesOrNo.abide'
import DrawTheDialog from './DrawTheDialog.abide'
import MarkDanger from './MarkDanger.abide'
import RunTheCall from './RunTheCall.abide'
import ShowTheRefusal from './ShowTheRefusal.abide'
import TypeToConfirm from './TypeToConfirm.abide'
import WithdrawAQuestion from './WithdrawAQuestion.abide'

// Every question below shows in the dialog `DrawTheDialog` draws: the one `prompts.host` standing.
const dialog = () => document.querySelector('dialog') as HTMLDialogElement
const part = (name: string) =>
    dialog().querySelector(`[data-prompts-${name}]`) as HTMLElement | null
const readout = (label: string) =>
    [...document.querySelectorAll('p')]
        .map((line) => line.textContent ?? '')
        .find((text) => text.startsWith(`${label}:`))

// Presses the button of the example whose code reads `code`.
async function ask(code: string) {
    const button = [...document.querySelectorAll('button')].find((each) =>
        each.textContent?.includes(code),
    ) as HTMLButtonElement
    button.click()
    await settled()
    flushSync()
}

async function answer(name: 'confirm' | 'cancel') {
    ;(part(name) as HTMLButtonElement).click()
    await settled()
    flushSync()
}

function type(text: string) {
    const input = part('input') as HTMLInputElement
    input.value = text
    input.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
}

// The queue is the page's: a question a failed test left showing would stand in the next one.
afterEach(async () => {
    using _host = await mount(DrawTheDialog({}))
    for (let left = 5; left > 0 && dialog().open; left -= 1) {
        dialog().close()
        await settled()
        flushSync()
    }
})

// 50.6 — THE QUESTION SHOWS IN THE DIALOG THE APP DREW, as an alertdialog. THE REVERT: drop
// `{...asked.dialog}` and nothing opens it — `open` reads false.
test('the question shows in the dialog drawn with prompts.host', async () => {
    using _host = await mount(DrawTheDialog({}))
    using _ask = await mount(AskYesOrNo({}))
    await ask("prompts.confirm('Delete Item 1?')")
    expect(dialog().open).toBe(true)
    expect(dialog().getAttribute('role')).toBe('alertdialog')
    expect(part('body')?.textContent).toBe('Delete Item 1?')
    await answer('cancel')
})

// THE REVERT: settle `prompts.confirm` with `true` on any close, and Cancel reads `Answer: true`.
test('an answer is true only once the dialog is confirmed', async () => {
    using _host = await mount(DrawTheDialog({}))
    using _ask = await mount(AskYesOrNo({}))
    await ask("prompts.confirm('Delete Item 1?')")
    await answer('cancel')
    expect(dialog().open).toBe(false)
    expect(readout('Answer')).toBe('Answer: false')
    await ask("prompts.confirm('Delete Item 1?')")
    await answer('confirm')
    expect(readout('Answer')).toBe('Answer: true')
})

// THE REVERT: drop `danger: true` from the example and the dialog carries no `data-danger`.
test('the question is marked danger', async () => {
    using _host = await mount(DrawTheDialog({}))
    using _danger = await mount(MarkDanger({}))
    await ask('prompts.confirm({ danger: true })')
    expect(dialog().hasAttribute('data-danger')).toBe(true)
    await answer('cancel')
})

// THE REVERT: settle a dialog closed by Escape with `true`, and Answer reads true.
test('Escape declines the question', async () => {
    using _host = await mount(DrawTheDialog({}))
    using _ask = await mount(AskYesOrNo({}))
    await ask("prompts.confirm('Delete Item 1?')")
    if (dialog().dispatchEvent(new Event('cancel', { cancelable: true })))
        dialog().close()
    await settled()
    flushSync()
    expect(dialog().open).toBe(false)
    expect(readout('Answer')).toBe('Answer: false')
})

// 50.10 — THE CONFIRM PART WAITS FOR THE WORD, trimmed and in any case. THE REVERT: answer
// `disabled` as `busy()` alone — OK is live before the word.
test('OK stays disabled until the word is typed, and then confirms', async () => {
    using _host = await mount(DrawTheDialog({}))
    using _type = await mount(TypeToConfirm({}))
    await ask("prompts.confirm({ mustType: 'Item 1' })")
    expect((part('confirm') as HTMLButtonElement).disabled).toBe(true)
    type(' ITEM 1 ')
    expect((part('confirm') as HTMLButtonElement).disabled).toBe(false)
    await answer('confirm')
    expect(dialog().open).toBe(false)
    expect(readout('Answer')).toBe('Answer: true')
})

// THE REVERT: settle with `typed` on any close, and Cancel renames.
test('OK takes the text typed, and Cancel keeps the old name — 50.33', async () => {
    using _host = await mount(DrawTheDialog({}))
    using _text = await mount(AskForText({}))
    await ask("prompts.prompt('Name')")
    type('Item 2')
    await answer('cancel')
    expect(readout('Name')).toBe('Name: Item 1')
    await ask("prompts.prompt('Name')")
    type('Item 2')
    await answer('confirm')
    expect(readout('Name')).toBe('Name: Item 2')
    expect(dialog().open).toBe(false)
})

// 50.45 — A CONFIRM THAT IS A CALL stays up while the call runs, shows what it failed with, and
// closes once it lands. THE REVERT: drop `onsubmit: submitted` from `prompts.host`'s `form` part —
// the dialog closes on the first press, `open: false` where `true` is due.
test('a confirm that is a call stays up, busy, until it lands, and shows why it failed', async () => {
    using _host = await mount(DrawTheDialog({}))
    using _refused = await mount(ShowTheRefusal({}))
    await ask('prompts.confirm({ run })')
    await answer('confirm')
    expect(`open: ${dialog().open}`).toBe('open: true')
    expect(part('error')?.textContent).toBe('Item 2 is locked.')
    await answer('cancel')
    _refused[Symbol.dispose]()

    using _run = await mount(RunTheCall({}))
    await ask('prompts.confirm({ run })')
    ;(part('confirm') as HTMLButtonElement).click()
    flushSync()
    expect(dialog().hasAttribute('data-busy')).toBe(true)
    expect(part('confirm')?.textContent?.trim()).toBe('Working…')
    expect((part('confirm') as HTMLButtonElement).disabled).toBe(true)
    await settled()
    flushSync()
    expect(dialog().open).toBe(false)
    expect(dialog().hasAttribute('data-busy')).toBe(false)
    expect(readout('Answer')).toBe('Answer: true')
})

// 50.43 — A PROMPT WITHDRAWN IS DECLINED, and the next one shows in its place. THE REVERT: drop
// the `abort` listener in `queued` — the withdrawn prompt never settles, and Answer reads none
// where false is due.
test('a withdrawn prompt is declined, and the next shows in its place', async () => {
    using _host = await mount(DrawTheDialog({}))
    using _withdraw = await mount(WithdrawAQuestion({}))
    using _ask = await mount(AskYesOrNo({}))
    // The example's three seconds, run out on cue.
    const leaving = new AbortController()
    const { timeout } = AbortSignal
    AbortSignal.timeout = () => leaving.signal
    try {
        await ask('prompts.confirm({ signal: AbortSignal.timeout(3_000) })')
    } finally {
        AbortSignal.timeout = timeout
    }
    await ask("prompts.confirm('Delete Item 1?')")
    expect(part('body')?.textContent).toBe('Keep editing?')
    leaving.abort()
    await settled()
    flushSync()
    expect(readout('Answer')).toBe('Answer: false')
    expect(dialog().open).toBe(true)
    expect(part('body')?.textContent).toBe('Delete Item 1?')
    await answer('confirm')
    expect(
        [...document.querySelectorAll('p')]
            .map((line) => line.textContent)
            .filter((text) => text?.startsWith('Answer:')),
    ).toEqual(['Answer: false', 'Answer: true'])
})

// 50.36 — TWO `prompts.host` STANDING SHOW ONE DIALOG: the last mounted shows the queue, and the
// other shows nothing rather than a second modal over the first. THE REVERT: have `prompts.host`
// show the queue whether or not it is the last standing, and two dialogs open on one question.
test('a question shows in one dialog where two hosts stand', async () => {
    using _first = await mount(DrawTheDialog({}))
    using _second = await mount(DrawTheDialog({}))
    using _ask = await mount(AskYesOrNo({}))
    await ask("prompts.confirm('Delete Item 1?')")
    const open = [...document.querySelectorAll('dialog')].filter(
        (each) => each.open,
    )
    expect(open).toHaveLength(1)
    open[0]?.querySelector<HTMLButtonElement>('[data-prompts-cancel]')?.click()
    await settled()
    flushSync()
    expect(readout('Answer')).toBe('Answer: false')
})
