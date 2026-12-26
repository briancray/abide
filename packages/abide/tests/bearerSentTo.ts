import { sealedFetch } from '#server/heldSeals.ts'

/** The `authorization` a call to the app at `app` carries, answered with the seal `refreshed` where one is given. */
export async function bearerSentTo(
    app: string,
    refreshed?: string,
): Promise<string | null> {
    let bearer = null as string | null
    const fetcher = (async (_address: string, init?: RequestInit) => {
        bearer = new Headers(init?.headers).get('authorization')
        return new Response(null, {
            headers: refreshed === undefined ? {} : { 'abide-seal': refreshed },
        })
    }) as typeof fetch
    await sealedFetch(app, app, {}, fetcher)
    return bearer
}
