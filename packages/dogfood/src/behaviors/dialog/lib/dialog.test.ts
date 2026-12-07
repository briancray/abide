import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import ClickBesideToClose from './ClickBesideToClose.abide'
import OkOrCancel from './OkOrCancel.abide'
import OneDialogPerRow from './OneDialogPerRow.abide'
import OnlyAButtonCloses from './OnlyAButtonCloses.abide'

const dialog = () => document.querySelector('dialog') as HTMLDialogElement
const button = (name: string) =>
    [...document.querySelectorAll('button')].find(
        (each) => each.textContent?.trim() === name,
    ) as HTMLButtonElement
const closedWith = () => document.querySelector('p')?.textContent

function press(target: HTMLElement) {
    target.click()
    flushSync()
}

// Escape, as a browser does it: a cancel that closes unless prevented.
function escape() {
    const cancel = new Event('cancel', { cancelable: true })
    if (dialog().dispatchEvent(cancel)) dialog().close()
    flushSync()
}

// 50.1, 50.2 — THE REVERT: drop `dialog`'s `onclose` reading `returnValue`, and Closed with stays none.
test('OK and Cancel each close it, and Closed with reads which', async () => {
    using _ask = await mount(OkOrCancel({}))
    press(button('ask.open = true'))
    expect(dialog().open).toBe(true)
    expect(dialog().hasAttribute('data-open')).toBe(true)
    press(button('Cancel'))
    expect(dialog().open).toBe(false)
    expect(dialog().hasAttribute('data-open')).toBe(false)
    expect(closedWith()).toBe('Closed with: cancel')
    press(button('ask.open = true'))
    press(button('OK'))
    expect(closedWith()).toBe('Closed with: ok')
    press(button('ask.open = true'))
    escape()
    expect(closedWith()).toBe('Closed with: none')
})

// THE REVERT: drop the `dismissible` check, and Escape closes it.
test('a dialog not dismissible stays open on Escape', async () => {
    using _ask = await mount(OnlyAButtonCloses({}))
    press(button('ask.open = true'))
    expect(dialog().open).toBe(true)
    escape()
    dialog().dispatchEvent(
        new MouseEvent('click', { bubbles: true, clientX: -5, clientY: -5 }),
    )
    flushSync()
    expect(dialog().open).toBe(true)
    press(button('OK'))
    expect(dialog().open).toBe(false)
    expect(dialog().hasAttribute('data-open')).toBe(false)
})

// 50.2 — A CLOSE REPORTED LATE DOES NOT SHUT A DIALOG THAT HAS OPENED AGAIN: `close` is a queued
// task, so a dialog shut in code and opened before it fires hears of a close that is already over.
// THE REVERT: write `false` on every `close` — the reopened dialog shuts under the reader.
test('a dialog opened again before its close is reported stays open', async () => {
    using _ask = await mount(OkOrCancel({}))
    press(button('ask.open = true'))
    dialog().close()
    press(button('ask.open = true'))
    expect(dialog().open).toBe(true)
    dialog().dispatchEvent(new Event('close'))
    flushSync()
    expect(dialog().open).toBe(true)
    expect(dialog().hasAttribute('data-open')).toBe(true)
})

// 11.7, 11.8, 50.2 — `open` is a memo over the item opened: the dialog's close writes `false` to
// it, and `onclose` clears the item so the memo recomputes. THE REVERT: drop `onclose` — the close's
// write stands, the item is still opened, and the same row opens nothing the second time.
test('every row opens the one dialog, and the same row opens it again after a close', async () => {
    using _look = await mount(OneDialogPerRow({}))
    press(button("opened = 'Item 1'"))
    expect(dialog().open).toBe(true)
    expect(dialog().querySelector('p')?.textContent).toBe('Item 1')
    press(button('Close'))
    expect(dialog().open).toBe(false)
    press(button("opened = 'Item 2'"))
    expect(dialog().querySelector('p')?.textContent).toBe('Item 2')
    press(button('Close'))
    press(button("opened = 'Item 2'"))
    expect(dialog().open).toBe(true)
})

// THE REVERT: leave the backdrop part's click unread, and a dialog filling the screen has nothing a
// click closes it by — its own box is the whole viewport.
test('a click beside the box closes the dialog, and a click on it does not', async () => {
    using _preview = await mount(ClickBesideToClose({}))
    press(button('preview.open = true'))
    expect(dialog().open).toBe(true)
    const click = (target: Element) => {
        target.dispatchEvent(new MouseEvent('click', { bubbles: true }))
        flushSync()
    }
    click(dialog().querySelector('p') as HTMLElement)
    expect(dialog().open).toBe(true)
    click(dialog().querySelector('[data-dialog-backdrop]') as HTMLElement)
    expect(dialog().open).toBe(false)
    expect(dialog().hasAttribute('data-open')).toBe(false)
})
