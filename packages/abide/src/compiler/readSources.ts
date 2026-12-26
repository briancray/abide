import { type CheckerAnswer, UNCHECKED } from './CheckerAnswer.ts'
import type { Diagnostics } from './Diagnostics.ts'
import { type AbideFile, parseAbide } from './parseAbide.ts'
import type { TypeSession } from './TypeSession.ts'

// EVERY COMPILE OF A `.abide` STARTS THE SAME WAY: the text parsed, then every file read by the
// checker in one snapshot. `abide build`, `abide check` and an editor's one file differ only in
// what a refusal does (`Diagnostics`) — the build stops at it, and a check reports it and goes on with
// the rest.

/** One `.abide`, parsed. `quiet` is read for its props alone and reported on by nobody (33.4). */
export type ParsedSource = {
    path: string
    text: string
    file: AbideFile
    quiet: boolean
}

/** One `.abide` as the emitters and the checked lowering take it: parsed, and answered. */
export type ReadSource<Source extends ParsedSource = ParsedSource> = Source & {
    answer: CheckerAnswer
}

/** Each `.abide` as last parsed, by path, with the text it was parsed from. */
export type ParsedFiles = Map<string, Pick<ParsedSource, 'text' | 'file'>>

/**
 * Each source parsed, around a source the parser refuses — a quiet one's refusal is nobody's. One
 * `kept` holds at the same text is not parsed again.
 */
export function parseSources(
    sources: readonly {
        path: string
        text: string
        quiet?: boolean | undefined
    }[],
    refusals: Diagnostics,
    kept?: ParsedFiles,
): ParsedSource[] {
    const parsed: ParsedSource[] = []
    for (const source of sources) {
        const quiet = source.quiet === true
        const { path, text } = source
        const held = kept?.get(path)
        let file: AbideFile
        if (held?.text === text) file = held.file
        else
            try {
                file = parseAbide(text)
                kept?.set(path, { text, file })
            } catch (thrown) {
                if (!quiet) refusals.at(path, thrown, text)
                continue
            }
        parsed.push({
            path,
            text,
            file,
            quiet,
        })
    }
    return parsed
}

/**
 * Each parsed source with the checker's answer — in one snapshot — the compiler's warnings kept in
 * `diagnostics`.
 *
 * ONE SNAPSHOT FOR THE LOT, which is the whole of the compiler's build time (`readsFor`). Where
 * `diagnostics` collects, a batch that refuses is asked again a file at a time, so which file it was
 * is known and the others still answer; where it throws, so does the batch.
 */
export async function readSources<Source extends ParsedSource>(
    session: TypeSession,
    parsed: readonly Source[],
    diagnostics: Diagnostics,
): Promise<ReadSource<Source>[]> {
    try {
        const { answers, warnings } = await session.readsFor(parsed)
        diagnostics.warn(warnings)
        return answered(parsed, answers)
    } catch (thrown) {
        if (!diagnostics.collecting) throw thrown
    }
    const read: ReadSource<Source>[] = []
    for (const source of parsed)
        try {
            const alone = await session.readsFor([source])
            read.push(...answered([source], alone.answers))
            diagnostics.warn(alone.warnings)
        } catch (thrown) {
            if (!source.quiet) diagnostics.at(source.path, thrown)
        }
    return read
}

function answered<Source extends ParsedSource>(
    parsed: readonly Source[],
    answers: readonly CheckerAnswer[],
): ReadSource<Source>[] {
    const read: ReadSource<Source>[] = []
    for (let at = 0; at < parsed.length; at += 1)
        read.push({
            ...(parsed[at] as Source),
            answer: answers[at] ?? UNCHECKED,
        })
    return read
}
