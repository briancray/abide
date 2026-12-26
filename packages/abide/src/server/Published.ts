/** How long what a provider publishes is held, and how soon it is asked again for more or after a failure. */
const HELD_MILLISECONDS = 60 * 60 * 1000
const AGAIN_MILLISECONDS = 60_000

/**
 * One document a provider publishes, asked for once however many wait. 26.56.
 *
 * THE LAST GOOD ONE OUTLIVES A FAILED READ, asked for again a minute on: dropped, it would turn away every
 * login while its provider's documents are down, and unthrottled each would wait out the timeout.
 */
export class Published<Document> {
    readonly #read: () => Promise<Document>
    #held: Document | undefined
    #readAt = 0
    #triedAt = 0
    #reading: Promise<Document> | undefined

    /** The document `read` answers, which throws for one not to be held. */
    constructor(read: () => Promise<Document>) {
        this.#read = read
    }

    /** The document; `again` where the one held lacks what was looked for. */
    async get(again = false): Promise<Document> {
        const held = this.#held
        if (held !== undefined) {
            const now = Date.now()
            if (!again && now - this.#readAt < HELD_MILLISECONDS) return held
            if (
                this.#reading === undefined &&
                now - this.#triedAt < AGAIN_MILLISECONDS
            )
                return held
        }
        this.#reading ??= this.#asked()
        try {
            return await this.#reading
        } catch (thrown) {
            if (held === undefined) throw thrown
            return held
        }
    }

    async #asked(): Promise<Document> {
        this.#triedAt = Date.now()
        try {
            const read = await this.#read()
            this.#held = read
            this.#readAt = this.#triedAt
            return read
        } finally {
            this.#reading = undefined
        }
    }
}
