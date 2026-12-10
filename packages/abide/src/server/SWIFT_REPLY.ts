/**
 * 38.244, 38.249 — what one answer from the Swift bridge is, as the bridge's Swift and `swiftCall`
 * both read it: a value or a stream's chunk, as JSON or as the bytes of a `Data` themselves, a
 * failure carrying the error's description, and a stream's end.
 */
export const SWIFT_REPLY = {
    value: 0,
    bytes: 1,
    failure: 2,
    chunk: 3,
    byteChunk: 4,
    end: 5,
} as const
