// WHAT EACH MEMBER OF AN OPTIONS TYPE IS FOR, read off the JSDoc abide's own source writes on it, so
// a page's option table says what its type does without a second copy that could drift from it.
// Read once per package, on the server: every type under its `src`, each member with the comment
// above it, and the types its declaration builds on. A harness page reads the harness's, and every
// other page abide's: the two declare types of the same name.

// `node:fs` for its synchronous read, which bun has no api for: a render sends its first byte once
// the microtasks of setup have run (41.19), and a page's markdown twin reads that first answer, so an
// async read here would leave the option tables' descriptions out of the twin.
import { readFileSync } from 'node:fs'

import { workspaceDirectory } from './exampleDirectory.server.ts'

type Declared = { docs: Map<string, string>; builtOn: string[] }

const declared = new Map<string, Map<string, Declared>>()
// Every object spelled in braces anywhere in a package's source — a parameter's `options: { … }`, a
// return's — by its members, each with its JSDoc or `''`.
const spelledInPlace = new Map<string, InPlace[]>()

const HEAD = /^(?:export )?type (\w+)\b/
// A member by its name, an index signature by itself — `[field: string]` — or a symbol's key:
// `[Symbol.asyncDispose]`.
const MEMBER =
    /^\s*(?:readonly )?(?:get )?['"]?([\w:-]+|\[\w+: \w+\]|\[Symbol\.\w+\])['"]?\??[:(<]/
const BUILT_ON = /\b([A-Z]\w*)\b/g

// A TYPE IS READ BY ITS BRACES: a member is a line standing at the depth of the type's own object,
// however far the object is indented, and the names outside every brace — the head's, a conditional
// type's arms, what a closing line joins on with `&` — are the types it is built on. A comment's
// braces are prose, so a comment line is not counted.
function index(source: string): Map<string, Declared> {
    const found = new Map<string, Declared>()
    const root = `${workspaceDirectory()}/packages/${source}/src`
    for (const path of new Bun.Glob('**/*.ts').scanSync(root)) {
        const lines = readFileSync(`${root}/${path}`, 'utf8').split('\n')
        let current: Declared | undefined
        let depth = 0
        let comment: string[] | undefined
        let doc = ''
        for (const line of lines) {
            const head = HEAD.exec(line)
            if (head !== null) {
                current = { docs: new Map(), builtOn: [] }
                if (!found.has(head[1] as string))
                    found.set(head[1] as string, current)
                depth = 0
                doc = ''
            }
            if (current === undefined) continue
            const trimmed = line.trim()
            // A declaration ends at the blank line after it, outside every brace it opened.
            if (trimmed === '' && depth === 0) {
                current = undefined
                continue
            }
            if (comment !== undefined) {
                if (trimmed.endsWith('*/')) {
                    comment.push(trimmed.slice(0, -2).replace(/^\*\s?/, ''))
                    if (depth === 1) doc = comment.join(' ').trim()
                    comment = undefined
                } else comment.push(trimmed.replace(/^\*\s?/, ''))
                continue
            }
            if (trimmed.startsWith('/**')) {
                if (trimmed.endsWith('*/')) {
                    if (depth === 1) doc = trimmed.slice(3, -2).trim()
                } else comment = [trimmed.slice(3)]
                continue
            }
            if (trimmed.startsWith('//')) continue
            if (depth === 1) {
                const member = MEMBER.exec(line)
                if (member !== null) {
                    if (doc !== '' && !current.docs.has(member[1] as string))
                        current.docs.set(member[1] as string, doc)
                    doc = ''
                }
            }
            if (depth === 0) {
                const after =
                    head !== null ? line.slice(line.indexOf('=') + 1) : line
                if (line.includes('=') || head === null)
                    for (const match of after
                        .split('{')[0]
                        ?.matchAll(BUILT_ON) ?? [])
                        current.builtOn.push(match[1] as string)
            }
            for (const character of line)
                if (character === '{') depth += 1
                else if (character === '}') {
                    depth -= 1
                    // `} & KeyOption<Option, Key>`: what the object is joined to is built on too.
                    if (depth === 0)
                        for (const match of line
                            .slice(line.lastIndexOf('}') + 1)
                            .matchAll(BUILT_ON))
                            current.builtOn.push(match[1] as string)
                }
        }
    }
    return found
}

// A member DECLARED, as an object type spells one — `name?: T`, `name<T>(…): R`, `name(…): R` — and
// not a call or an assignment in a function body: `replace()` alone on a line is no `{ replace }`.
const DECLARED =
    /^\s*(?:readonly )?(?:get )?['"]?([\w:-]+|\[\w+: \w+\]|\[Symbol\.\w+\])['"]?\??(?::|<|\(.*\)\s*:)/

/** A brace block of a package's source: the members declared at its own depth, and its file. */
type InPlace = { members: Map<string, string>; file: string }

// AN OBJECT SPELLED IN PLACE HAS NO NAME TO FIND IT BY, so every brace block is kept with the
// members declared at its own depth, and a page's table finds the blocks holding its members.
function indexInPlace(source: string): InPlace[] {
    const blocks: InPlace[] = []
    const root = `${workspaceDirectory()}/packages/${source}/src`
    for (const path of new Bun.Glob('**/*.ts').scanSync(root)) {
        const lines = readFileSync(`${root}/${path}`, 'utf8').split('\n')
        const open: Map<string, string>[] = []
        let comment: string[] | undefined
        let doc = ''
        for (const line of lines) {
            const trimmed = line.trim()
            if (comment !== undefined) {
                if (trimmed.endsWith('*/')) {
                    comment.push(trimmed.slice(0, -2).replace(/^\*\s?/, ''))
                    doc = comment.join(' ').trim()
                    comment = undefined
                } else comment.push(trimmed.replace(/^\*\s?/, ''))
                continue
            }
            if (trimmed.startsWith('/**')) {
                if (trimmed.endsWith('*/')) doc = trimmed.slice(3, -2).trim()
                else comment = [trimmed.slice(3)]
                continue
            }
            if (trimmed.startsWith('//')) continue
            const innermost = open.at(-1)
            const member = DECLARED.exec(line)
            if (innermost !== undefined && member !== null) {
                const name = member[1] as string
                if (!innermost.has(name)) innermost.set(name, doc)
            }
            doc = ''
            for (const character of line)
                if (character === '{') open.push(new Map())
                else if (character === '}') {
                    const closed = open.pop()
                    // A block with no JSDoc is a value — an object literal in a body, `{ root:
                    // options.root }` — and never the type a table spells.
                    if (closed === undefined) continue
                    let documented = false
                    for (const doc of closed.values())
                        if (doc !== '') {
                            documented = true
                            break
                        }
                    if (documented) blocks.push({ members: closed, file: path })
                }
        }
    }
    return blocks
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
    let blocks = spelledInPlace.get(source)
    if (blocks === undefined) {
        blocks = indexInPlace(source)
        spelledInPlace.set(source, blocks)
    }
    const names = key.slice(1, -1).split(',')
    const sharing: { block: InPlace; shared: number }[] = []
    let tightest = Number.POSITIVE_INFINITY
    for (const block of blocks) {
        let shared = 0
        for (const name of names) if (block.members.has(name)) shared += 1
        if (shared === 0) continue
        sharing.push({ block, shared })
        if (shared === names.length)
            tightest = Math.min(tightest, block.members.size)
    }
    const docs: Record<string, string> = {}
    const take = (block: InPlace): void => {
        for (const name of names) {
            const doc = block.members.get(name)
            if (doc) docs[name] ??= doc
        }
    }
    if (tightest !== Number.POSITIVE_INFINITY) {
        for (const { block, shared } of sharing)
            if (shared === names.length && block.members.size === tightest)
                take(block)
        return docs
    }
    sharing.sort(
        (one, other) =>
            other.shared - one.shared ||
            one.block.members.size - other.block.members.size,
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
    let indexed = declared.get(source)
    if (indexed === undefined) {
        indexed = index(source)
        declared.set(source, indexed)
    }
    const answer: Record<string, Record<string, string>> = {}
    for (const type of types) {
        if (type.startsWith('{')) {
            answer[type] = inPlaceDocs(type, source)
            continue
        }
        const docs: Record<string, string> = {}
        const pending = [type]
        const seen = new Set<string>()
        while (pending.length > 0) {
            const name = pending.shift() as string
            if (seen.has(name)) continue
            seen.add(name)
            const one = indexed.get(name)
            if (one === undefined) continue
            for (const [member, doc] of one.docs) docs[member] ??= doc
            for (const next of one.builtOn) pending.push(next)
        }
        answer[type] = docs
    }
    for (const docs of Object.values(answer))
        for (const member of Object.keys(docs))
            docs[member] = withoutCitation(docs[member] as string)
    return answer
}

/** A description without the clause numbers the source opens it with: `52.42 — the blocks` reads `The blocks`. */
function withoutCitation(doc: string): string {
    const said = doc.replace(/^\d+\.\d+(?:(?:,| and)\s*\d+\.\d+)*\s*—\s*/, '')
    return said.charAt(0).toUpperCase() + said.slice(1)
}
