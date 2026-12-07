import { expect, test } from 'bun:test'

import { render } from '@abide/abide/server'
import { bytes } from '@abide/harness/server'

import { rowsOf } from './rowsOf.ts'
import Table from './Table.abide'

const tableOf = async (count: number) =>
    bytes(await render(Table({ rows: rowsOf(count) })))

// THE REVERT: render each row once more for every row before it, and eighty rows add more than
// twice what forty add.
test('every row adds the same bytes at any length', async () => {
    const [twenty, forty, eighty] = await Promise.all([
        tableOf(20),
        tableOf(40),
        tableOf(80),
    ])
    expect(eighty - forty).toBe(2 * (forty - twenty))
})
