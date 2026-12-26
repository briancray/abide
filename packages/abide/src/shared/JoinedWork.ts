/**
 * Work several calls wait on at once, ended once no call does: a `pipe`'s item joined by its key
 * (57.13, 57.24) and a `job`'s run in flight (54.44, 54.45).
 *
 * A call's signal takes that call alone out of the wait, and the last one out ends the work — save
 * where it is `held`, which a waiter no signal can take out makes it. A value's load has a rule of its
 * own (`callLoad.ts`, 16.48): it outlives its callers' promises and is asked for again by generation.
 */
export class JoinedWork {
    controller: AbortController
    callers: number
    held: boolean

    constructor() {
        this.controller = new AbortController()
        this.callers = 0
        this.held = false
    }

    /**
     * One call's wait on `work`: what it settles to, or `told`'s reason where that aborts first. A
     * call given no signal holds it.
     * `ended` runs as the last call out ends the work, ahead of its abort.
     */
    wait<Result>(
        work: Promise<Result>,
        told: AbortSignal | undefined,
        ended?: () => void,
    ): Promise<Result> {
        if (told === undefined) {
            this.held = true
            return work
        }
        return new Promise<Result>((answered, refused) => {
            this.callers += 1
            const leave = (): void => {
                this.callers -= 1
                refused(told.reason)
                if (this.callers > 0 || this.held) return
                ended?.()
                this.controller.abort(told.reason)
            }
            if (told.aborted) {
                leave()
                return
            }
            told.addEventListener('abort', leave, { once: true })
            work.then(
                (settled) => {
                    told.removeEventListener('abort', leave)
                    answered(settled)
                },
                (thrown: unknown) => {
                    told.removeEventListener('abort', leave)
                    refused(thrown)
                },
            )
        })
    }
}
