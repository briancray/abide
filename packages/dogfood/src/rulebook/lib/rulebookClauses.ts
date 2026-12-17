import { CLAUSE } from './CLAUSE.ts'

/**
 * Splits RULEBOOK.md into its numbered clauses, each an id and its text on one line.
 *
 * The reading the citation gates, the report of the clauses nothing cites and the site's clause texts
 * share. `rulebookOf` splits differently, and `tests/rulebookPage.test.ts` holds the two to the same ids.
 * A clause opens its own paragraph, its number first.
 */
export function rulebookClauses(
    rulebook: string,
): { id: string; text: string }[] {
    const clauses: { id: string; text: string }[] = []
    for (const paragraph of rulebook.split(/\n\s*\n/)) {
        const clause = CLAUSE.exec(paragraph.trim())
        if (clause)
            clauses.push({
                id: clause[1] ?? '',
                text: (clause[2] ?? '').replace(/\n/g, ' '),
            })
    }
    return clauses
}

/**
 * Matches a clause number where prose cites one.
 *
 * A measurement carries the same digits, so a reader that cares tells the two apart by what
 * follows.
 */
/** RFC 2119's keywords: what makes a line of the rulebook a requirement. */
export const REQUIREMENT =
    /\b(MUST NOT|MUST|SHALL NOT|SHALL|SHOULD NOT|SHOULD|MAY)\b/

export const CITATION = /\b(\d{1,2}\.\d{1,3})\b/g
