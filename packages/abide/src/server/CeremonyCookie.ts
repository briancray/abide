// WHAT A SIGN-IN HOLDS BETWEEN ITS TWO REQUESTS — a login sent to a provider (26.51) or a passkey's
// challenge (26.61) — in the browser that began it, so any process of the app can finish it. Sealed as
// the principal is, under a header of its own kind, so neither is ever read as the other.

import { cookies } from '#shared/cookies.ts'

import { openedUnder, sealedClaims, sealHeader } from './principal.ts'

/** 26.69 — how many a browser holds of one kind: tabs begun and left. */
const MOST = 5

/** What names a cookie, taken from a random token alone: an answer's may be anything. */
const TOKEN = /^[\w-]{43}$/

export class CeremonyCookie {
    readonly #prefix: string
    readonly #header: string
    readonly #seconds: number

    /** Cookies whose names begin with `prefix`, each standing `seconds`. */
    constructor(prefix: string, kind: string, seconds: number) {
        this.#prefix = prefix
        this.#header = sealHeader(kind)
        this.#seconds = seconds
    }

    /** Keeps `held` under the random `token` its answer brings, for what `asker` names; `crossSite` where another site posts the answer back. */
    keep(
        token: string,
        held: Record<string, unknown>,
        asker: string,
        crossSite = false,
    ): void {
        const sealed = sealedClaims(
            held,
            Date.now() + this.#seconds * 1000,
            asker,
            this.#header,
        )
        const jar = cookies()
        // A browser sends the cookies of one path oldest first (RFC 6265 5.4).
        const begun = [...jar]
            .map(([name]) => name)
            .filter((name) => name.startsWith(this.#prefix))
        for (const name of begun.slice(0, 1 - MOST)) jar.delete(name)
        jar.set(this.#named(token), sealed, {
            httpOnly: true,
            maxAge: this.#seconds,
            // A browser takes `SameSite=None` with `Secure` alone.
            ...(crossSite
                ? { sameSite: 'none', secure: true }
                : { sameSite: 'lax' }),
        })
    }

    /** What is kept under `token`, taken from the browser; `undefined` where none stands. */
    take(token: unknown): Record<string, unknown> | undefined {
        if (typeof token !== 'string' || !TOKEN.test(token)) return undefined
        const name = this.#named(token)
        const sealed = cookies().get(name)
        if (sealed === null) return undefined
        cookies().delete(name)
        return openedUnder(this.#header, sealed)?.claims
    }

    #named(token: string): string {
        return `${this.#prefix}${token.slice(0, 12)}`
    }
}
