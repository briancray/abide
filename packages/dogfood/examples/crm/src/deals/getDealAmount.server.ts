import { request, rpc } from '@abide/abide/server'

import { DEALS } from '../pipeline/lib/DEALS.server.ts'

/** A deal's amount, written the way the caller's language writes numbers. */
export const getDealAmount = rpc(
    ({ id }: { id: string }) => {
        const deal = DEALS.find((each) => each.id === id)
        // The first language asked for: a range may carry a weight, or be `*`.
        const asked = request().headers.get('accept-language') ?? ''
        const locale = asked.match(/^[a-z]{2,3}(-[a-z]{2})?\b/i)?.[0]
        return new Intl.NumberFormat(locale).format(deal?.amount ?? 0)
    },
    { description: "A deal's amount, in the caller's number format." },
)
