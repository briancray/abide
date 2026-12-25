// SHORT-LIVED CODES A PERSON CARRIES BETWEEN TWO MACHINES — the bridge's pairing code (44.14) and a
// device login's two (26.30): each minted here, read while it stands, and gone once spent or lapsed.
// Held in this process for its life, so a restart in between costs the person one more try.

import { randomToken } from '#shared/randomToken.ts'

/** A code that stands until it is spent or `expires` passes. */
type Held<Entry> = { entry: Entry; expires: number }

export class ExpiringCodes<Entry> {
    readonly #held = new Map<string, Held<Entry>>()
    readonly #lifetime: number
    readonly #mint: () => string

    /** Codes standing `lifetime` milliseconds, each drawn by `mint`. */
    constructor(
        lifetime: number,
        mint: () => string = () => randomToken(12, 'base64url'),
    ) {
        this.#lifetime = lifetime
        this.#mint = mint
    }

    /** How many codes stand now, the lapsed cleared first. */
    get size(): number {
        const now = Date.now()
        for (const [code, held] of this.#held)
            if (held.expires <= now) this.#held.delete(code)
        return this.#held.size
    }

    /** `entry` held under a fresh code, a lapsed one cleared first: the code, and when it lapses. */
    hold(entry: Entry): { code: string; expires: number } {
        void this.size
        let code = this.#mint()
        while (this.#held.has(code)) code = this.#mint()
        const expires = Date.now() + this.#lifetime
        this.#held.set(code, { entry, expires })
        return { code, expires }
    }

    /** What `code` holds while it stands, a lapsed one cleared on the way. */
    get(code: string): Entry | undefined {
        const held = this.#held.get(code)
        if (held === undefined) return undefined
        if (held.expires > Date.now()) return held.entry
        this.#held.delete(code)
        return undefined
    }

    /** What `code` holds while it stands, spending it. */
    take(code: string): Entry | undefined {
        const entry = this.get(code)
        this.#held.delete(code)
        return entry
    }

    /** Spends `code`. */
    delete(code: string): void {
        this.#held.delete(code)
    }
}
