import { HANG_MILLISECONDS } from './HANG_MILLISECONDS.ts'

/** Waits for `holds`, and throws naming `what` never came once a wait is a hang. */
export async function until(
    holds: () => boolean,
    what = 'held',
): Promise<void> {
    const givenUp = Date.now() + HANG_MILLISECONDS
    while (!holds()) {
        if (Date.now() > givenUp) throw new Error(`never ${what}`)
        await Bun.sleep(5)
    }
}
