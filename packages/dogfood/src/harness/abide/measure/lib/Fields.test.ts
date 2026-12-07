import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { measure, mount } from '@abide/harness/abide'
import { atMost } from '@abide/harness/gate'

import Fields from './Fields.abide'

function type(index: number, text: string) {
    const field = document.querySelectorAll('input')[index] as HTMLInputElement
    field.value = text
    field.dispatchEvent(new Event('input'))
    flushSync()
}

// THE REVERT: have `shout` read `second` as well, and the edit walks 7 descents.
test('an edit to Second reruns the count, not Shout — 43.23', async () => {
    using _fields = await mount(Fields({}))
    const work = measure(() => type(1, 'Text 2'))
    expect(document.body.textContent).toContain('2 of 2')
    atMost(work, { descents: 4 })
})
