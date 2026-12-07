/**
 * A FRAME'S OWN CALLS, heard: its `fetch` wrapped, so `heard` is told of each call a page in it makes
 * — the request as sent, its body, and the response as answered. Once per window: a navigation the
 * frame loads is a window of its own, and wrapping one twice would tell of each call twice.
 */
export function hearFetches(
    frameWindow: {
        fetch: (
            input: RequestInfo | URL,
            init?: RequestInit,
        ) => Promise<Response>
    },
    heard: (request: Request, sent: string, answer: Response) => void,
): void {
    const marked = frameWindow as unknown as { abideDocsHeard?: true }
    if (marked.abideDocsHeard) return
    marked.abideDocsHeard = true
    const own = frameWindow.fetch.bind(frameWindow)
    frameWindow.fetch = async (input, init) => {
        const request = new Request(input, init)
        const sent =
            init?.body === undefined || init.body === null
                ? ''
                : String(init.body)
        const answer = await own(input, init)
        heard(request, sent, answer)
        return answer
    }
}
