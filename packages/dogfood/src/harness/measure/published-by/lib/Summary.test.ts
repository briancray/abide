import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'
import { measure, publishedBy } from '@abide/harness/measure'

import Summary from './Summary.abide'

// THE REVERT: have each tile call `summarize(group)` itself, and a switch reads 3 summaries.
test('three tiles read one summary, worked out once per switch — 43.21', async () => {
    using _summary = await mount(Summary({}))
    const work = measure(() => {
        document.querySelectorAll('button')[1]?.click()
        flushSync()
    })
    expect(document.querySelector('strong')?.textContent).toBe('3')
    expect(publishedBy(work, 'summary', ['summaries'])?.summaries).toBe(1)
})
