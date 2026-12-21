import {
    type Declaration,
    getCombinedModifierFlags,
    ModifierFlags,
    type Node,
    type SourceFile,
    SyntaxKind,
} from 'typescript/ast'
import {
    isArrayLiteralExpression,
    isArrowFunction,
    isAsExpression,
    isAwaitExpression,
    isBinaryExpression,
    isBlock,
    isCallExpression,
    isCaseClause,
    isCatchClause,
    isClassDeclaration,
    isConditionalExpression,
    isDefaultClause,
    isForInStatement,
    isForOfStatement,
    isForStatement,
    isFunctionDeclaration,
    isFunctionExpression,
    isIdentifier,
    isImportDeclaration,
    isNamedImports,
    isNamespaceImport,
    isNewExpression,
    isNonNullExpression,
    isObjectLiteralExpression,
    isParenthesizedExpression,
    isPropertyAccessExpression,
    isPropertyAssignment,
    isReturnStatement,
    isSatisfiesExpression,
    isShorthandPropertyAssignment,
    isStringLiteral,
    isTypeNode,
    isVariableDeclaration,
    isVariableDeclarationList,
    isVariableStatement,
} from 'typescript/ast/is'

import { SERVER_SPECIFIER, SHARED_SPECIFIER } from '#shared/SPECIFIERS.ts'

import { FRAMEWORK_SOURCES } from './FRAMEWORK_SOURCES.ts'
import type { Routed } from './Lowering.ts'
import { patternNames } from './patternNames.ts'
import { NO_PROPS, type Projection } from './projectShadow.ts'
import { REACTIVE_MEMBERS } from './REACTIVE_MEMBERS.ts'
import { SCAFFOLDING_PREFIX } from './SCAFFOLDING_PREFIX.ts'
import { SOURCE_SUFFIX } from './splitImports.ts'

/**
 * One span of the virtual text and the span of the `.abide` it came from, as a content mapper
 * reports it: `[virtualStart, virtualLength, sourceStart, sourceLength, kind]`, where kind 0 is a
 * copy of the source byte for byte and kind 1 a span placed as a whole.
 */
export type Mapping = [number, number, number, number, 0 | 1]

/**
 * 38.346 — a projection as stock TypeScript types it: from the file's own text alone, with no checker
 * asked first, so a file is never stale beside an edit to another.
 *
 * EVERY READ AND WRITE OF A NAME THE FILE BINDS AT ITS TOP is rewritten to go through a declared
 * accessor whose TYPE does what abide's lowering decides by asking: `__value.count` reads the value
 * a `Reactive` holds and the name's own type otherwise (31.1), and writes what its `set` takes
 * (31.4). Being a property access, a narrowing written on it carries to the next. Where the position
 * may want the `Reactive` itself (31.3) — an argument, an `await` operand, an annotated initializer or
 * return — `__hold` hands both, and where a member the `Reactive` declares is reached, `__member`
 * reaches it on the `Reactive` (31.5). A member chain is walked as one, so a member typed a
 * `Reactive` is read as a name is (31.15).
 *
 * WHAT NO TYPE CAN DECIDE: a held `Reactive` whose value may be `undefined` is both the `Reactive`
 * and its value with the `undefined` dropped, since a parameter taking either is told apart only by
 * the lowering `abide check` runs. A read narrowed first is exact.
 */
