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

const HEAD = /^(?:export )?type (\w+)\b/
// A member by its name, an index signature by itself — `[field: string]` — or a symbol's key:
// `[Symbol.asyncDispose]`.
const MEMBER =
    /^\s*(?:readonly )?(?:get )?(\w+|\[\w+: \w+\]|\[Symbol\.\w+\])\??[:(<]/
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
    return answer
}
