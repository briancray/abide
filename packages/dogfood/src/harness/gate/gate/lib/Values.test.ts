import { expect, spyOn } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'
import { gate } from '@abide/harness/gate'

import { formatter } from './formatter.ts'
import Values from './Values.abide'

gate(
    'a value is formatted without building a formatter — 43.9',
    {
        // The version this replaced: a formatter built for every value.
        revert: () => {
            const shared = formatter.format
            formatter.format = (value) =>
                new Intl.NumberFormat('en-US').format(value)
            return () => {
                formatter.format = shared
            }
        },
        worth: { formatters: 1 },
    },
    async () => {
        using _values = await mount(Values({}))
        const built = spyOn(Intl, 'NumberFormat')
        document.querySelector('button')?.click()
        flushSync()
        // Read before the restore, which clears what the spy recorded.
        const formatters = built.mock.calls.length
        built.mockRestore()
        expect(document.body.textContent).toContain('12,500')
        expect(`formatters: ${formatters}`).toBe('formatters: 0')
    },
)
