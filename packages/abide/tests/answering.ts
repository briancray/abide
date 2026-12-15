/**
 * A `fetch` that answers every request with what `answer` makes, recording each address asked in
 * `asked` — a server a test stands in for without listening.
 */
export function answering(
    answer: () => Response,
    asked: string[] = [],
): typeof fetch {
    return (async (address: string | URL | Request) => {
        asked.push(String(address))
        return answer()
    }) as unknown as typeof fetch
}
