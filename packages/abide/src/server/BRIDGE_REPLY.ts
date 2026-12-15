/**
 * 38.247, 38.252, 38.304, 38.308 — what one answer from a native bridge is, as the Swift or Rust the
 * bridge compiles and `bridgeCall` all read it: a call's value or a stream's element, a failure
 * carrying the error's description, and a stream's end.
 */
export const BRIDGE_REPLY = { answer: 0, failure: 1, end: 2 } as const
