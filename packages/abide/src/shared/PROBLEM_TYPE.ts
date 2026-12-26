/**
 * What a declared refusal's name follows in its Problem Details' `type` (15.21): a `tag:` URI (RFC 4151),
 * absolute and the same wherever the app is served. A name alone is a relative reference, which a
 * reader resolves against the address that answered, so one refusal would be another at every route.
 */
export const PROBLEM_TYPE = 'tag:abide.dev,2026:'