export function lowerForTypeScript(
    projection: Pick<Projection, 'text' | 'origins'>,
    parsed: SourceFile,
    source: string,
    routed: Routed | undefined,
): { text: string; mappings: Mapping[] } {
    const text = projection.text
    const top = topLevelNames(parsed)
    const insertions: { at: number; text: string }[] = []
    let propsCall: { from: number; to: number } | undefined
    const scopes: Set<string>[] = []
    const shadowed = (name: string): boolean => {
        for (const scope of scopes) if (scope.has(name)) return true
        return false
    }
    const visit = (node: Node): void => {
        if (isSkipped(node)) return
        if (
            propsCall === undefined &&
            isCallExpression(node) &&
            isIdentifier(node.expression) &&
            node.expression.text === 'props' &&
            !shadowed('props')
        )
            propsCall = {
                from: node.expression.getStart(),
                to: node.arguments.pos - 1,
            }
        const scope = scopeOf(node)
        if (scope !== undefined) scopes.push(scope)
        if (
            isIdentifier(node) &&
            top.names.has(node.text) &&
            !shadowed(node.text) &&
            isReference(node)
        )
            rewrite(node, top.props.has(node.text), insertions)
        node.forEachChild(visit)
        if (scope !== undefined) scopes.pop()
    }
    parsed.forEachChild(visit)
    for (const replaced of textImports(parsed)) insertions.push(...replaced)
    insertions.sort((one, other) => one.at - other.at)

    let lowered = ''
    let at = 0
    for (const insertion of insertions) {
        lowered += text.slice(at, insertion.at) + insertion.text
        at = insertion.at
    }
    lowered += text.slice(at)
    const mappings = mappingsOf(projection.origins, insertions)
    // a span the projection rewrote is no copy of the source, and is placed as a whole
    for (const mapping of mappings)
        if (
            lowered.slice(mapping[0], mapping[0] + mapping[1]) !==
            source.slice(mapping[2], mapping[2] + mapping[3])
        )
            mapping[4] = 1
    const props =
        propsCall === undefined
            ? NO_PROPS
            : `ReturnType<typeof ${text.slice(propsCall.from, propsCall.to)}>`
    return {
        text: `${lowered.replace(TRAILING_EXPORT, '')}${declarationsFor(top, routed, props, componentName(parsed.fileName, top.names))}`,
        mappings,
    }
}

/** `export {}` closing the projection, which the declarations after it make a module anyway. */
const TRAILING_EXPORT = /export \{\}\s*$/

/** The names the file binds at its top, and which of them a `props()` call destructures. */
function topLevelNames(parsed: SourceFile): {
    names: Set<string>
    props: Set<string>
    route: string | undefined
} {
    const names = new Set<string>()
    const props = new Set<string>()
    let route: string | undefined
    const add = (name: string): void => {
        if (!name.startsWith(SCAFFOLDING_PREFIX)) names.add(name)
    }
    for (const statement of parsed.statements) {
        if (isVariableStatement(statement)) {
            for (const declaration of statement.declarationList.declarations) {
                if (isAmbient(declaration)) continue
                const fromProps =
                    declaration.initializer !== undefined &&
                    isCallExpression(declaration.initializer) &&
                    isIdentifier(declaration.initializer.expression) &&
                    declaration.initializer.expression.text === 'props'
                patternNames(declaration.name, (identifier) => {
                    add(identifier.text)
                    if (fromProps) props.add(identifier.text)
                })
            }
        } else if (
            isImportDeclaration(statement) &&
            statement.importClause !== undefined &&
            statement.importClause.phaseModifier !== SyntaxKind.TypeKeyword
        ) {
            const clause = statement.importClause
            if (clause.name !== undefined) add(clause.name.text)
            const bindings = clause.namedBindings
            if (bindings !== undefined && isNamespaceImport(bindings))
                add(bindings.name.text)
            else if (bindings !== undefined && isNamedImports(bindings))
                for (const element of bindings.elements) {
                    if (element.isTypeOnly) continue
                    add(element.name.text)
                    if (
                        isStringLiteral(statement.moduleSpecifier) &&
                        statement.moduleSpecifier.text === SHARED_SPECIFIER &&
                        (element.propertyName ?? element.name).text === 'route'
                    )
                        route = element.name.text
                }
        }
    }
    return { names, props, route }
}

/** What declares no runtime binding to read, and what is no expression at all. */
function isSkipped(node: Node): boolean {
    if (isTypeNode(node)) return true
    switch (node.kind) {
        case SyntaxKind.ImportDeclaration:
        case SyntaxKind.ExportDeclaration:
        case SyntaxKind.TypeAliasDeclaration:
        case SyntaxKind.InterfaceDeclaration:
            return true
        case SyntaxKind.FunctionDeclaration:
        case SyntaxKind.ClassDeclaration:
        case SyntaxKind.ModuleDeclaration:
        case SyntaxKind.EnumDeclaration:
            return isAmbient(node as Declaration)
        default:
            // a statement is no declaration: its first declaration carries what it declares as
            return (
                isVariableStatement(node) &&
                node.declarationList.declarations.length > 0 &&
                isAmbient(node.declarationList.declarations[0] as Declaration)
            )
    }
}

