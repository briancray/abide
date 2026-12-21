/**
 * The messages of a Content-Length framed stream — the framing the language server protocol and a
 * TypeScript content mapper both speak over stdio — each parsed as JSON, in order.
 *
 * CHUNKS ARE COLLECTED, AND JOINED ONCE A MESSAGE IS WHOLE: joining each chunk onto what is pending
 * copies a message once per chunk it arrives in, which is quadratic in its size.
 */
export async function* framedMessages(
    input: AsyncIterable<Uint8Array>,
): AsyncGenerator<unknown> {
    let buffer: Uint8Array = new Uint8Array(0)
    const pending: Uint8Array[] = []
    let pendingLength = 0
    // What `buffer` must hold before a join is worth making: the message's whole length once its
    // header has been read, and anything at all until then.
    let wanted = 0
    const decoder = new TextDecoder()
    for await (const chunk of input) {
        pending.push(chunk)
        pendingLength += chunk.length
        if (buffer.length + pendingLength < wanted) continue
        buffer = joined(buffer, pending, pendingLength)
        pending.length = 0
        pendingLength = 0
        for (;;) {
            const header = decoder.decode(buffer.subarray(0, 256))
            const end = header.indexOf(HEADER_END)
            if (end === -1) {
                wanted = 0
                break
            }
            const length = Number(/Content-Length: (\d+)/i.exec(header)?.[1])
            const start = end + HEADER_END.length
            wanted = start + length
            if (buffer.length < wanted) break
            const message: unknown = JSON.parse(
                decoder.decode(buffer.subarray(start, wanted)),
            )
            buffer = buffer.subarray(wanted)
            wanted = 0
            yield message
        }
    }
}

/** `message` as one framed JSON-RPC message, its header and its body. */
export function framed(message: object): Uint8Array[] {
    const body = ENCODER.encode(JSON.stringify({ jsonrpc: '2.0', ...message }))
    return [ENCODER.encode(`Content-Length: ${body.length}${HEADER_END}`), body]
}

const HEADER_END = '\r\n\r\n'
const ENCODER = new TextEncoder()

/** `head` with every chunk of `rest` after it, copied once — `head` itself where nothing follows. */
function joined(
    head: Uint8Array,
    rest: Uint8Array[],
    restLength: number,
): Uint8Array {
    if (rest.length === 1 && head.length === 0) return rest[0] as Uint8Array
    const out = new Uint8Array(head.length + restLength)
    out.set(head)
    let at = head.length
    for (const chunk of rest) {
        out.set(chunk, at)
        at += chunk.length
    }
    return out
}
