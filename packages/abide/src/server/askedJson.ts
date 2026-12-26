import { isRecord } from '#shared/isRecord.ts'

/** How long a provider is waited on. */
const PROVIDER_MILLISECONDS = 10_000

/** What a provider answers at `url` as JSON. A redirect is refused, so a secret goes where it was sent. */
export async function askedJson(
    url: string,
    init?: RequestInit,
): Promise<Record<string, unknown>> {
    const answer = await fetch(url, {
        ...init,
        headers: { accept: 'application/json', ...init?.headers },
        redirect: 'error',
        signal: AbortSignal.timeout(PROVIDER_MILLISECONDS),
    })
    const { origin, pathname } = new URL(url)
    let body: unknown
    try {
        body = await answer.json()
    } catch {
        body = undefined
    }
    // Its `error` names what it refused; the body is not written, since a grant's holds tokens.
    if (!answer.ok || !isRecord(body) || body.error !== undefined)
        throw new Error(
            `${origin}${pathname} answered ${answer.status}${isRecord(body) && typeof body.error === 'string' ? ` ${body.error}` : ''}`,
        )
    return body
}
