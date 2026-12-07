import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import Scrub from './Scrub.abide'

// THE REVERT: drop the scrubber's `oninput` — At stays at 0.0 s.
test('the scrubber moves the clock to the value it is dragged to', async () => {
    using _player = await mount(Scrub({}))
    const scrubber = document.querySelector(
        'input[type=range]',
    ) as HTMLInputElement
    scrubber.value = '6500'
    scrubber.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
    expect(document.querySelector('p')?.textContent).toBe('At: 6.5 s')
})
