// 18.50 — THE LAST ENTRY A READER HOLDS, as `Last-Event-ID` carries it: the log it was read from, then its
// number there. Written as an event's `id` and by a browser's wire, and read where the read is answered.

/** What a reader holds of the log `log`, through entry `seq`. */
export function heldPosition(log: string, seq: number): string {
    return `${log}:${seq}`
}

/** The number `held` names in the log `log`, or `undefined` where it names another log's, or nothing. */
export function positionIn(
    log: string,
    held: string | null,
): number | undefined {
    if (held === null || !held.startsWith(`${log}:`)) return undefined
    const seq = held.slice(log.length + 1)
    return /^\d+$/.test(seq) ? Number(seq) : undefined
}
