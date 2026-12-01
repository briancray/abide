import { rpc } from '@abide/abide/server'

import { DEALS } from '../pipeline/lib/DEALS.server.ts'

/** A Blob answers with its own type: this one is a CSV file. */
export const exportDeals = rpc(
    () => {
        const lines = ['name,amount,stage']
        for (const deal of DEALS)
            lines.push(
                `"${deal.name.replaceAll('"', '""')}",${deal.amount},${deal.stage}`,
            )
        return new Blob([`${lines.join('\n')}\n`], { type: 'text/csv' })
    },
    { description: 'Every deal, as a CSV file.' },
)
