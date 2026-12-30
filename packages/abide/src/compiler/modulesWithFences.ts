// 52.132, 52.134 — WHAT EACH `markdown.fence` CALL'S `draw` TAKES, READ OFF ITS TYPE by the checker the build
// already holds, and written into the module that makes the call as the argument an author never
// writes (`FenceFacts`). A fence is a value like any other — exported or not, in a list or not — so
// the call is where its facts go: an export's stamp, as a handler's is, would miss the rest.
//
// THE MODULE'S WHOLE TEXT IS KEPT rather than an offset into it, so what is served is the text the
// facts were read off, whatever the file says since.

import type { CallExpression, Node, SourceFile } from 'typescript/ast'
import {
    isCallExpression,
    isIdentifier,
    isObjectLiteralExpression,
} from 'typescript/ast/is'
import {
    type Checker,
    SignatureKind,
    SymbolFlags,
    type Type,
    TypeFlags,
} from 'typescript/async'

import { formatAt } from '#shared/formatAt.ts'
import type { JsonValue } from '#shared/JsonValue.ts'
import type { FenceFacts } from '#shared/markdown/fence.ts'
import { SHARED_SPECIFIER } from '#shared/SPECIFIERS.ts'

import { aliasedSymbol, calleeNameOf, namesAbide } from './aliasedSymbol.ts'
import type { ModuleText } from './appLayout.ts'
import { fenceSchemaOf } from './argsSchemaOf.ts'
import { checkedShadow } from './checkedShadow.ts'
import { diagnosisAt, type Diagnostics } from './Diagnostics.ts'
import { FRAMEWORK_SOURCES } from './FRAMEWORK_SOURCES.ts'
import { projectShadow } from './projectShadow.ts'
import { optionNamed } from './reactiveOptions.ts'
import {
    callReturnOf,
    firstParameterType,
    unionMembers,
} from './reactiveTypes.ts'
import type { ReadSource } from './readSources.ts'
import type { ShadowEdit, ShadowHost } from './ShadowHost.ts'
import { CHECKED_SUFFIX, ShadowMap } from './ShadowMap.ts'

// A file naming neither is never handed to the checker.
const DECLARES_FENCE = /\.\s*fence\b/

type FenceCall = {
    call: CallExpression
    draw: Node | undefined
    /** The `.abide` `draw` names, as the checker spells its checked module, or `undefined`. */
    component: string | undefined
}

/**
 * Each of `modules` that declares a fence, by its path below the root, as the text the build serves in
 * its place.
 *
 * 52.134 — a fence drawn from a record or by a component is refused in `elsewhere`, whose files the build
 * serves as something else than their text: an rpc file, and a `.abide`.
 */
export async function modulesWithFences(
    host: ShadowHost,
    modules: readonly ModuleText[],
    elsewhere: readonly ModuleText[],
    sources: readonly ReadSource[],
    refusals: Diagnostics,
): Promise<Record<string, string>> {
    const served: Record<string, string> = {}
    const asked: {
        file: string
        path: string
        /** The author's text, and where an offset of the checker's falls in it. */
        text: string
        place: (at: number) => number
        rewritten: boolean
    }[] = []
    const onDisk: string[] = []
    const byKey = new Map<string, ReadSource>()
    for (const source of sources) {
        byKey.set(host.keyOf(host.canonical(source.path)), source)
        if (!DECLARES_FENCE.test(source.text)) continue
        const map = new ShadowMap(
            host.canonical(source.path),
            projectShadow(source.file).origins,
        )
        asked.push({
            file: source.path,
            path: map.shadowPath,
            text: source.text,
            place: (at) => map.toSource(map.shadowPath, at),
            rewritten: false,
        })
    }
    for (const list of [modules, elsewhere])
        for (const { path, relative, text } of list)
            if (DECLARES_FENCE.test(text)) {
                onDisk.push(path)
                asked.push({
                    file: relative,
                    path,
                    text,
                    place: (at) => at,
                    rewritten: list === modules,
                })
            }
    if (asked.length === 0) return served

    // THE COMPONENTS FIRST: a build checks nothing, so a component's module is typed `any` until its
    // lowering is written for the checker, as a check writes every one.
    const components = await host.ask(
        async (project) => {
            const named = new Set<string>()
            await Promise.all(
                asked.map(async ({ path }) => {
                    const file = await project.program.getSourceFile(path)
                    if (file === undefined) return
                    for (const { component } of await fenceCallsIn(
                        project.checker,
                        await markdownPathIn(project),
                        file,
                    ))
                        if (component !== undefined) named.add(component)
                }),
            )
            return named
        },
        { modules: onDisk },
    )
    const edit: ShadowEdit = { created: [], changed: [] }
    for (const path of components ?? []) {
        const source = byKey.get(host.keyOf(path))
        if (source === undefined) continue
        const map = new ShadowMap(host.canonical(source.path), [])
        host.write(
            map.checkedPath,
            checkedShadow(source.file, source.answer).text,
            edit,
        )
        host.openOutside(source.path, map.checkedPath, edit)
    }
    await host.ask(
        async (project) => {
            const checker = project.checker
            const markdownPath = await markdownPathIn(project)
            await Promise.all(
                asked.map(async ({ file, path, text, place, rewritten }) => {
                    let sourceFile: SourceFile
                    try {
                        sourceFile = await host.sourceFile(
                            project,
                            path,
                            file,
                            'the fences it declares cannot be read (RULEBOOK 52.134)',
                        )
                    } catch (thrown) {
                        refusals.at(file, thrown)
                        return
                    }
                    const refuse = (node: Node, message: string): void =>
                        refusals.adopt([
                            diagnosisAt(
                                file,
                                text,
                                place(node.getStart()),
                                'error',
                                `abide: ${message}`,
                            ),
                        ])
                    const insertions: { at: number; facts: FenceFacts }[] = []
                    for (const fence of await fenceCallsIn(
                        checker,
                        markdownPath,
                        sourceFile,
                    )) {
                        const facts = await factsOf(checker, project, fence)
                        if (typeof facts === 'string') {
                            refuse(fence.draw ?? fence.call, facts)
                            continue
                        }
                        if (!facts.component && facts.input === 'text') continue
                        if (!rewritten) {
                            refuse(
                                fence.call,
                                'a fence drawn by a component or from a record is declared in a module, whose text the build adds its fields to. Move it to a .ts file in a lib directory, and import it. RULEBOOK 52.134.',
                            )
                            continue
                        }
                        insertions.push({
                            at: (fence.call.arguments[1] as Node).end,
                            facts,
                        })
                    }
                    if (insertions.length > 0)
                        served[file] = withFacts(sourceFile.text, insertions)
                }),
            )
        },
        { edit, modules: onDisk },
    )
    return served
}

