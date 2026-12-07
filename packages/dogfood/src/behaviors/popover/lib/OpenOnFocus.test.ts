import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import OpenOnFocus from './OpenOnFocus.abide'

// 50.75, 50.76 — THE REVERT: drop the anchor's `onfocusin` — focus on Anchor opens nothing; drop its
// `onfocusout` — Card stays after focus has moved on.
test('focus on the anchor opens the popover at once, and it closes once focus leaves both — 50.75, 50.76', async () => {
    using _peek = await mount(OpenOnFocus({}))
    const name = document.querySelector('button') as HTMLButtonElement
    const card = document.querySelector('[popover]') as HTMLElement
    const elsewhere = document.body.appendChild(
        document.createElement('button'),
    )
    try {
        name.focus()
        flushSync()
        expect(card.matches(':popover-open')).toBe(true)
        elsewhere.focus()
        flushSync()
        expect(card.matches(':popover-open')).toBe(false)
    } finally {
        elsewhere.remove()
    }
})
