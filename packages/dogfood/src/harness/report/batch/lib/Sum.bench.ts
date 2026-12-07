import { batch, type Batched } from '@abide/harness/report'

import { summing } from './summing.ts'

// The most a write may take over 1,000 items, in milliseconds.
export const CEILINGS = { priced: { 'of 1,000': 1 } }

/** Writing one item and reading the sum, over 100 items and over 1,000. */
export function priced(): Batched {
    return batch({
        case: 'write one item, read the sum',
        emulated: null,
        arms: {
            'of 100': summing(100),
            'of 1,000': summing(1000),
        },
    })
}
