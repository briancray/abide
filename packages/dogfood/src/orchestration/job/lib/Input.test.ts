import { expect, test } from 'bun:test'

import { mount, settled } from '@abide/harness/abide'

import Input from './Input.abide'

const shown = () => document.querySelector('p')?.textContent

// THE REVERT: call `square.run()` with nothing, and Result reads 0.
test('a run is handed what Job.run was called with — 54.19', async () => {
    using _input = await mount(Input({}))
    expect(shown()).toBe('Result: none')
    document.querySelector('button')?.click()
    await settled()
    // The status is read again once the run has answered.
    for (let wait = 0; wait < 50 && shown() !== 'Result: 9'; wait += 1)
        await Bun.sleep(20)
    expect(shown()).toBe('Result: 9')
})