type Project = Parameters<Parameters<ShadowHost['ask']>[0]>[0]

async function markdownPathIn(project: Project): Promise<string | undefined> {
    return (await project.program.getSourceFile(FRAMEWORK_SOURCES.markdown))
        ?.path
}

/** Every call of abide's `markdown.fence` in `file`, in the order written. */
async function fenceCallsIn(
    checker: Checker,
    markdownPath: string | undefined,
    file: SourceFile,
): Promise<FenceCall[]> {
    const calls: CallExpression[] = []
    const visit = (node: Node): void => {
        if (isCallExpression(node) && node.arguments.length === 2)
            calls.push(node)
        node.forEachChild(visit)
    }
    visit(file)
    const found: FenceCall[] = []
    for (const call of calls) {
        const callee = calleeNameOf(call)
        if (!isIdentifier(callee) || callee.text !== 'fence') continue
        if (!(await namesAbide(checker, callee, 'fence', markdownPath)))
            continue
        const options = call.arguments[1] as Node
        const draw = isObjectLiteralExpression(options)
            ? optionNamed(options, 'draw')
            : undefined
        found.push({ call, draw, component: await componentAt(checker, draw) })
    }
    return found
}

/** The path of the `.abide` whose component `node` names, through any import of it. */
async function componentAt(
    checker: Checker,
    node: Node | undefined,
): Promise<string | undefined> {
    if (node === undefined || !isIdentifier(node)) return undefined
    const symbol = await checker.getSymbolAtLocation(node)
    if (symbol === undefined) return undefined
    const path = (await aliasedSymbol(checker, symbol)).valueDeclaration?.path
    return path?.endsWith(`.abide${CHECKED_SUFFIX}`)
        ? path.slice(0, -CHECKED_SUFFIX.length)
        : undefined
}

