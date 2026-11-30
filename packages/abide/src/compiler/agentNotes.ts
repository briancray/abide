// 38.195-38.197 — WHAT AN APP'S `AGENTS.md` RESTATES OF ABIDE. Every abide fact an agent needs
// ships in the package's `ABIDE.md` and updates with it; a copy in the app's own notes is a second
// statement that stops being true one release later. A paragraph counts only where it is WORD FOR
// WORD one `ABIDE.md` holds or one an earlier scaffold wrote — the app's own rewording of a fact is
// its own text, and nothing here guesses at it.

import { ABIDE_DIRECTORY } from '#server/ABIDE_DIRECTORY.ts'

import { type Diagnosis, diagnosisAt } from './Diagnostics.ts'
import { lineStarts } from './lineOf.ts'

/** One paragraph of a markdown file, over the lines `[start, end)`, its text whitespace-collapsed. */
type Paragraph = { start: number; end: number; text: string; heading: boolean }

const OPENS_PARAGRAPH = /^(?:#{1,6}\s|[-*+]\s|\d+[.)]\s)/
const FENCE = /^\s*(?:```|~~~)/

/**
 * 38.197 — the paragraphs of `lines`: a heading line, a list item with the lines under it, a fenced
 * block, or a run of lines between blank lines.
 */
export function paragraphsOf(lines: readonly string[]): Paragraph[] {
    const paragraphs: Paragraph[] = []
    let start = -1
    let fenced = false
    const close = (end: number): void => {
        if (start < 0) return
        let text = ''
        for (let line = start; line < end; line++)
            text += ` ${lines[line] as string}`
        paragraphs.push({
            start,
            end,
            text: text.replace(/\s+/g, ' ').trim(),
            heading: (lines[start] as string).startsWith('#'),
        })
        start = -1
    }
    for (let index = 0; index < lines.length; index++) {
        const line = lines[index] as string
        if (fenced) {
            if (FENCE.test(line)) {
                fenced = false
                close(index + 1)
            }
            continue
        }
        if (FENCE.test(line)) {
            close(index)
            start = index
            fenced = true
            continue
        }
        if (line.trim() === '') {
            close(index)
            continue
        }
        if (OPENS_PARAGRAPH.test(line)) close(index)
        if (start < 0) start = index
        if (line.startsWith('#')) close(index + 1)
    }
    close(lines.length)
    return paragraphs
}

/**
 * What a paragraph restates (38.196) — read once from the package running, so the `ABIDE.md` compared
 * against is the one installed.
 */
let owned: Promise<Set<string>> | undefined

function restatedOfAbide(): Promise<Set<string>> {
    owned ??= (async () => {
        const restated = new Set<string>()
        for (const file of [
            `${import.meta.dir}/EARLIER_AGENT_NOTES.md`,
            `${ABIDE_DIRECTORY}ABIDE.md`,
        ])
            for (const paragraph of paragraphsOf(
                (await Bun.file(file).text()).split('\n'),
            ))
                if (!paragraph.heading) restated.add(paragraph.text)
        for (const paragraph of paragraphsOf(
            (
                await Bun.file(`${ABIDE_DIRECTORY}scaffold/AGENTS.md`).text()
            ).split('\n'),
        ))
            restated.delete(paragraph.text)
        return restated
    })()
    return owned
}

/** 38.196 — a warning at each paragraph of `AGENTS.md` under `directory` that restates abide. */
export async function agentNoteFindings(
    directory: string,
): Promise<Diagnosis[]> {
    const file = Bun.file(`${directory}/AGENTS.md`)
    if (!(await file.exists())) return []
    const text = await file.text()
    const lines = text.split('\n')
    const restated = await restatedOfAbide()
    const found: Diagnosis[] = []
    const starts = lineStarts(text)
    for (const paragraph of paragraphsOf(lines)) {
        if (!paragraph.heading && restated.has(paragraph.text))
            found.push(
                diagnosisAt(
                    file.name as string,
                    text,
                    starts[paragraph.start] as number,
                    'warning',
                    'this paragraph restates what the installed `@abide/abide/ABIDE.md` holds, and stops being true as abide changes; remove it. RULEBOOK 38.196.',
                ),
            )
    }
    return found
}
