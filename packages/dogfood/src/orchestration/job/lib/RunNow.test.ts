import { expect, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import RunNow from './RunNow.abide'

const runs = () => document.querySelectorAll('p')[1]?.textContent

// THE REVERT: start a run on every `Job.run`, whatever is in flight, and Runs reads 2.
test('a run asked for while one runs joins it — 54.13', async () => {
    using _runNow = await mount(RunNow({}))
    const button = document.querySelector('button') as HTMLButtonElement
    button.click()
    button.click()
    for (let wait = 0; wait < 100 && runs() !== 'Runs: 1'; wait += 1)
        await Bun.sleep(20)
    await Bun.sleep(1200)
    expect(runs()).toBe('Runs: 1')
})
