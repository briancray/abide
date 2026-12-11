/**
 * 38.247, 38.252 — what one answer from the Swift bridge is, as the bridge's Swift and `swiftCall`
 * both read it: a call's value or a stream's element, a failure carrying the error's description, and
 * a stream's end.
 */
export const SWIFT_REPLY = { answer: 0, failure: 1, end: 2 } as const
