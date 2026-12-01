/**
 * 47.33 — the comparisons a `ColumnMatch` object may name, each to the operator it is. NO PROTOTYPE:
 * the name read here is a caller's, and `constructor` is a member of every other object.
 */
export const COMPARISONS: Record<string, string> = {
    __proto__: null as never,
    gt: '>',
    gte: '>=',
    lt: '<',
    lte: '<=',
    ne: 'IS NOT',
    like: 'LIKE',
}