/** The facts of one call, or what is refused of it. */
async function factsOf(
    checker: Checker,
    project: Project,
    { call, component }: FenceCall,
): Promise<FenceFacts | string> {
    let draw: Type | undefined
    if (component === undefined) {
        const options = await checker.getTypeAtLocation(
            call.arguments[1] as Node,
        )
        const property =
            options && (await checker.getPropertyOfType(options, 'draw'))
        draw = property && (await checker.getTypeOfSymbol(property))
        const answered = draw && (await callReturnOf(checker, draw))
        if (answered !== undefined && !(await isMarkup(project, answered)))
            return '`draw` answers neither text nor what `raw` does. Name a component itself, as `draw: Chart`, rather than call it, and answer text or `raw` without a promise. RULEBOOK 52.130.'
    } else {
        // The component's own type, whose props are the values a fence holds, rather than the one a
        // `.ts` calls, each of whose props may be a `Reactive` too (38.202).
        const checked = await project.program.getSourceFile(
            `${component}${CHECKED_SUFFIX}`,
        )
        const module = checked && (await checker.getSymbolAtLocation(checked))
        for (const exported of module === undefined
            ? []
            : await checker.getExportsOfModule(module))
            if (exported.name === 'default')
                draw = await checker.getTypeOfSymbol(
                    await aliasedSymbol(checker, exported),
                )
    }
    if (draw === undefined) return UNREADABLE
    const [signature] = await checker.getSignaturesOfType(
        draw,
        SignatureKind.Call,
    )
    if (signature === undefined) return UNREADABLE
    const text: FenceFacts = {
        component: component !== undefined,
        input: component === undefined ? 'text' : 'source',
    }
    const given = await firstParameterType(checker, draw)
    if (given === undefined || signature.parameters.length === 0) return text
    // Asked of the type as written: `unknown` made non-null is a record of nothing.
    if (given.flags & (TypeFlags.Any | TypeFlags.Unknown)) return UNREADABLE
    const input = (await checker.getNonNullableType(given)) ?? given
    const schema = await fenceSchemaOf(checker, input)
    if (schema.type === 'string' && schema.format === undefined) return text
    const properties = schema.properties as
        Record<string, JsonValue> | undefined
    if (properties !== undefined)
        for (const member of await checker.getPropertiesOfType(input)) {
            const type = await checker.getTypeOfSymbol(member)
            if (type === undefined || !(await isCallable(checker, type)))
                continue
            if ((member.flags & SymbolFlags.Optional) === 0)
                return `\`draw\` takes a function as \`${member.name}\`, which a fence's JSON cannot hold. Make it optional, or draw the fence with a component that needs none. RULEBOOK 52.132.`
            // 52.132 — left out of what a fence may hold, so it is never handed over.
            delete properties[member.name]
        }
    for (const format of ['date-time', 'binary']) {
        const at = formatAt(schema, format)
        if (at !== undefined)
            return `\`draw\` takes a \`${format === 'binary' ? 'Blob' : 'Date'}\`${at === '' ? '' : ` at \`${at}\``}, which a fence's JSON cannot hold. Take a string and make one of it. RULEBOOK 52.132.`
    }
    if (schema.type === 'object' && properties !== undefined) {
        const names = Object.keys(properties)
        const source = properties.source as
            { type?: JsonValue | undefined } | undefined
        if (
            names.length === 0 ||
            (names.length === 1 && source?.type === 'string')
        )
            return { component: component !== undefined, input: 'source' }
    }
    if (Object.keys(schema).length === 0) return UNREADABLE
    return {
        component: component !== undefined,
        input: 'json',
        schema: openedOf(schema),
    }
}

const UNREADABLE =
    'what `draw` takes says nothing of what the fence holds. Annotate its parameter: `string` for the text of the fence, or a record for its JSON. RULEBOOK 52.132.'

/** Whether every value `type` may be is text, or what `raw` answers. */
async function isMarkup(project: Project, type: Type): Promise<boolean> {
    const raw = (await project.program.getSourceFile(FRAMEWORK_SOURCES.raw))
        ?.path
    for (const member of await unionMembers(type)) {
        if (member.flags & (TypeFlags.StringLike | TypeFlags.Any)) continue
        const symbol = await member.getSymbol()
        if (symbol?.name !== 'Raw' || symbol.valueDeclaration?.path !== raw)
            return false
    }
    return true
}

async function isCallable(checker: Checker, type: Type): Promise<boolean> {
    for (const member of await unionMembers(type))
        if (
            (await checker.getSignaturesOfType(member, SignatureKind.Call))
                .length > 0
        )
            return true
    return false
}

/** 52.132 — `schema` with a member it does not declare let through: an agent's fence says more than it need. */
function openedOf(schema: JsonValue): JsonValue {
    if (Array.isArray(schema)) return schema.map(openedOf)
    if (schema === null || typeof schema !== 'object') return schema
    const opened: Record<string, JsonValue> = {}
    for (const [keyword, held] of Object.entries(schema))
        if (keyword !== 'additionalProperties' || held !== false)
            opened[keyword] = openedOf(held as JsonValue)
    return opened
}

// The import is written after the module's last line, so every line of it stays where it was.
function withFacts(
    text: string,
    insertions: readonly { at: number; facts: FenceFacts }[],
): string {
    let out = ''
    let from = 0
    let checks = false
    for (const { at, facts } of [...insertions].sort((a, b) => a.at - b.at)) {
        let written = JSON.stringify(facts)
        if (facts.input === 'json') {
            checks = true
            written = `{ ...${written}, validate: __validateJson }`
        }
        out += `${text.slice(from, at)}, ${written}`
        from = at
    }
    out += text.slice(from)
    return checks
        ? `${out}\nimport { validateJson as __validateJson } from '${SHARED_SPECIFIER}'\n`
        : out
}
