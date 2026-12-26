import { lastAtOrBefore } from '#shared/lastAtOrBefore.ts'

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
 * is the end of the run before it. A prop's name is a copy too, so it is renamed and hovered with the
 * prop, though `toSource` places a finding on it at its value (38.116): spans may not overlap, so one
 * whose value is on a later line of `source` gives that up, to be reported on the line of its value.
 */
export function shadowMappings(
    lowered: readonly Origin[],
    projected: readonly Origin[],
    source: string,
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
        // Runs ascend and never overlap, so from the first one ending past `from`.
        for (
            let index = lastAtOrBefore(projected, endOf, from) + 1;
            ;
            index += 1
        ) {
            const origin = projected[index]
            if (origin === undefined || origin.at >= runEnd) break
            const start = Math.max(from, origin.at)
            const end = Math.min(runEnd, origin.at + origin.length)
            if (end <= start) continue
            own(start)
            const written = run.at + start - run.source
            const copied = origin.source + start - origin.at
            const pinned = projected[index + 1]
            mappings.push(
                pinned?.at === origin.at &&
                    source.slice(copied, pinned.source).includes('\n')
                    ? scaffolding(written, end - start, pinned.source)
                    : [written, end - start, copied, end - start, 0],
            )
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

const endOf = (origin: Origin): number => origin.at + origin.length
