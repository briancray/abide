import { request, rpc } from '@abide/abide/server'

/** A number, written the way the caller's language writes numbers. */
export default rpc(
    () => {
        // The first language asked for: a range may carry a weight, or be `*`.
        const asked = request().headers.get('accept-language') ?? ''
        const locale = asked.match(/^[a-z]{2,3}(-[a-z]{2})?\b/i)?.[0]
        return new Intl.NumberFormat(locale).format(15_000)
    },
    { description: "A number, in the caller's number format." },
)