function isAmbient(declaration: Declaration): boolean {
    return (getCombinedModifierFlags(declaration) & ModifierFlags.Ambient) !== 0
}

/** The names `node` binds for what it encloses, where it opens a scope. */
function scopeOf(node: Node): Set<string> | undefined {
    const bound = new Set<string>()
    const add = (identifier: { text: string }): void => {
        bound.add(identifier.text)
    }
    if (
        isFunctionDeclaration(node) ||
        isFunctionExpression(node) ||
        isArrowFunction(node) ||
        node.kind === SyntaxKind.MethodDeclaration ||
        node.kind === SyntaxKind.Constructor ||
        node.kind === SyntaxKind.GetAccessor ||
        node.kind === SyntaxKind.SetAccessor
    ) {
        const declared = node as Node & {
            parameters: readonly { name: Node }[]
            name?: Node | undefined
            body?: Node | undefined
        }
        for (const parameter of declared.parameters)
            patternNames(parameter.name, add)
        if (isFunctionExpression(node) && node.name !== undefined)
            add(node.name)
        if (declared.body !== undefined && isBlock(declared.body))
            declaredIn(declared.body.statements, add)
        return bound
    }
    if (isBlock(node) || isCaseClause(node) || isDefaultClause(node)) {
        declaredIn(node.statements, add)
        return bound
    }
    if (
        (isForStatement(node) ||
            isForOfStatement(node) ||
            isForInStatement(node)) &&
        node.initializer !== undefined &&
        isVariableDeclarationList(node.initializer)
    ) {
        for (const declaration of node.initializer.declarations)
            patternNames(declaration.name, add)
        return bound
    }
    if (isCatchClause(node) && node.variableDeclaration !== undefined) {
        patternNames(node.variableDeclaration.name, add)
        return bound
    }
    return undefined
}

function declaredIn(
    statements: readonly Node[],
    add: (identifier: { text: string }) => void,
): void {
    for (const statement of statements)
        if (isVariableStatement(statement))
            for (const declaration of statement.declarationList.declarations)
                patternNames(declaration.name, add)
        else if (
            (isFunctionDeclaration(statement) ||
                isClassDeclaration(statement)) &&
            statement.name !== undefined
        )
            add(statement.name)
}

/** Whether `identifier` reads or writes a binding, rather than naming a member or a declaration. */
function isReference(identifier: Node): boolean {
    const parent = identifier.parent
    if (isPropertyAccessExpression(parent))
        return parent.expression === identifier
    if (isPropertyAssignment(parent)) return parent.initializer === identifier
    if (isVariableDeclaration(parent)) return parent.initializer === identifier
    switch (parent.kind) {
        case SyntaxKind.BindingElement:
        case SyntaxKind.Parameter:
        case SyntaxKind.PropertyDeclaration:
            return (
                (parent as Node & { initializer?: Node | undefined })
                    .initializer === identifier
            )
        case SyntaxKind.MethodDeclaration:
        case SyntaxKind.GetAccessor:
        case SyntaxKind.SetAccessor:
        case SyntaxKind.EnumMember:
        case SyntaxKind.PropertySignature:
        case SyntaxKind.FunctionDeclaration:
        case SyntaxKind.FunctionExpression:
        case SyntaxKind.ClassDeclaration:
        case SyntaxKind.ClassExpression:
        case SyntaxKind.ImportSpecifier:
        case SyntaxKind.ExportSpecifier:
        case SyntaxKind.ImportClause:
        case SyntaxKind.NamespaceImport:
        case SyntaxKind.LabeledStatement:
        case SyntaxKind.BreakStatement:
        case SyntaxKind.ContinueStatement:
        case SyntaxKind.TypeParameter:
        case SyntaxKind.QualifiedName:
            return false
        default:
            return true
    }
}

/**
 * Rewrites one reference to `name`: through `__value`, or — where a member the `Reactive` declares
 * is reached on it or the position may hold the `Reactive` — through a helper handed the name's
 * declared type beside the value read where the reference stands, narrowed as it is there.
 */
