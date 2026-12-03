/**
 * The key an opener answers its driver under, where the driver is not the handle it hands back: a
 * Postgres opener's, which is the transaction open in the caller's scope or else its pool.
 */
export const DRIVING = Symbol('abide.driving')
