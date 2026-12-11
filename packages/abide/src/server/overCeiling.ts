import type { Failed } from '#shared/Failed.ts'
import { refuse } from '#shared/refuse.ts'

/** 16.55 — the refusal of a body past `ceiling`, however it was read. */
export function overCeiling(ceiling: number): Failed<'HttpError', undefined> {
    return refuse(413, `The request body is over ${ceiling} bytes.`)
}