function rewrite(
    name: Node & { text: string },
    isProp: boolean,
    insertions: { at: number; text: string }[],
): void {
    // the member chain the name heads, up to a member the `Reactive` declares
    let chain: Node = name
    const path: string[] = []
    for (;;) {
        const parent = chain.parent
        if (
            !isPropertyAccessExpression(parent) ||
            parent.expression !== chain ||
            REACTIVE_MEMBERS.has(parent.name.text)
        )
            break
        path.push(JSON.stringify(parent.name.text))
        chain = parent
    }
    const declared =
        path.length > 0
            ? `__path(${name.text}, ${path.join(', ')})`
            : isProp
              ? `__cell(${name.text})`
              : name.text
    const outer = chain.parent
    const helper =
        isPropertyAccessExpression(outer) && outer.expression === chain
            ? '__member'
            : holdsAt(chain)
              ? '__hold'
              : undefined
    if (isShorthandPropertyAssignment(name.parent))
        insertions.push({
            at: name.end,
            text:
                helper === undefined
                    ? `: __value.${name.text}`
                    : `: ${helper}(${declared}, __value.${name.text})`,
        })
    else if (helper === undefined)
        // A WRITE NARROWS WHAT IS READ AFTER IT, as an assignment does: `cache ??= load()` reads
        // the value loaded. A promise written to a `Reactive` narrows its reads after it in the same
        // flow to that promise, where abide's lowering reads the value it settles to.
        insertions.push({ at: name.getStart(), text: '__value.' })
    else
        insertions.push(
            { at: name.getStart(), text: `${helper}(${declared}, __value.` },
            { at: chain.end, text: ')' },
        )
}

/**
 * 31.3 — whether the declared type of `expression`'s position may be a `Reactive`: an argument, a
 * member of an object literal handed on, an `await` operand, an annotated initializer, a returned
 * value — through parentheses, a cast and either arm a conditional or a fallback picks.
 */
function holdsAt(expression: Node): boolean {
    let at = expression
    for (;;) {
        const parent = at.parent
        if (
            isParenthesizedExpression(parent) ||
            isAsExpression(parent) ||
            isSatisfiesExpression(parent) ||
            isNonNullExpression(parent) ||
            (isConditionalExpression(parent) && parent.condition !== at) ||
            (isBinaryExpression(parent) &&
                parent.right === at &&
                HANDS_ON.has(parent.operatorToken.kind)) ||
            isArrayLiteralExpression(parent) ||
            isObjectLiteralExpression(parent) ||
            (isPropertyAssignment(parent) && parent.initializer === at) ||
            isShorthandPropertyAssignment(parent)
        ) {
            at = parent
            continue
        }
        if (
            (isCallExpression(parent) || isNewExpression(parent)) &&
            parent.expression !== at
        )
            return true
        if (isAwaitExpression(parent) || isReturnStatement(parent)) return true
        if (isVariableDeclaration(parent))
            return parent.type !== undefined && parent.initializer === at
        if (isArrowFunction(parent))
            return parent.body === at && parent.type !== undefined
        return false
    }
}

/** The operators whose right operand is what the whole expression may be. */
const HANDS_ON: ReadonlySet<SyntaxKind> = new Set([
    SyntaxKind.QuestionQuestionToken,
    SyntaxKind.BarBarToken,
    SyntaxKind.AmpersandAmpersandToken,
    SyntaxKind.CommaToken,
])

/**
 * An import TypeScript cannot resolve as abide's own checker does, written as what it is, the import
 * commented out: 34.21's text import, which the projection names apart, and a `.md` imported whole,
 * as the string each is — and a stylesheet imported for its effect, as nothing (`AMBIENT_DECLARATIONS`).
 */
function textImports(parsed: SourceFile): { at: number; text: string }[][] {
    const replaced: { at: number; text: string }[][] = []
    for (const statement of parsed.statements) {
        if (
            !isImportDeclaration(statement) ||
            !isStringLiteral(statement.moduleSpecifier)
        )
            continue
        const specifier = statement.moduleSpecifier.text
        const name = statement.importClause?.name
        let declared: string
        if (
            name !== undefined &&
            (specifier.endsWith(SOURCE_SUFFIX) || specifier.endsWith('.md'))
        )
            declared = `declare const ${name.text}: string;`
        else if (
            statement.importClause === undefined &&
            specifier.endsWith('.css')
        )
            declared = ''
        else continue
        replaced.push([
            { at: statement.getStart(), text: `${declared}/*` },
            { at: statement.end, text: '*/' },
        ])
    }
    return replaced
}

