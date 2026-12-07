// WHAT EACH MEMBER OF A TYPE IS FOR, read by TypeScript's own checker off the JSDoc abide's source
// writes on it, and written to `.member-docs.json` for a page's option tables (40.33). Read once, at
// build: the checker is a process of its own, and a render reads its answer synchronously.
//
// A NAMED TYPE is every member the checker resolves on it — through `Pick`, an intersection, an
// `extends` — each with the JSDoc its declaration carries, wherever that is. AN OBJECT SPELLED IN
// PLACE has no name to find it by, so every type literal with a documented member is kept by its
// members, and `memberDocsOf` finds the blocks holding the members a table lists.

import type { Node, SourceFile } from 'typescript/unstable/ast'
import { getTextOfJSDocComment, SyntaxKind } from 'typescript/unstable/ast'
import { API, type NodeHandle } from 'typescript/unstable/async'

import { MEMBER_DOCS } from '../src/lib/MEMBER_DOCS.ts'

const WORKSPACE = new URL('../../../', import.meta.url).pathname
const SOURCES = ['abide', 'harness'] as const

type Indexed = {
    /** Each named type's members, each with its JSDoc. */
    named: Record<string, Record<string, string>>
    /** Each type literal with a documented member: its members, each with its JSDoc or `''`. */
    inPlace: { members: Record<string, string>; file: string }[]
}

/** The JSDoc written over `node`, its tags left out, its lines joined by a space. */
function docOf(node: Node): string {
    const written = node.jsDoc?.at(-1) as { comment?: unknown } | undefined
    if (written === undefined) return ''
    return (getTextOfJSDocComment(written.comment as never) ?? '')
        .replace(/\s+/g, ' ')
        .trim()
}

/** A member's name as a table spells it: `[Symbol.asyncDispose]` and `[field: string]` included. */
function memberName(member: Node, file: SourceFile): string | undefined {
    if (member.kind === SyntaxKind.IndexSignature)
        return written(file, member)
            .replace(/^readonly /, '')
            .replace(/\]:.*$/, ']')
    const name = (member as { name?: Node & { text?: string } }).name
    if (name === undefined) return undefined
    return name.text ?? written(file, name)
}

/** What `node` spells, the comments and whitespace before it left out, on one line. */
function written(file: SourceFile, node: Node): string {
    return file.text
        .slice(node.pos, node.end)
        .replace(/^(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*)*/, '')
        .replace(/\s+/g, ' ')
        .trim()
}

const MEMBER_KINDS = new Set([
    SyntaxKind.PropertySignature,
    SyntaxKind.MethodSignature,
    SyntaxKind.GetAccessor,
    SyntaxKind.SetAccessor,
    SyntaxKind.IndexSignature,
])

async function index(source: (typeof SOURCES)[number]): Promise<Indexed> {
    const tsconfig = `${WORKSPACE}packages/${source}/tsconfig.json`
    const api = new API({ cwd: `${WORKSPACE}packages/${source}` })
    try {
        const snapshot = await api.updateSnapshot({ openProjects: [tsconfig] })
        const project = snapshot.getProjects()[0]
        if (project === undefined)
            throw new Error(`docs: no project at ${tsconfig}`)
        const root = `${WORKSPACE}packages/${source}/src/`
        const indexed: Indexed = { named: {}, inPlace: [] }
        // Each named type's name, for the checker to find its symbol by.
        const declarations: Node[] = []
        for (const path of new Bun.Glob('**/*.ts').scanSync(root)) {
            const file = await project.program.getSourceFile(`${root}${path}`)
            if (file === undefined) continue
            const visit = (node: Node): void => {
                if (
                    node.kind === SyntaxKind.TypeAliasDeclaration ||
                    node.kind === SyntaxKind.InterfaceDeclaration
                )
                    declarations.push((node as unknown as { name: Node }).name)
                if (
                    node.kind === SyntaxKind.TypeLiteral ||
                    node.kind === SyntaxKind.InterfaceDeclaration
                ) {
                    const members: Record<string, string> = {}
                    let documented = false
                    for (const member of (
                        node as unknown as { members: Node[] }
                    ).members) {
                        if (!MEMBER_KINDS.has(member.kind)) continue
                        const name = memberName(member, file)
                        if (name === undefined) continue
                        const doc = docOf(member)
                        if (doc !== '') documented = true
                        if (!(name in members) || members[name] === '')
                            members[name] = doc
                    }
                    if (documented)
                        indexed.inPlace.push({ members, file: path })
                }
                node.forEachChild(visit)
            }
            file.forEachChild(visit)
        }
        const checker = project.checker
        for (const symbol of await checker.getSymbolAtLocation(declarations)) {
            if (symbol === undefined) continue
            // The first declaration of a name is the one a page means: two files may each declare one.
            if (symbol.name in indexed.named) continue
            const type = await checker.getDeclaredTypeOfSymbol(symbol)
            const docs: Record<string, string> = {}
            const handles: NodeHandle[][] = []
            for (const property of await checker.getPropertiesOfType(type))
                handles.push([...property.declarations])
            for (const info of await checker.getIndexInfosOfType(type))
                if (info.declaration !== undefined)
                    handles.push([info.declaration])
            // A member is named as its declaration spells it — `[Symbol.asyncDispose]`, `[field:
            // string]` — and documented by the first of its declarations that is.
            for (const declared of handles)
                for (const handle of declared) {
                    const node = await handle.resolve()
                    const file = await project.program.getSourceFile(
                        handle.path,
                    )
                    if (node === undefined || file === undefined) continue
                    const name = memberName(node, file)
                    const doc = docOf(node)
                    if (name === undefined || doc === '') continue
                    docs[name] = doc
                    break
                }
            indexed.named[symbol.name] = docs
        }
        return indexed
    } finally {
        await api.close()
    }
}

const indexes: Record<string, Indexed> = {}
for (const source of SOURCES) indexes[source] = await index(source)
await Bun.write(MEMBER_DOCS, JSON.stringify(indexes))
