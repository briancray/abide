/**
 * The end of what `stream` says, kept as it arrives, and its reading done: only the last 2000
 * characters are kept, since a process open for hours says more than a failure shows. A read that
 * fails loses only the tail, so `read` never rejects.
 */
export function tailOf(stream: ReadableStream<Uint8Array>): {
    said: () => string
    read: Promise<void>
} {
    let said = ''
    const read = (async () => {
        const decoder = new TextDecoder()
        for await (const chunk of stream)
            said = (said + decoder.decode(chunk, { stream: true })).slice(-2000)
    })().catch(() => {})
    return { said: () => said, read }
}
