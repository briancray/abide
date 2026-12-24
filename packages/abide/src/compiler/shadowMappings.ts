import type { Origin } from './projectShadow.ts'
import { mapBack } from './ShadowMap.ts'

/**
 * One span of the module and the span of the `.abide` it came from, as a content mapper reports it:
 * `[start, length, sourceStart, sourceLength, kind, features]`, where kind 0 is a copy of the source
 * byte for byte and kind 1 a span placed as a whole. Its features are what an editor may ask there.
 */
export type ShadowMapping = [number, number, number, number, 0 | 1, number?]

/** The features of a span nothing but a finding is placed by. */
const FINDINGS_ALONE = 0

/**
 * 38.346 — where each span of the lowered module stands in the `.abide` it was made of, through the
 * projection between them.
 *
 * EVERY POSITION HAS A PLACE, the one `ShadowMap.toSource` gives it, so a finding `abide check`
 * reports is one TypeScript reports: a run both copied is a copy, and what either wrote of its own
 * is the end of the run before it.
 */
export function shadowMappings(
    lowered: readonly Origin[],
    projected: readonly Origin[],
): ShadowMapping[] {
    const mappings: ShadowMapping[] = []
    for (let at = 0; at < lowered.length; at += 1) {
        const run = lowered[at] as Origin
        const runEnd = run.source + run.length
        let from = run.source
        const own = (end: number): void => {
            if (end > from)
                mappings.push(
                    scaffolding(
                        run.at + from - run.source,
                        end - from,
                        mapBack(projected, from),
                    ),
                )
        }
        for (let index = firstEndingAfter(projected, from); ; index += 1) {
            const origin = projected[index]
            if (origin === undefined || origin.at >= runEnd) break
            const start = Math.max(from, origin.at)
            const end = Math.min(runEnd, origin.at + origin.length)
            if (end <= start) continue
            own(start)
            mappings.push([
                run.at + start - run.source,
                end - start,
                origin.source + start - origin.at,
                end - start,
                0,
            ])
            from = end
        }
        own(runEnd)
        const next = lowered[at + 1]
        const gap = run.at + run.length
        if (next !== undefined && next.at > gap)
            mappings.push(
                scaffolding(gap, next.at - gap, mapBack(projected, runEnd)),
            )
    }
    return mappings
}

function scaffolding(
    start: number,
    length: number,
    source: number,
): ShadowMapping {
    return [start, length, source, 0, 1, FINDINGS_ALONE]
}

/** The first run ending after `position`; runs ascend and never overlap. */
function firstEndingAfter(
    origins: readonly Origin[],
    position: number,
): number {
    let low = 0
    let high = origins.length
    while (low < high) {
        const middle = (low + high) >> 1
        const origin = origins[middle] as Origin
        if (origin.at + origin.length > position) high = middle
        else low = middle + 1
    }
    return low
}
