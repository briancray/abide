// WHAT EACH MEMBER OF AN OPTIONS TYPE IS FOR, read off the JSDoc abide's own source writes on it, so
// a page's option table says what its type does without a second copy that could drift from it.
// TypeScript's checker reads it at build (`scripts/memberDocs.ts`) into `MEMBER_DOCS`; this answers
// a page from that. A harness page reads the harness's, and every other page abide's: the two
// declare types of the same name.

// `node:fs` for its synchronous read, which bun has no api for: a render sends its first byte once
// the microtasks of setup have run (41.19), and a page's markdown twin reads that first answer, so an
// async read here would leave the option tables' descriptions out of the twin.
import { readFileSync } from 'node:fs'

import { MEMBER_DOCS } from './MEMBER_DOCS.ts'

/** A type literal of a package's source: its members, each with its JSDoc or `''`, and its file. */
type InPlace = { members: Record<string, string>; file: string }

/** What `scripts/memberDocs.ts` writes for one package, and this reads. */
export type Indexed = {
    /** Each named type's members, each with its JSDoc. */
    named: Record<string, Record<string, string>>
    /** Each type literal with a documented member. */
    inPlace: InPlace[]
}

let indexed: Record<string, Indexed> | undefined

function indexOf(source: string): Indexed {
    indexed ??= JSON.parse(readFileSync(MEMBER_DOCS, 'utf8')) as Record<
        string,
        Indexed
    >
    const one = indexed[source]
    if (one === undefined)
        throw new Error(
            `docs: ${MEMBER_DOCS} holds no ${source}; run the build`,
        )
    return one
}

/**
 * The JSDoc of an object spelled in place, found by its members' names: `{a,b,c}`.
 *
 * THE TIGHTEST BLOCK HOLDING EVERY MEMBER answers where there is one: a `{ sections }` is not every
 * object with a `sections` among others. Where the source spells the object as an intersection —
 * `Margins & { root; once }` — no block holds them all, so the parts are found instead: blocks
 * sharing two or more of the members, most first, and a lone member only from a file one of those
 * is in. A block with no JSDoc in it is a value rather than a type, and is not indexed.
 */
function inPlaceDocs(key: string, source: string): Record<string, string> {
    const blocks = indexOf(source).inPlace
    const names = key.slice(1, -1).split(',')
    const sharing: { block: InPlace; shared: number; size: number }[] = []
    let tightest = Number.POSITIVE_INFINITY
    for (const block of blocks) {
        let shared = 0
        for (const name of names) if (name in block.members) shared += 1
        if (shared === 0) continue
        const size = Object.keys(block.members).length
        sharing.push({ block, shared, size })
        if (shared === names.length) tightest = Math.min(tightest, size)
    }
    const docs: Record<string, string> = {}
    const take = (block: InPlace): void => {
        for (const name of names) {
            const doc = block.members[name]
            if (doc) docs[name] ??= doc
        }
    }
    if (tightest !== Number.POSITIVE_INFINITY) {
        for (const { block, shared, size } of sharing)
            if (shared === names.length && size === tightest) take(block)
        return docs
    }
    sharing.sort(
        (one, other) => other.shared - one.shared || one.size - other.size,
    )
    const files = new Set<string>()
    for (const { block, shared } of sharing)
        if (shared >= 2) {
            take(block)
            files.add(block.file)
        }
    for (const { block, shared } of sharing)
        if (shared === 1 && files.has(block.file)) take(block)
    return docs
}

/**
 * Each of `types`' members' JSDoc, by type and member, a member of a type it builds on included, read
 * from the package `source` — `abide` or `harness`.
 */
export function memberDocsOf(
    types: readonly string[],
    source: 'abide' | 'harness',
): Record<string, Record<string, string>> {
    const answer: Record<string, Record<string, string>> = {}
    for (const type of types) {
        const docs = type.startsWith('{')
            ? inPlaceDocs(type, source)
            : { ...indexOf(source).named[type] }
        for (const member of Object.keys(docs))
            docs[member] = withoutCitation(docs[member] as string)
        answer[type] = docs
    }
    return answer
}

/** A description without the clause numbers the source opens it with: `52.42 — the blocks` reads `The blocks`. */
function withoutCitation(doc: string): string {
    const said = doc.replace(/^\d+\.\d+(?:(?:,| and)\s*\d+\.\d+)*\s*—\s*/, '')
    return said.charAt(0).toUpperCase() + said.slice(1)
}