/** The projection's origins carried through `insertions`, each split where one lands inside it. */
function mappingsOf(
    origins: Projection['origins'],
    insertions: readonly { at: number; text: string }[],
): Mapping[] {
    const shiftAt = (position: number): number => {
        let shift = 0
        for (const insertion of insertions) {
            if (insertion.at > position) break
            shift += insertion.text.length
        }
        return shift
    }
    const mappings: Mapping[] = []
    for (const origin of origins) {
        let start = origin.at
        const end = origin.at + origin.length
        for (const insertion of insertions) {
            if (insertion.at <= start || insertion.at >= end) continue
            mappings.push([
                start + shiftAt(start),
                insertion.at - start,
                origin.source + start - origin.at,
                insertion.at - start,
                0,
            ])
            start = insertion.at
        }
        if (end > start)
            mappings.push([
                start + shiftAt(start),
                end - start,
                origin.source + start - origin.at,
                end - start,
                0,
            ])
    }
    return mappings
}

/** The accessors and helpers the rewritten references go through, and the component exported. */
function declarationsFor(
    top: { names: ReadonlySet<string>; route: string | undefined },
    routed: Routed | undefined,
    props: string,
    component: string,
): string {
    let declared = `
${HELPERS}declare const __value: {
`
    for (const name of top.names) {
        const read =
            name === top.route && routed !== undefined
                ? `Omit<__Read<typeof ${name}>, 'params'> & { readonly params: __RouteParams<${JSON.stringify(routed.route)}, ${JSON.stringify(routed.kind)}> }`
                : `__Read<typeof ${name}>`
        declared += `    get ${name}(): ${read}
    set ${name}(__next: __Write<typeof ${name}>)
`
    }
    declared += '}\n'
    // 32.25 — a template's bare `raw(…)` is the framework's
    if (!top.names.has('raw'))
        declared += `declare const raw: typeof import('${SHARED_SPECIFIER}').raw\n`
    return `${declared}declare const ${component}: (...record: {} extends ${props} ? [record?: __bindable<${props}>] : [record: __bindable<${props}>]) => import('${SERVER_SPECIFIER}').Component
export default ${component}
`
}

/**
 * What the exported component is called, which is what an editor shows on the name that imports
 * it: the file's own `TitleCase` name, or `__component` for a page, a layout, or a file whose name
 * a binding of its own already takes.
 */
function componentName(fileName: string, names: ReadonlySet<string>): string {
    const base = fileName
        .slice(fileName.lastIndexOf('/') + 1)
        .replace(/\.abide\.ts$/, '')
    return /^[A-Z][\w$]*$/.test(base) && !names.has(base) ? base : '__component'
}

const HELPERS = `type __Reactive<Value> = import(${JSON.stringify(FRAMEWORK_SOURCES.reactive)}).Reactive<Value, any, any, any>
type __Members<Type> = { -readonly [Key in keyof Type]: Type[Key] extends __Reactive<infer Value> ? Value : Type[Key] }
type __Read<Type> = Type extends __Reactive<infer Value> ? Value : Type extends (...args: any) => any ? Type : Type extends readonly unknown[] ? Type : Type extends object ? __Members<Type> : Type
type __Write<Type> = Type extends { set(value: infer Accepted): any; set(value: infer _): any } ? Accepted : __Read<Type>
type __Path<Type, Path extends readonly string[]> = Path extends readonly [infer Key extends string, ...infer Rest extends string[]] ? __Path<Type extends __Reactive<infer Value> ? (Key extends keyof NonNullable<Value> ? NonNullable<Value>[Key] : never) : Key extends keyof NonNullable<Type> ? NonNullable<Type>[Key] : never, Rest> : Type
type __bindable<Props> = { [Key in keyof Props]: [Props[Key]] extends [never] ? never : Props[Key] | __Reactive<Props[Key]> }
declare function __path<Type, const Path extends readonly string[]>(declared: Type, ...path: Path): __Path<Type, Path>
declare function __cell<Value>(value: Value): __Reactive<Value>
declare function __member<Type, Value>(declared: Type, value: Value): Type extends __Reactive<any> ? [NonNullable<Value>] extends [never] ? Type : Omit<Type, keyof NonNullable<Value>> & NonNullable<Value> : Value
declare function __hold<Type, Value>(declared: Type, value: Value): [__Read<Type>] extends [Type] ? Value : Type & Value
`
