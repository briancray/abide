import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import KeepEveryDrop from './KeepEveryDrop.abide'

const kept = () => document.querySelector('p')?.textContent

/** Drops `names` on Box as PDFs, as a drag from the desktop would. */
function dropped(...names: string[]) {
    const files = names.map(
        (name) => new File(['%PDF'], name, { type: 'application/pdf' }),
    )
    const drop = new DragEvent('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(drop, 'dataTransfer', {
        value: { types: ['Files'], files, items: [] },
    })
    document.querySelector('div')?.dispatchEvent(drop)
    flushSync()
}

// 53.56 — A DROP REPLACES `files`, so every batch is kept by appending it in `onfiles`.
// THE REVERT: keep `files` alone instead of appending, and the second drop hides the first.
test('each drop is appended to the files already kept', async () => {
    using _drop = await mount(KeepEveryDrop({}))
    dropped('contract.pdf', 'order-form.pdf')
    dropped('signed.pdf')
    expect(kept()).toBe('Kept: contract.pdf, order-form.pdf, signed.pdf')
})
