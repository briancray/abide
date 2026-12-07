let origin: string | undefined

// How many times the service has been asked for each id.
const asked = new Map<string, number>()

/**
 * A service on a bad day: item 1 answers every third ask, item 2 never answers, and no other item
 * is on it.
 */
export function serviceOrigin(): string {
    if (origin === undefined) {
        const service = Bun.serve({
            hostname: '127.0.0.1',
            port: 0,
            fetch(request) {
                const id = new URL(request.url).pathname.split('/').pop() ?? ''
                const count = (asked.get(id) ?? 0) + 1
                asked.set(id, count)
                if (id === '2' || (id === '1' && count % 3 !== 0))
                    return new Response('busy', { status: 503 })
                if (id !== '1')
                    return new Response('no such item', { status: 404 })
                return Response.json({ id: 1, name: 'Item 1' })
            },
        })
        service.unref()
        origin = service.url.origin
    }
    return origin
}
