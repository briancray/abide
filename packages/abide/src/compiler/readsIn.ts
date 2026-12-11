import type { Node, SourceFile, TypeNode } from 'typescript/unstable/ast'
import { SyntaxKind } from 'typescript/unstable/ast'
import {
    isArrayBindingPattern,
    isArrayLiteralExpression,
    isArrowFunction,
    isBinaryExpression,
    isBindingElement,
    isCallExpression,
    isClassDeclaration,
    isConditionalExpression,
    isElementAccessExpression,
    isEnumDeclaration,
    isExpressionStatement,
    isForInStatement,
    isForOfStatement,
    isFunctionDeclaration,
    isIdentifier,
    isImportDeclaration,
    isInterfaceDeclaration,
    isNamedImports,
    isNewExpression,
    isObjectBindingPattern,
    isObjectLiteralExpression,
    isParenthesizedExpression,
    isPropertyAccessExpression,
    isPropertyAssignment,
    isReturnStatement,
    isShorthandPropertyAssignment,
    isTypeAliasDeclaration,
    isVariableDeclaration,
    isVariableDeclarationList,
    isVariableStatement,
} from 'typescript/unstable/ast/is'
import {
    type Checker,
    SignatureKind,
    type Symbol as CheckedSymbol,
    SymbolFlags,
    type Type,
    TypeFlags,
    type TypeReference,
} from 'typescript/unstable/async'

import { RESHAPING } from '#shared/reactive/RESHAPING.ts'

import { aliasedSymbol, calleeNameOf, namesAbide } from './aliasedSymbol.ts'
import { CheckerAnswer } from './CheckerAnswer.ts'
import {
    classifyPropRead,
    classifyRead,
    enclosingFunction,
    expressionFacts,
    isAssigned,
    isIncrement,
    LOGICAL,
    newRead,
    provePosition,
    type Read,
    unwrapped,
} from './classifyRead.ts'
import type { Finding } from './Diagnostics.ts'
import type { AbideFile } from './parseAbide.ts'
import {
    holdsReactive,
    type Position,
    type PositionKind,
    type PositionTable,
} from './PositionTable.ts'
import { INLINE_PROPS, type Projection, type Span } from './projectShadow.ts'
import { REACTIVE_MEMBERS } from './REACTIVE_MEMBERS.ts'
import { optionNamed, reactiveOptions } from './reactiveOptions.ts'
import {
    type Abide,
    boundInitializer,
    isReactiveSymbol,
    isReactiveType,
    readReturnOf,
    unionMembers,
    valueTypeOf,
} from './reactiveTypes.ts'
import { referencesIn } from './referencesIn.ts'
import { sharedModuleWrites } from './sharedModuleWrites.ts'
import { trackingWarnings } from './trackingWarnings.ts'

const SETUP: ReadonlySet<PositionKind> = new Set(['setup'])
const HEAD: ReadonlySet<PositionKind> = new Set(['head'])
/**
 * 14.2 — the positions whose value the template converts to a string or tests, which a proof can
 * write once (`proveSlots`). A key, a prop, a tag and a listener are never asked `isLive`.
 */
const PROVABLE: ReadonlySet<PositionKind> = new Set([
    'slot',
    'attribute',
    'condition',
    'subject',
])
/**
 * 32.57 — every position a template EXPRESSION stands in, whose `await` is refused
 * (`expressionFacts`). A setup and a head are `<script>` statements, which 34.3 governs, and a tag
 * names a component rather than computing a value.
 */
const TEMPLATE_EXPRESSIONS: ReadonlySet<PositionKind> = new Set([
    ...PROVABLE,
    'key',
    'listener',
    'prop',
    'elementBind',
    'componentBind',
    'untyped',
])
/**
 * 32.25 — the positions whose value reaches markup, where a bare `raw(…)` is the framework's. In a
 * listener, a `bind:` operand or a key the value never renders, and `raw` is what the file binds.
 */
const RAW_LOWERED: ReadonlySet<PositionKind> = new Set([...PROVABLE, 'prop'])
/** Every span copied out of the template, where a function may declare a name of its own (31.1). */
const EVERY_POSITION: ReadonlySet<PositionKind> = new Set<PositionKind>([
    ...TEMPLATE_EXPRESSIONS,
    'setup',
    'head',
    'tag',
])

/**
 * The classified reactive reads in one `.abide`'s shadow, and the warnings they earn.
 *
 * 31.3 — THE CHECKER'S OWN TREE ANSWERS BOTH QUESTIONS. Which names the file binds is every
 * `const`/`let`/`var` it declares, at any depth, and its imports, and which occurrences reach one
 * is the references to that symbol. A parameter, a row's item, a key, a member, a label and a
 * class field of the same spelling are other symbols, and are absent. What each reference DOES — a read, a write, an update, a shorthand — is read off its
 * parents by `classifyRead`, so no token walk re-derives the grammar.
 *
 * Asked of one snapshot (`reactiveReads`), and every offset — a read's and a warning's — is the
 * shadow's; `reactiveReads` places them in the `.abide`. `suspects` are where each binding starts
 * whose type the projection cannot vouch for (`bindingsOfReads`), for the next round to ask.
 */
export async function readsIn(
    checker: Checker,
    abide: Abide,
    sourceFile: SourceFile,
    shadowPath: string,
    projection: Projection,
    file: AbideFile,
    /**
     * What the lowered program has answered so far: where each name it proved a `Reactive` starts,
     * and each it proved none (`bindingsOfReads`), and where each 31.15 access it proved holds none
     * ends (`membersOfReads`).
     */
    settled: {
        held: ReadonlySet<number>
        plain: ReadonlySet<number>
        released: ReadonlySet<number>
    },
): Promise<{
    answer: CheckerAnswer
    warnings: Finding[]
    suspects: Suspect[]
}> {
    const scriptsEnd = projection.scripts.end
    const positions = projection.positions
    const names: Node[] = []
    const spelled = new Set<string>()
    const bind = (name: Node): void => {
        if (!isIdentifier(name) || spelled.has(name.text)) return
        spelled.add(name.text)
        names.push(name)
    }
    for (const statement of sourceFile.statements) {
        if (statement.getStart() >= scriptsEnd) break
        if (isVariableStatement(statement)) {
            for (const declaration of statement.declarationList.declarations)
                declaredNames(declaration, bind)
            continue
        }
        // 31.1 — AN IMPORT BINDS A NAME AS A DECLARATION DOES, and the clause does not
        // tell the two apart: `onboarding` from `#shared/conversations` is read and
        // written by name like the page's own. A NAMESPACE is not one of them — the
        // name is bound to the module, and `ns.value` is a member of it.
        if (!isImportDeclaration(statement)) continue
        const clause = statement.importClause
        if (
            clause === undefined ||
            clause.phaseModifier === SyntaxKind.TypeKeyword
        )
            continue
        if (clause.name !== undefined) bind(clause.name)
        const named = clause.namedBindings
        if (named !== undefined && isNamedImports(named))
            for (const element of named.elements)
                if (!element.isTypeOnly) bind(element.name)
    }
    // 31.1 REACHES A BRANCH-LOCAL `<script>` (14.8), which stands inside the arm's braces
    // or the row's loop rather than at the top — and a name there is spelled apart from
    // the page's, since two arms may each declare their own `inner`.
    const topLevel = names.length
    // The script's own statements, as the top-level walk takes the page's: a declaration inside
    // one of its functions is not a name the body reads.
    for (const { node } of positions.nodesIn(sourceFile, SETUP))
        if (isVariableStatement(node))
            for (const declaration of node.declarationList.declarations)
                declaredNames(declaration, (name) => names.push(name))
    // 31.1 HAS NO CARVE-OUT FOR DEPTH: `const inner = reactive(2)` inside an arrow, a function, a
    // method or a block is read by name as the page's own are, a name per symbol whatever it
    // shadows. Called rather than read through a record (`Read.declaredAt` -1), since no record
    // ahead of a setup or at the module's foot has the function's scope.
    const nestedFrom = names.length
    const nested = (name: Node): number => names.push(name)
    for (const statement of sourceFile.statements) {
        if (statement.getStart() >= scriptsEnd) break
        innerDeclarations(statement, nested)
    }
    for (const { node } of positions.nodesIn(sourceFile, EVERY_POSITION))
        innerDeclarations(node, nested)
    refuseDeclared(sourceFile.statements, scriptsEnd, file)
    const members = memberAccesses(checker, abide, sourceFile)
    // 31.15 — the accesses read as a `Reactive` of their own, where a name's member path stops.
    const reactiveAccesses = members.then((accessed) => {
        const kept = new Set<Node>()
        for (const node of accessed)
            if (!settled.released.has(node.end)) kept.add(node)
        return kept
    })
    // 33's pass runs whatever 31.3's found: a `props` pattern binds no name the walk
    // above collects — `const { amount } = props()` declares a PATTERN — so a file
    // whose only declaration is one would have returned with its props unread.
    const props = propsReads(
        checker,
        abide,
        sourceFile,
        shadowPath,
        scriptsEnd,
        positions,
        reactiveAccesses,
    )
    // Awaited after the round trips below, so a 33.14 refusal would reject with nothing
    // listening and be reported unhandled; `await props` still throws it.
    props.catch(() => {})
    const rows = rowReads(
        checker,
        sourceFile,
        shadowPath,
        positions,
        new Set(projection.items.values()),
        projection.indexes,
    )
    const configs = configReads(checker, abide, sourceFile, projection.servers)
    // No name is no round trip to ask about none.
    const symbols =
        names.length === 0 ? [] : await checker.getSymbolAtLocation(names)
    const reactive = await Promise.all(
        symbols.map(async (symbol) =>
            symbol !== undefined &&
            (await isReactiveSymbol(checker, abide, symbol))
                ? symbol
                : undefined,
        ),
    )
    const accessed = await members
    // A member the lowered program RELEASED still hands its value on to a binding of it, as a
    // 31.15 read does — it is the value there (`dropValueHolders`).
    const memberSpans = new Set<string>()
    for (const node of accessed) memberSpans.add(spanKey(node))
    const stops = await reactiveAccesses
    const memberNodes = [...stops]
    await dropValueHolders(checker, names, reactive, memberSpans)
    for (let at = 0; at < names.length; at += 1)
        if (
            reactive[at] === undefined &&
            settled.held.has((names[at] as Node).getStart())
        )
            reactive[at] = symbols[at]
        else if (settled.plain.has((names[at] as Node).getStart()))
            reactive[at] = undefined
    // 32.32 — A VALUE WHOSE `reactive(…)` DECLARES `key` keys a `{#for}` over it,
    // wherever the value is declared.
    const byValue = await Promise.all(
        reactive.map(async (symbol) => {
            if (symbol === undefined) return false
            const options = reactiveOptions(
                await boundInitializer(checker, symbol),
            )
            return (
                options !== undefined &&
                optionNamed(options, 'key') !== undefined
            )
        }),
    )
    const nodes = await Promise.all(
        reactive.map((symbol) => referencesIn(checker, shadowPath, symbol)),
    )
    const occurrences = [...nodes.flat(), ...memberNodes]
    const reaching = await reactiveMembers(checker, occurrences, (node) =>
        valueTypeOf(checker, node),
    )
    const lifted = await liftedMutators(checker, occurrences, (node) =>
        valueTypeOf(checker, node),
    )
    const holding: Promise<void>[] = []
    const located: { node: Node; read: Read }[] = []
    const named: Read[] = []
    for (let index = 0; index < nodes.length; index += 1)
        for (const node of nodes[index] as (Node | undefined)[]) {
            if (node === undefined) continue
            const read = classifyRead(
                node,
                reaching.has(node),
                lifted.has(node),
                stops,
            )
            if (read === undefined) continue
            read.byValue = byValue[index] as boolean
            read.local = index >= topLevel
            if (read.local && index < nestedFrom)
                read.declaredAt = (names[index] as Node).getStart()
            named.push(read)
            located.push({ node, read })
            if (read.shape === 'value' || read.shape === 'shorthand')
                holding.push(holdIn(checker, abide, node, read))
        }
    for (const node of memberNodes) {
        const read = classifyRead(
            node,
            reaching.has(node),
            lifted.has(node),
            stops,
        )
        if (read === undefined) continue
        read.member = true
        read.local = true
        if (read.shape === 'value' || read.shape === 'shorthand')
            holding.push(holdIn(checker, abide, node, read))
        holding.push(
            isRouteParams(checker, abide, node).then((params) => {
                read.routeParams = params
            }),
        )
        named.push(read)
        located.push({ node, read })
    }
    await Promise.all(holding)
    await Promise.all([
        fills(checker, abide, located),
        optionalReads(checker, located),
    ])
    const reads = [
        ...(await props),
        ...(await rows),
        ...(await configs),
        ...named,
    ]
    const statics = new Set<number>()
    const expressions = positions.nodesIn(sourceFile, TEMPLATE_EXPRESSIONS)
    const rawCallees: Node[] = []
    for (const { position, node } of expressions)
        expressionFacts(
            node,
            RAW_LOWERED.has(position.kind) ? rawCallees : undefined,
        )
    // A `Reactive` the page named `raw` is a read, and the read's rewrite is the answer.
    if (rawCallees.length > 0) {
        const starts = new Set<number>()
        for (const one of reads) starts.add(one.start)
        for (const callee of rawCallees)
            if (!starts.has(callee.getStart()))
                reads.push(newRead(callee.getStart(), callee.end, 'raw'))
    }
    reads.sort(byPosition)
    const reactiveNames = new Set<string>()
    for (let at = 0; at < topLevel; at += 1)
        if (reactive[at] !== undefined)
            reactiveNames.add((names[at] as Node & { text: string }).text)
    const answer = new CheckerAnswer(
        reads,
        statics,
        await sharesIn(checker, abide, sourceFile),
        moduleBindings(
            sourceFile.statements,
            projection.modules,
            reactiveNames,
        ),
    )
    await proveSlots(checker, expressions, answer, statics)
    const warnings = await warningsFor(checker, located, positions)
    // 34.18.
    for (const warning of await sharedModuleWrites(
        checker,
        shadowPath,
        names.slice(0, topLevel),
        symbols,
        reactive,
        projection.modules,
        projection.scripts,
    ))
        warnings.push(warning)
    const [bindings, accesses] = await Promise.all([
        bindingsOfReads(
            checker,
            abide,
            sourceFile,
            names,
            reactive,
            answer,
            settled,
        ),
        membersOfReads(
            checker,
            abide,
            sourceFile,
            names,
            symbols,
            memberNodes,
            answer,
        ),
    ])
    return { answer, warnings, suspects: [...bindings, ...accesses] }
}

/**
 * A position for the lowered program to answer: where a binding's name starts, asked whether it is
 * a `Reactive` there, or where a 31.15 access ends, asked whether it still is one — and whether the
 * answer so far holds a `Reactive` there, which a different answer turns.
 */
export type Suspect = { at: number; member: boolean; reactive: boolean }

/**
 * Where each binding starts whose type the projection cannot vouch for, for the lowered program to
 * answer (`reactiveReads`) — in either direction.
 *
 * 31.1 — A BINDING TYPED FROM A READ IS TYPED FROM THE `Reactive` IN THE PROJECTION, and the read is
 * of its value. `reactive(route.url.pathname)` asks a `Reactive<URL>` for a `pathname` it does not
 * declare; the argument is the error type, which `reactive`'s overloads resolve to a `Keyed`, and
 * the binding then lowered as no `Reactive` at all — `bookId = 'y'` rebinding the name and nothing
 * waking. Lowered, the argument is `route.url().pathname` and the binding a `Reactive<string>`.
 * AND THE OTHER WAY: `const [held, day] = [quest, today]` is two `Reactive`s as written and two
 * values as it runs, and asked of the projection alone each use was lowered to `held()`, a call on
 * a value. `dropValueHolders` settles a binding that IS a read without asking; any other shape —
 * a pattern, a call, a loop's item, a name inferred from one of those — is asked.
 *
 * ONLY A BINDING A READ COULD HAVE TYPED IS ASKED: an un-annotated one (an annotation is 31.3's own
 * hold), not yet answered. Toward a `Reactive`, a call holding a read to a callee one of whose
 * signatures returns one; anything else is a value however its reads are typed. Away from one, any
 * source but a call to a callee declared outside this file whose arguments read nothing — or, bound
 * whole, return a `Reactive` from every signature, as `reactive(() => count * 2)` does — since only
 * this file reads by name. Asking either way would cost every page that computes from one a second
 * snapshot.
 */
async function bindingsOfReads(
    checker: Checker,
    abide: Abide,
    sourceFile: SourceFile,
    names: readonly Node[],
    reactive: readonly (CheckedSymbol | undefined)[],
    answer: CheckerAnswer,
    settled: { held: ReadonlySet<number>; plain: ReadonlySet<number> },
): Promise<Suspect[]> {
    const suspects: Suspect[] = []
    const asked: Promise<void>[] = []
    const returnsReactive = async (
        callee: Node,
        every: boolean,
    ): Promise<boolean> => {
        const type = await checker.getTypeAtLocation(callee)
        if (type === undefined) return false
        const signatures = await checker.getSignaturesOfType(
            type,
            SignatureKind.Call,
        )
        if (signatures.length === 0) return false
        for (const signature of signatures) {
            const returned = await checker.getReturnTypeOfSignature(signature)
            const one =
                returned !== undefined &&
                (await isReactiveType(checker, abide, returned, false))
            if (one !== every) return one
        }
        return every
    }
    for (let at = 0; at < names.length; at += 1) {
        const name = names[at] as Node
        const start = name.getStart()
        if (settled.held.has(start) || settled.plain.has(start)) continue
        const declaration = bindingDeclaration(name)
        if (declaration === undefined || declaration.type !== undefined)
            continue
        const source = bindingSource(declaration)
        if (source === undefined) continue
        const held = reactive[at] !== undefined
        const ask = (): number =>
            suspects.push({ at: start, member: false, reactive: held })
        const call = unwrapped(source)
        const reads =
            isCallExpression(call) &&
            answer.holdsRead({ start: call.getStart(), end: call.end })
        if (!held) {
            if (declaration.name !== name || !reads) continue
            const callee = (call as Node & { expression: Node }).expression
            asked.push(
                (async () => {
                    if (await returnsReactive(callee, false)) ask()
                })(),
            )
            continue
        }
        if (!isCallExpression(call) && !isNewExpression(call)) {
            ask()
            continue
        }
        asked.push(
            (async () => {
                const symbol = await checker.getSymbolAtLocation(
                    calleeNameOf(call),
                )
                const declared =
                    symbol === undefined
                        ? undefined
                        : await aliasedSymbol(checker, symbol)
                const elsewhere =
                    declared !== undefined &&
                    declared.declarations.length > 0 &&
                    declared.declarations.every(
                        (one) => one.path !== sourceFile.path,
                    )
                if (
                    elsewhere &&
                    (!reads ||
                        (declaration.name === name &&
                            isCallExpression(call) &&
                            (await returnsReactive(call.expression, true))))
                )
                    return
                ask()
            })(),
        )
    }
    await Promise.all(asked)
    return suspects
}

/** The variable declaration binding `name`, through any pattern it stands in. */
function bindingDeclaration(name: Node):
    | (Node & {
          name: Node
          type?: Node | undefined
          initializer?: Node | undefined
      })
    | undefined {
    let node = name.parent
    while (
        node !== undefined &&
        (isBindingElement(node) ||
            isObjectBindingPattern(node) ||
            isArrayBindingPattern(node))
    )
        node = node.parent
    return node !== undefined && isVariableDeclaration(node) ? node : undefined
}

/** What a declaration binds from: its initializer, or the loop's operand a `for … of` binds each item of. */
function bindingSource(
    declaration: Node & { initializer?: Node | undefined },
): Node | undefined {
    if (declaration.initializer !== undefined) return declaration.initializer
    const loop = declaration.parent?.parent
    return loop !== undefined &&
        (isForOfStatement(loop) || isForInStatement(loop))
        ? loop.expression
        : undefined
}

/**
 * Which 31.15 accesses the projection may have typed from a read, for the lowered program to answer
 * (`reactiveReads`).
 *
 * 31.15 — A MEMBER INFERRED FROM A READ IS TYPED FROM THE `Reactive` IN THE PROJECTION, and the read
 * is of its value. `reactive(() => ({ view }))` is `{ view: Reactive<View> }` as written and
 * `{ view: view() }` as it runs, so `glance.view` asked of the projection alone was a `Reactive`,
 * lowered to `glance().view()`, and called a `View`.
 *
 * ONLY AN ACCESS A READ COULD HAVE TYPED IS ASKED: a property an object literal in this file
 * declares with a value that reads, and an element of a binding with no annotation whose
 * initializer reads — an element has no declaration to ask. A member a type declares is 31.3's
 * own hold: the `open` a `dialog({ … })` hands back is one however its arguments read, and asking
 * would cost every page that reads one a second snapshot.
 */
async function membersOfReads(
    checker: Checker,
    abide: Abide,
    sourceFile: SourceFile,
    names: readonly Node[],
    symbols: readonly (CheckedSymbol | undefined)[],
    members: readonly Node[],
    answer: CheckerAnswer,
): Promise<Suspect[]> {
    const suspects: Suspect[] = []
    if (members.length === 0) return suspects
    const reads = (node: Node): boolean =>
        answer.holdsRead({ start: node.getStart(), end: node.end }, (read) =>
            READING.has(read.shape),
        )
    // Per access, the node to ask: a property's name, or the name an element's receivers step
    // down from — in one round trip.
    const asked: Node[] = []
    for (const access of members) {
        if (isPropertyAccessExpression(access)) {
            asked.push(access.name)
            continue
        }
        let root = unwrapped(receiverOf(access))
        while (
            isPropertyAccessExpression(root) ||
            isElementAccessExpression(root)
        )
            root = unwrapped(receiverOf(root))
        asked.push(root)
    }
    const found = await checker.getSymbolAtLocation(asked)
    const inferred = new Set<number>()
    for (let at = 0; at < names.length; at += 1) {
        const declaration = (names[at] as Node).parent
        const symbol = symbols[at]
        if (
            symbol !== undefined &&
            isVariableDeclaration(declaration) &&
            declaration.type === undefined &&
            declaration.initializer !== undefined &&
            reads(declaration.initializer)
        )
            inferred.add(symbol.id)
    }
    await Promise.all(
        members.map(async (access, at) => {
            if (!isPropertyAccessExpression(access)) {
                if (inferred.has(found[at]?.id ?? -1))
                    suspects.push({
                        at: access.end,
                        member: true,
                        reactive: true,
                    })
                return
            }
            const member =
                found[at] ?? (await steppedMember(checker, abide, access))
            const declaration = member?.declarations.find(
                (one) =>
                    one.path === sourceFile.path &&
                    LITERAL_MEMBERS.has(one.kind),
            )
            const declared = await declaration?.resolve()
            if (declared !== undefined && reads(declared))
                suspects.push({
                    at: access.end,
                    member: true,
                    reactive: true,
                })
        }),
    )
    return suspects
}

/**
 * The member `access` names, stepped down from its receiver where the checker resolves none at the
 * access — the projection asks a `Reactive` for its value's member, which is an error there
 * (`steppedReactive`), and so is every access below one.
 */
async function steppedMember(
    checker: Checker,
    abide: Abide,
    access: Node & { name: Node & { text: string } },
): Promise<CheckedSymbol | undefined> {
    const receiver = unwrapped(receiverOf(access))
    let type = await checker.getTypeAtLocation(receiver)
    if (
        type !== undefined &&
        (type.flags & TypeFlags.Any) !== 0 &&
        isPropertyAccessExpression(receiver)
    ) {
        const stepped = await steppedMember(checker, abide, receiver)
        type =
            stepped === undefined
                ? undefined
                : await checker.getTypeOfSymbol(stepped)
    }
    if (type === undefined) return undefined
    if (await isReactiveType(checker, abide, type, false))
        type = await readReturnOf(checker, type)
    return type === undefined
        ? undefined
        : checker.getPropertyOfType(type, access.name.text)
}

/** A member an object literal declares, whose type is inferred from its value. */
const LITERAL_MEMBERS: ReadonlySet<SyntaxKind> = new Set([
    SyntaxKind.PropertyAssignment,
    SyntaxKind.ShorthandPropertyAssignment,
])

/**
 * The tracking and type warnings a file's reactive reads earn.
 *
 * The syntax alone decides 14.14 to 14.16 (`trackingWarnings`);
 * 14.17 asks what a read hands back, which is the return of the `Reactive`'s call.
 */
async function warningsFor(
    checker: Checker,
    located: { node: Node; read: Read }[],
    positions: PositionTable,
): Promise<Finding[]> {
    const starts: { start: number; name: string }[] = []
    for (const { node, read } of located)
        if (READING.has(read.shape))
            starts.push({
                start: read.start,
                name: (node as { text?: string | undefined }).text ?? '',
            })
    const warnings: Finding[] = []
    const typed: Promise<void>[] = []
    for (const { node, read } of located) {
        const name = (node as { text?: string | undefined }).text ?? ''
        if (READING.has(read.shape))
            for (const warning of trackingWarnings(
                node,
                name,
                positions,
                starts,
            ))
                warnings.push(warning)
        const parent = node.parent
        const nullish =
            read.shape === 'value' &&
            isBinaryExpression(parent) &&
            parent.left === node &&
            parent.operatorToken.kind === SyntaxKind.QuestionQuestionToken
        if (!nullish) continue
        typed.push(
            valueTypeOf(checker, node).then(async (value) => {
                // 14.17 — the fallback of a read that is never nullish is never taken: an unlanded
                // read is a hole the position fills, not an `undefined` (2.2).
                if (value !== undefined && !(await admitsNullish(value)))
                    warnings.push({
                        at: read.start,
                        message: `abide: \`${name} ?? …\` never takes its fallback — a read of \`${name}\` is not undefined while it loads, and its type says it is not undefined after. Ask \`${name}.ready()\` to tell the two apart. RULEBOOK 14.17.`,
                    })
            }),
        )
    }
    await Promise.all(typed)
    warnings.sort((one, two) => one.at - two.at)
    return warnings
}

/** The shapes that are a read of the value, which is what tracking is about. */
const READING: ReadonlySet<Read['shape']> = new Set(['value', 'shorthand'])

const NULLISH =
    TypeFlags.Null |
    TypeFlags.Undefined |
    TypeFlags.Void |
    TypeFlags.Any |
    TypeFlags.Unknown

/** A union's members, or the type alone, with every `NULLISH` one aside. */
async function presentMembers(type: Type): Promise<Type[]> {
    const present: Type[] = []
    for (const held of await unionMembers(type))
        if ((held.flags & NULLISH) === 0) present.push(held)
    return present
}

async function admitsNullish(type: Type): Promise<boolean> {
    for (const member of await unionMembers(type))
        if ((member.flags & NULLISH) !== 0) return true
    return false
}

/**
 * The declared type of the position a read stands in: a parameter, an annotated binding or return.
 *
 * 31.3 — the three the clause names: a call's parameter, an annotated binding, an annotated
 * return. An array literal
 * passes its position through, because `watch([a, b], …)` is the parameter's own shape, and an
 * object literal's member is the member of the type the literal's own position declares —
 * `elementSize(box, { box: shape })`'s option. Anything else is `undefined` and stays a read.
 *
 * THE PARAMETER IS ASKED OF THE SIGNATURE'S TARGET, the generic declaration, and never of the
 * instantiated one: `structuredClone<T>(value: T)` INFERS `T` from this very argument, and an
 * instantiated signature would call the argument a `Reactive` because it already is one in the
 * shadow.
 */
async function declaredType(
    checker: Checker,
    node: Node,
): Promise<Type | undefined> {
    let top = node
    while (
        isArrayLiteralExpression(top.parent) ||
        isParenthesizedExpression(top.parent) ||
        handsOn(top)
    )
        top = top.parent
    const parent = top.parent
    if (
        (isPropertyAssignment(parent) && parent.initializer === top) ||
        (isShorthandPropertyAssignment(parent) && parent.name === top)
    ) {
        const literal = parent.parent
        if (!isObjectLiteralExpression(literal)) return undefined
        const name = parent.name
        if (!isIdentifier(name)) return undefined
        const outer = await declaredType(checker, literal)
        const present = outer && (await checker.getNonNullableType(outer))
        const member =
            present && (await checker.getPropertyOfType(present, name.text))
        return member === undefined
            ? undefined
            : checker.getTypeOfSymbol(member)
    }
    if (
        (isCallExpression(parent) || isNewExpression(parent)) &&
        parent.expression !== top
    ) {
        const index = parent.arguments?.indexOf(top as never) ?? -1
        if (index < 0) return undefined
        const resolved = await checker.getResolvedSignature(parent)
        if (resolved === undefined) return undefined
        const signature = (await resolved.getTarget()) ?? resolved
        const parameters = await signature.getParameters()
        // A REST PARAMETER IS NOT ASKED: its type is the array it collects into, and the position
        // is one element of it. Nothing declares a `...Reactive[]` yet, so it stays a read.
        if (index >= parameters.length - 1 && signature.hasRestParameter)
            return undefined
        const parameter = parameters[index]
        return parameter === undefined
            ? undefined
            : checker.getTypeOfSymbol(parameter)
    }
    if (isVariableDeclaration(parent) && parent.initializer === top)
        return annotated(checker, parent.type)
    if (isReturnStatement(parent)) {
        const holder = enclosingFunction(parent)
        return holder === undefined
            ? undefined
            : annotated(
                  checker,
                  (holder as { type?: TypeNode | undefined }).type,
              )
    }
    if (isArrowFunction(parent) && parent.body === top)
        return annotated(checker, parent.type)
    return undefined
}

/**
 * 31.3 — whether `node`'s value can BE its parent's, as `valueLeaves` reads one: either side of
 * `??`, `||` and `&&`, and either arm of a conditional. So `open ?? reactive(false)` stands where
 * the whole does, and holds where a `Reactive` is due.
 */
function handsOn(node: Node): boolean {
    const parent = node.parent
    if (isConditionalExpression(parent))
        return parent.whenTrue === node || parent.whenFalse === node
    if (!isBinaryExpression(parent)) return false
    const operator = parent.operatorToken.kind
    return LOGICAL.has(operator)
}

function annotated(
    checker: Checker,
    type: TypeNode | undefined,
): Promise<Type | undefined> {
    return type === undefined
        ? Promise.resolve(undefined)
        : checker.getTypeFromTypeNode(type)
}

/**
 * Marks each template position the checker proves reads nothing reactive with a `static` read.
 *
 * 14.2 — the read is zero-width, at the position's start. Everything else is bound, which is the
 * inversion: the old
 * question — does it NAME a `Reactive` — let `{big()}` over a function reading `n` be written once.
 *
 * A PROOF IS THREE THINGS: no reactive read inside the span, a syntax that runs no author code
 * but through the answers it hands back (`provePosition`), and those answers. Every member it reads
 * resolves to a plain property — a getter is code, and a member of `any` resolves to nothing — and
 * every value a coercion or the position itself turns into a string is a primitive, whose
 * conversion runs nothing either.
 *
 * ASKED IN TWO BATCHES A FILE, the checker's round trip being what costs. Only the `PROVABLE` kinds
 * of `expressions` are asked about.
 */
async function proveSlots(
    checker: Checker,
    expressions: readonly { position: Position; node: Node }[],
    answer: CheckerAnswer,
    /** Where each position it proves static starts, added to. */
    statics: Set<number>,
): Promise<void> {
    // A position holding a read is not asked about. A `raw` callee is the
    // framework's name rather than a read of the page's, and `provePosition` exempts its call. A
    // row's item (32.67) and its index (32.111) are values on the server, and the client's
    // `Lowering.isLive` binds them.
    const live = (one: Read): boolean =>
        one.shape !== 'raw' && one.item === -1 && one.index === -1
    const candidates: {
        span: Span
        primitives: Node[]
        members: Node[]
    }[] = []
    const primitives: Node[] = []
    const members: Node[] = []
    for (const { position: span, node } of expressions) {
        if (!PROVABLE.has(span.kind) || answer.holdsRead(span, live)) continue
        const own = { span, primitives: [] as Node[], members: [] as Node[] }
        if (!provePosition(node, own.primitives, own.members)) continue
        candidates.push(own)
        for (const one of own.primitives) primitives.push(one)
        for (const one of own.members) members.push(one)
    }
    if (candidates.length === 0) return
    const [types, symbols] = await Promise.all([
        primitives.length === 0
            ? Promise.resolve([])
            : checker.getTypeAtLocation(primitives),
        members.length === 0
            ? Promise.resolve([])
            : checker.getSymbolAtLocation(members),
    ])
    const primitive = await Promise.all(
        types.map((type) => type !== undefined && isPrimitiveTyped(type)),
    )
    let atPrimitive = 0
    let atMember = 0
    for (const candidate of candidates) {
        let proven = true
        for (let at = 0; at < candidate.primitives.length; at += 1)
            proven &&= primitive[atPrimitive + at] === true
        for (let at = 0; at < candidate.members.length; at += 1)
            proven &&= isPlainProperty(symbols[atMember + at])
        atPrimitive += candidate.primitives.length
        atMember += candidate.members.length
        if (proven) statics.add(candidate.span.start)
    }
}

/**
 * Every member of the type is a primitive, whose string conversion and comparison run no code.
 * `any` and `unknown` are not: what they hold at runtime is anything.
 */
async function isPrimitiveTyped(type: Type): Promise<boolean> {
    const members = await unionMembers(type)
    for (const member of members)
        if ((member.flags & (TypeFlags.Primitive | TypeFlags.Never)) === 0)
            return false
    return true
}

/**
 * A member read that runs no code: every declaration of it is a data property, an enum member or a
 * module's own binding. A getter is code, and a member the checker cannot resolve — every member
 * of `any` — is nothing it can vouch for.
 */
function isPlainProperty(symbol: CheckedSymbol | undefined): boolean {
    if (symbol === undefined) return false
    if ((symbol.flags & SymbolFlags.Accessor) !== 0) return false
    if (symbol.declarations.length === 0) return false
    for (const declaration of symbol.declarations)
        if (!PLAIN_DECLARATIONS.has(declaration.kind)) return false
    return true
}

const PLAIN_DECLARATIONS: ReadonlySet<SyntaxKind> = new Set([
    SyntaxKind.PropertySignature,
    SyntaxKind.PropertyDeclaration,
    SyntaxKind.PropertyAssignment,
    SyntaxKind.ShorthandPropertyAssignment,
    SyntaxKind.EnumMember,
    SyntaxKind.VariableDeclaration,
])

/**
 * Drops names that bind a reactive read's value, rather than the `Reactive`, from `reactive`.
 *
 * 31.3 — A BINDING OF A READ HOLDS THE VALUE, and the checker cannot see that. It types the SHADOW,
 * where `let shown = total` is the `Reactive` itself; the lowering reads `total` there, because an
 * un-annotated binding is not a position 31.3 holds in, so `shown` is handed the VALUE. Asked of
 * the shadow alone, `shown` was then classified a `Reactive` too and every use of it lowered to
 * `shown()` — a call on a number. Declared or imported, the name it binds from is the same case.
 *
 * SO THE ANSWER IS CORRECTED WHERE THE TWO PART COMPANY: an un-annotated binding whose initializer
 * hands on a reactive name as its value — through parentheses, a type-only wrapper, a conditional's
 * arms or a logical operand, the positions a read is the value in — is not a `Reactive`. A chain
 * falls out: `let c = b` names `b`, which the shadow typed as one, so `c` holds the value too. An
 * annotated binding is 31.3's own hold and is left alone, and so is a call: `turns(...)` is a
 * `Reactive` in the lowered program exactly as it is in the shadow.
 */
async function dropValueHolders(
    checker: Checker,
    names: readonly Node[],
    reactive: (CheckedSymbol | undefined)[],
    memberSpans: ReadonlySet<string>,
): Promise<void> {
    const reactiveIds = new Set<number>()
    for (const symbol of reactive)
        if (symbol !== undefined) reactiveIds.add(symbol.id)
    const owners: number[] = []
    const leaves: Node[] = []
    for (let at = 0; at < names.length; at += 1) {
        const declaration = (names[at] as Node).parent
        if (
            reactive[at] === undefined ||
            !isVariableDeclaration(declaration) ||
            declaration.type !== undefined ||
            declaration.initializer === undefined
        )
            continue
        const own: Node[] = []
        valueLeaves(declaration.initializer, own)
        // 31.15 — a member read hands on its value as a name's does.
        let readsMember = false
        for (const leaf of own) readsMember ||= memberSpans.has(spanKey(leaf))
        if (readsMember) {
            reactive[at] = undefined
            continue
        }
        for (const leaf of own) {
            leaves.push(leaf)
            owners.push(at)
        }
    }
    if (leaves.length === 0) return
    const symbols = await checker.getSymbolAtLocation(leaves)
    for (let leaf = 0; leaf < leaves.length; leaf += 1) {
        const id = symbols[leaf]?.id
        if (id !== undefined && reactiveIds.has(id))
            reactive[owners[leaf] as number] = undefined
    }
}

/**
 * The names and members an initializer's value can BE, as opposed to those it merely uses: `a` in
 * `(a)`, `a as T`, `c ? a : b` and `a ?? b`, and `a.b` itself, but not `a` in `f(a)` or `a.b`.
 */
function valueLeaves(written: Node, leaves: Node[]): void {
    const node = unwrapped(written)
    switch (node.kind) {
        case SyntaxKind.Identifier:
        case SyntaxKind.PropertyAccessExpression:
        case SyntaxKind.ElementAccessExpression:
            leaves.push(node)
            return
        case SyntaxKind.ConditionalExpression: {
            const { whenTrue, whenFalse } = node as unknown as {
                whenTrue: Node
                whenFalse: Node
            }
            valueLeaves(whenTrue, leaves)
            valueLeaves(whenFalse, leaves)
            return
        }
        case SyntaxKind.BinaryExpression: {
            const { left, right, operatorToken } = node as unknown as {
                left: Node
                right: Node
                operatorToken: Node
            }
            if (operatorToken.kind === SyntaxKind.CommaToken) {
                valueLeaves(right, leaves)
                return
            }
            if (LOGICAL.has(operatorToken.kind)) {
                valueLeaves(left, leaves)
                valueLeaves(right, leaves)
            }
            return
        }
        default:
            return
    }
}

/** A node's span as a key, matching a `Read`'s own `start` and `end`. */
function spanKey(node: Node): string {
    return `${node.getStart()}:${node.end}`
}

/**
 * 31.4 — marks each whole write whose value is a `Reactive` as `fills`: where the target holds no
 * `Reactive` yet — `let later: Reactive<number>`, a member a constructor sets, a key a record has
 * not got — it is assigned the one written, and where it holds one it loads from it as before.
 * Asked only of a plain `=`: `+=` and its kin compute from the value.
 */
async function fills(
    checker: Checker,
    abide: Abide,
    located: readonly { node: Node; read: Read }[],
): Promise<void> {
    const reading = new Set<string>()
    for (const { read } of located)
        if (read.shape !== 'write') reading.add(`${read.start}:${read.end}`)
    const writes: { read: Read; value: Node }[] = []
    for (const { node, read } of located) {
        if (
            read.shape !== 'write' ||
            read.operator !== '' ||
            read.path.length > 0
        )
            continue
        const assignment = node.parent
        if (!isBinaryExpression(assignment)) continue
        // A value that can BE a read's is a value: `later = total` writes what `total` holds.
        const leaves: Node[] = []
        valueLeaves(assignment.right, leaves)
        let readsOne = false
        for (const leaf of leaves) readsOne ||= reading.has(spanKey(leaf))
        if (!readsOne) writes.push({ read, value: assignment.right })
    }
    if (writes.length === 0) return
    const types = await checker.getTypeAtLocation(
        writes.map((write) => write.value),
    )
    await Promise.all(
        writes.map(async ({ read }, at) => {
            const type = types[at]
            if (type !== undefined)
                read.fills = await isReactiveType(checker, abide, type, false)
        }),
    )
}

/**
 * 31.1 — marks each read whose type admits `undefined` or `null` as `optional`, which lowers to
 * `n?.()`: an option a caller may leave out is no `Reactive` to call. Narrowed where it is read, so
 * inside `if (n)` it is a plain read.
 */
async function optionalReads(
    checker: Checker,
    located: readonly { node: Node; read: Read }[],
): Promise<void> {
    const asked: { node: Node; read: Read }[] = []
    for (const one of located)
        if (one.read.shape === 'value' || one.read.shape === 'shorthand')
            asked.push(one)
    if (asked.length === 0) return
    const types = await checker.getTypeAtLocation(asked.map((one) => one.node))
    await Promise.all(
        asked.map(async ({ read }, at) => {
            const type = types[at]
            if (type === undefined) return
            for (const member of await unionMembers(type))
                if ((member.flags & ABSENT) !== 0) {
                    read.optional = true
                    return
                }
        }),
    )
}

const ABSENT = TypeFlags.Undefined | TypeFlags.Null | TypeFlags.Void

/**
 * 10.3 — whether the file calls a `reactive.shared` handle anywhere, read off the callee's type: the
 * one thing the emitters need from 10, since only an instance that calls one opens a scope of its
 * own, and a descendant's walk passes straight through every other.
 */
async function sharesIn(
    checker: Checker,
    abide: Abide,
    sourceFile: Node,
): Promise<boolean> {
    const shared = abide.shared
    if (shared === undefined) return false
    const callees: Node[] = []
    const visit = (node: Node): void => {
        if (isCallExpression(node)) callees.push(node.expression)
        node.forEachChild(visit)
    }
    sourceFile.forEachChild(visit)
    if (callees.length === 0) return false
    for (const type of await checker.getTypeAtLocation(callees))
        if ((await type?.getSymbol())?.id === shared.id) return true
    return false
}

/**
 * 31.15 — every property or element access whose declared type is a `Reactive`, read and written
 * as a name bound to one is: `ask.open`, `rows[at]`, `route.url`.
 *
 * TOLD BY THE MEMBER'S TYPE, NOT BY ITS OWNER: what a behavior hands back, a record of
 * `Reactive`s and `route`'s five values are one case. An access on a `Reactive` is none of these —
 * `n.ready` is the `Reactive`'s own member (31.5).
 *
 * AN ACCESS THE PROJECTION CANNOT TYPE is stepped down from its receiver's type instead, as
 * `liftedMutators` steps: in the shadow a read is still its `Reactive`, so `deal.owner` asks a
 * `Reactive` for a member only its value declares, and `rows[at]` indexes by one. Innermost first,
 * so `deal.owner.open` steps from what `deal.owner` stepped to.
 *
 * ONE ROUND TRIP FOR THE TYPES, and the `Reactive` question asked only of an object's: a string
 * or a number is answered by its flags.
 */
async function memberAccesses(
    checker: Checker,
    abide: Abide,
    sourceFile: Node,
): Promise<Node[]> {
    const found: Node[] = []
    if (abide.reactive === undefined) return found
    const accesses: Node[] = []
    const visit = (node: Node): void => {
        if (isPropertyAccessExpression(node) || isElementAccessExpression(node))
            accesses.push(node)
        node.forEachChild(visit)
    }
    sourceFile.forEachChild(visit)
    if (accesses.length === 0) return found
    const types = await checker.getTypeAtLocation(accesses)
    // A WRITE TARGET IS TYPED BY ITS DECLARATION: the checker types `ask.open = true` on a
    // `readonly` member as an error, and that write is the one the clause is for.
    const targets: number[] = []
    for (let at = 0; at < accesses.length; at += 1) {
        const access = accesses[at] as Node
        if (
            isPropertyAccessExpression(access) &&
            (isAssigned(access.parent, access) || isIncrement(access.parent))
        )
            targets.push(at)
    }
    if (targets.length > 0) {
        const symbols = await checker.getSymbolAtLocation(
            targets.map(
                (at) => (accesses[at] as unknown as { name: Node }).name,
            ),
        )
        await Promise.all(
            targets.map(async (at, index) => {
                const symbol = symbols[index]
                if (symbol !== undefined)
                    types[at] = await checker.getTypeOfSymbol(symbol)
            }),
        )
    }
    const untyped: number[] = []
    const reactive = await Promise.all(
        accesses.map(async (_, at) => {
            const type = types[at]
            if (type === undefined) return false
            if ((type.flags & TypeFlags.Any) !== 0) {
                untyped.push(at)
                return false
            }
            return (
                (type.flags & MAYBE_REACTIVE) !== 0 &&
                isReactiveType(checker, abide, type, false)
            )
        }),
    )
    const stepped = await steppedReactive(checker, abide, accesses, untyped)
    const receivers: number[] = []
    for (let at = 0; at < accesses.length; at += 1)
        if (reactive[at]) receivers.push(at)
        else if (stepped.has(at)) found.push(accesses[at] as Node)
    if (receivers.length === 0) return found
    const receiverTypes = await checker.getTypeAtLocation(
        receivers.map((at) => receiverOf(accesses[at] as Node)),
    )
    await Promise.all(
        receivers.map(async (at, index) => {
            const receiver = receiverTypes[index]
            if (
                receiver === undefined ||
                !(await isReactiveType(checker, abide, receiver, false)) ||
                (await addedMember(checker, accesses[at] as Node, receiver))
            )
                found.push(accesses[at] as Node)
        }),
    )
    return found
}

/**
 * 31.5, 31.15 — whether `access` asks a `Reactive` receiver for a member its own type adds beside the
 * `Reactive`'s — a pipe's `status` — which is that object's property, so a `Reactive` there is read
 * as any member typed one is. Its type's own properties, never `getPropertyOfType`'s `Function`
 * augment (`reactiveMembers`).
 */
async function addedMember(
    checker: Checker,
    access: Node,
    receiver: Type,
): Promise<boolean> {
    if (!isPropertyAccessExpression(access) || !isIdentifier(access.name))
        return false
    const member = access.name.text
    if (REACTIVE_MEMBERS.has(member)) return false
    for (const property of await checker.getPropertiesOfType(receiver))
        if (property.name === member) return true
    return false
}

function receiverOf(access: Node): Node {
    return (access as unknown as { expression: Node }).expression
}

/**
 * 31.15 — which of the `untyped` accesses step down to a `Reactive` from their receiver: from a
 * `Reactive`'s value where the receiver is one, from its own type otherwise, and from what an
 * inner access stepped to where that was untyped too.
 */
async function steppedReactive(
    checker: Checker,
    abide: Abide,
    accesses: readonly Node[],
    untyped: readonly number[],
): Promise<Set<number>> {
    const reactive = new Set<number>()
    if (untyped.length === 0) return reactive
    const receivers = await checker.getTypeAtLocation(
        untyped.map((at) => receiverOf(accesses[at] as Node)),
    )
    const steppedTo = new Map<string, Type[]>()
    // `accesses` is in pre-order, so an inner access comes after the one it stands in.
    for (let index = untyped.length - 1; index >= 0; index -= 1) {
        const at = untyped[index] as number
        const access = accesses[at] as Node
        const receiver = receiverOf(access)
        let base = steppedTo.get(spanKey(receiver))
        if (base === undefined) {
            const type = receivers[index]
            if (type === undefined) continue
            const value = (await isReactiveType(checker, abide, type, false))
                ? await valueTypeOf(checker, receiver)
                : type
            if (value === undefined) continue
            base = await presentMembers(value)
        }
        const types = await stepTypes(
            checker,
            base,
            isPropertyAccessExpression(access) ? access.name.text : undefined,
        )
        steppedTo.set(spanKey(access), types)
        if (types.length === 0) continue
        let every = true
        for (const type of types)
            every &&= await isReactiveType(checker, abide, type, false)
        if (every) reactive.add(at)
    }
    return reactive
}

/** The flags a `Reactive`, or a union or an intersection holding one, can carry. */
const MAYBE_REACTIVE =
    TypeFlags.Object | TypeFlags.Union | TypeFlags.Intersection

/**
 * 23.9 — whether `access` is abide's `route.params`, which a page or a layout types by its route.
 */
async function isRouteParams(
    checker: Checker,
    abide: Abide,
    access: Node,
): Promise<boolean> {
    if (
        abide.route === undefined ||
        !isPropertyAccessExpression(access) ||
        !isIdentifier(access.expression) ||
        access.name.text !== 'params'
    )
        return false
    return namesAbide(checker, access.expression, 'route', abide.route)
}

/**
 * Each name a declaration binds, for 31.1 to ask whether it is a `Reactive`.
 *
 * 31.17 — A PATTERN'S NAMES ARE NAMES TOO: `const { status, step } = pairing()` binds two, each
 * asked as a declared name is, at any depth, renamed or defaulted. A `props` pattern is 33's, whose
 * names are accessors rather than values (`propsReads`) — told by the spelling `propsReads` asks
 * about, as a pattern under any other callee is a pattern of values.
 */
function declaredNames(
    declaration: Node & { name: Node; initializer?: Node | undefined },
    visit: (name: Node) => void,
): void {
    const { name, initializer } = declaration
    if (isIdentifier(name)) {
        visit(name)
        return
    }
    if (
        initializer !== undefined &&
        isCallExpression(initializer) &&
        isIdentifier(initializer.expression) &&
        (initializer.expression.text === 'props' ||
            initializer.expression.text === INLINE_PROPS)
    )
        return
    patternNames(name, visit)
}

/**
 * Each name a declaration below `root` binds — inside a function, a method, a block or a loop's
 * head — leaving out `root`'s own when it is a variable statement, which the caller has taken.
 */
function innerDeclarations(root: Node, visit: (name: Node) => void): void {
    const walk = (node: Node): void => {
        if (isVariableDeclaration(node)) declaredNames(node, visit)
        node.forEachChild(walk)
    }
    if (isVariableStatement(root))
        for (const declaration of root.declarationList.declarations)
            declaration.forEachChild(walk)
    else walk(root)
}

/** Each identifier `name` binds: itself, or every name an object or array pattern destructures. */
function patternNames(
    name: Node | undefined,
    visit: (identifier: Node & { text: string }) => void,
): void {
    if (name === undefined) return
    if (isIdentifier(name)) visit(name)
    else if (isObjectBindingPattern(name) || isArrayBindingPattern(name))
        for (const element of name.elements)
            patternNames((element as { name?: Node | undefined }).name, visit)
}

/**
 * 32.67 — every read of a `{#for}` row's item, which a client lowering reads off the row's record or
 * its cell inside the row's mount (`Lowering.readItemsAs`), so the value a kept key is handed is
 * written into the row rather than the row remade.
 *
 * EVERY OCCURRENCE IS A READ OF THE ITEM, as a prop's is (`classifyPropRead`): a member written,
 * `row.done = true`, is the value's member, and a call is the value called. A pattern's names are
 * each one, read through the item. The ROW'S OWN KEY is not: the key is asked of the value before
 * there is a row (`List.key`), so it reads the value itself.
 */
async function rowReads(
    checker: Checker,
    sourceFile: Node,
    shadowPath: string,
    positions: PositionTable,
    /** Where each `{#for}` row's item binding starts. */
    items: Set<number>,
    /** 32.111 — where each `{#for}` row's index binding starts. */
    indexes: Set<number>,
): Promise<Read[]> {
    const reads: Read[] = []
    if (items.size === 0) return reads
    const bound: Node[] = []
    const loops: Node[] = []
    /** Per bound name, whether it is the row's index rather than a name of its item. */
    const indexNames: boolean[] = []
    const visit = (node: Node): void => {
        const declared = rowItemOf(node, items)
        if (declared !== undefined)
            patternNames(declared, (name) => {
                bound.push(name)
                loops.push(node)
                indexNames.push(false)
            })
        // The index is the loop body's first declaration, which `projectShadow` writes for a
        // block that names one.
        if (isVariableDeclaration(node) && indexes.has(node.name.getStart())) {
            const loop = rowLoopOf(node, items)
            if (loop !== undefined) {
                bound.push(node.name)
                loops.push(loop)
                indexNames.push(true)
            }
        }
        node.forEachChild(visit)
    }
    sourceFile.forEachChild(visit)
    if (bound.length === 0) return reads
    const symbols = await checker.getSymbolAtLocation(bound)
    const found = await Promise.all(
        symbols.map((symbol) => referencesIn(checker, shadowPath, symbol)),
    )
    for (let at = 0; at < found.length; at += 1) {
        const name = bound[at] as Node
        const loop = loops[at] as Node
        const item = (rowItemOf(loop, items) as Node).getStart()
        for (const node of found[at] as (Node | undefined)[]) {
            if (node === undefined || node === name) continue
            if (
                positions.holding(node.getStart())?.kind === 'key' &&
                rowLoopOf(node, items) === loop
            )
                continue
            const read = classifyPropRead(node)
            if (read === undefined) continue
            if (indexNames[at] === true) read.index = item
            else read.item = item
            reads.push(read)
        }
    }
    return reads
}

/** The item binding `node` declares, where it is a `{#for}` row loop. */
function rowItemOf(node: Node, items: Set<number>): Node | undefined {
    if (!isForOfStatement(node)) return undefined
    const list = node.initializer
    const declared = isVariableDeclarationList(list)
        ? list.declarations[0]?.name
        : undefined
    return declared !== undefined && items.has(declared.getStart())
        ? declared
        : undefined
}

/** The nearest `{#for}` row loop around `node`. */
function rowLoopOf(node: Node, items: Set<number>): Node | undefined {
    for (let at = node.parent; at !== undefined; at = at.parent)
        if (rowItemOf(at, items) !== undefined) return at
    return undefined
}

/**
 * Throws where an inline component the template's own body declares shares a name with one the
 * file's `<script>` or `<script module>` declares.
 *
 * 32.55 — THE TEMPLATE'S OWN BODY IS ITS FILE'S SCOPE, so the two are one name declared twice. The
 * checker reports it on the projection, but a build reports nothing the checker says, and the
 * module it emits would not load. Imports are refused where the file is parsed (`parseAbide`).
 */
function refuseDeclared(
    statements: readonly Node[],
    scriptsEnd: number,
    file: AbideFile,
): void {
    if (file.components.length === 0) return
    const names = new Set<string>()
    const bind = (name: Node | undefined): void =>
        patternNames(name, (identifier) => names.add(identifier.text))
    for (const statement of statements) {
        if (statement.getStart() >= scriptsEnd) break
        if (isVariableStatement(statement))
            for (const declaration of statement.declarationList.declarations)
                bind(declaration.name)
        else if (
            isFunctionDeclaration(statement) ||
            isClassDeclaration(statement) ||
            isEnumDeclaration(statement)
        )
            bind(statement.name)
    }
    for (const component of file.components)
        if (names.has(component.name))
            throw new Error(
                `abide: {#component ${component.name}} is declared inline and \`${component.name}\` is also declared by its file's script — one name, two things. Rename one. RULEBOOK 32.55.`,
            )
}

/**
 * 27.13 — each `onConfig(…)` standing as a statement at the top of a `<script server>`, as a read of
 * its callee.
 *
 * The callee says which are abide's, as `props`'s does. A call anywhere else — inside a function,
 * or handing its unfiling back to a name — is filed all the same, and declares nothing.
 */
async function configReads(
    checker: Checker,
    abide: Abide,
    sourceFile: Node & { statements: readonly Node[] },
    servers: Span,
): Promise<Read[]> {
    const reads: Read[] = []
    if (abide.onConfig === undefined) return reads
    for (const statement of sourceFile.statements) {
        const start = statement.getStart()
        if (start < servers.start) continue
        if (start >= servers.end) break
        if (
            !isExpressionStatement(statement) ||
            !isCallExpression(statement.expression) ||
            !isIdentifier(statement.expression.expression)
        )
            continue
        const callee = statement.expression.expression
        if (await namesAbide(checker, callee, 'onConfig', abide.onConfig))
            reads.push(newRead(callee.getStart(), callee.end, 'config'))
    }
    return reads
}

/**
 * The reads a `props<Props>()` destructuring contributes.
 *
 * 33 — WHAT `props<Props>()` BINDS, and it is a second question from 31.3's rather than a case of
 * it: a prop is not a `Reactive` and is not typed as one, so no type answers this. The CALLEE
 * does: abide's own `props`, which an app's function of that spelling is not. The pattern is flat
 * (33.14), and every name it binds is one accessor (33.4).
 *
 * THREE KINDS OF READ COME BACK: the call itself, which lowers to the record the caller passed;
 * each default, which lowers to an accessor answering it; and every occurrence of every name the
 * pattern bound.
 *
 * 33.6, 33.7 — A PROP THE CHILD WRITES IS A CELL, and the child is the only side that can tell: a
 * name assigned, updated, or handed on as a `bind:` operand. Its key rides the call's read, its
 * default becomes a cell too, and every occurrence reads through the accessor as a `Reactive`.
 */
async function propsReads(
    checker: Checker,
    abide: Abide,
    sourceFile: Node & { statements: readonly Node[] },
    shadowPath: string,
    scriptsEnd: number,
    positions: PositionTable,
    reactiveAccesses: Promise<ReadonlySet<Node>>,
): Promise<Read[]> {
    const reads: Read[] = []
    // The spelling only says which calls are worth asking about; the callee says which are abide's.
    const calls: { pattern: Node; call: Node; local: boolean }[] = []
    const callees: Node[] = []
    const take = (statement: Node, local: boolean): void => {
        if (!isVariableStatement(statement)) return
        for (const declaration of statement.declarationList.declarations) {
            const call = declaration.initializer
            if (
                call === undefined ||
                !isCallExpression(call) ||
                !isIdentifier(call.expression) ||
                call.expression.text !== (local ? INLINE_PROPS : 'props')
            )
                continue
            calls.push({ pattern: declaration.name, call, local })
            callees.push(call.expression)
        }
    }
    for (const statement of sourceFile.statements) {
        if (statement.getStart() >= scriptsEnd) break
        take(statement, false)
    }
    // 32.40 — AND EACH INLINE COMPONENT'S HEAD, inside the function it is projected as. Its names
    // are that function's, so a read of one is local as a branch-local name is (14.8).
    for (const { node } of positions.nodesIn(sourceFile, HEAD)) take(node, true)
    if (calls.length === 0 || abide.props === undefined) return reads
    const named = await checker.getSymbolAtLocation(callees)
    // One entry per name a pattern binds: the key it takes, the call's read its key joins where
    // the child writes it, and its default's pair.
    const bound: Node[] = []
    const bindings: {
        key: string
        call: Read
        defaults: Read[]
        rest: boolean
        local: boolean
        /** Where an inline component's head binds the name (`Read.declaredAt`), or -1. */
        declaredAt: number
    }[] = []
    for (let at = 0; at < calls.length; at += 1) {
        const symbol = named[at]
        if (symbol === undefined) continue
        const callee = await aliasedSymbol(checker, symbol)
        if (callee.valueDeclaration?.path !== abide.props) continue
        const { pattern, call, local } = calls[at] as (typeof calls)[number]
        const callRead = newRead(call.getStart(), call.end, 'props')
        reads.push(callRead)
        // 33.3 — `const all = props()` is the untyped record itself, and there is no pattern
        // to walk. Its members are read through `all`, which the lowering leaves alone.
        if (!isObjectBindingPattern(pattern)) continue
        for (const element of pattern.elements) {
            // 33.14 — FLAT: a rename, a default and a rest element, and no nested pattern.
            const name = element.name
            if (name === undefined || !isIdentifier(name))
                throw new Error(
                    'abide: a props pattern is flat — a rename, a default and a rest element, and no nested pattern. RULEBOOK 33.14.',
                )
            const renamed = element.propertyName
            const key =
                renamed !== undefined && isIdentifier(renamed)
                    ? renamed.text
                    : name.text
            const defaults: Read[] = []
            if (element.initializer !== undefined) {
                const open = element.initializer.getStart()
                const opening = newRead(open, open, 'defaultOpen')
                opening.keys.push(key)
                callRead.keys.push(key)
                defaults.push(
                    opening,
                    newRead(
                        element.initializer.end,
                        element.initializer.end,
                        'defaultClose',
                    ),
                )
                reads.push(...defaults)
            } else if (element.dotDotDotToken === undefined) {
                // 33.4 — A PROP THE CALLER LEFT OUT IS `undefined`, and has no accessor to read it
                // through: every binding is given one, inert wherever the caller passed the key.
                const absent = newRead(name.end, name.end, 'absent')
                defaults.push(absent)
                reads.push(absent)
            }
            bound.push(name)
            bindings.push({
                key,
                call: callRead,
                defaults,
                rest: element.dotDotDotToken !== undefined,
                local,
                declaredAt: local ? name.getStart() : -1,
            })
        }
    }
    if (bound.length === 0) return reads

    const symbols = await checker.getSymbolAtLocation(bound)
    const found = await Promise.all(
        symbols.map((symbol) => referencesIn(checker, shadowPath, symbol)),
    )
    const reaching = await reactiveMembers(checker, found.flat(), (node) =>
        checker.getTypeAtLocation(node),
    )
    const lifted = await liftedMutators(checker, found.flat(), (node) =>
        checker.getTypeAtLocation(node),
    )
    const stops = await reactiveAccesses
    // 33.27 — each prop asked whether its position holds the `Reactive`, all at once.
    const holding: Promise<void>[] = []
    for (let at = 0; at < found.length; at += 1) {
        const binding = bindings[at] as (typeof bindings)[number]
        if (binding.rest) {
            restReads(found[at] as (Node | undefined)[], reads)
            continue
        }
        const uses: { node: Node; read: Read }[] = []
        let written = false
        for (const node of found[at] as (Node | undefined)[]) {
            // The binding itself is the pattern's, and not a use of the name.
            if (
                node === undefined ||
                node.parent?.kind === SyntaxKind.BindingElement
            )
                continue
            const read = classifyRead(
                node,
                reaching.has(node),
                lifted.has(node),
                stops,
            )
            if (read === undefined) continue
            if (
                read.shape === 'write' ||
                read.shape === 'update' ||
                read.shape === 'mutate' ||
                isBindOperand(positions, node) ||
                writesThrough(node, reaching)
            )
                written = true
            uses.push({ node, read })
        }
        if (!written) {
            for (const node of found[at] as (Node | undefined)[]) {
                if (node === undefined) continue
                const read = classifyPropRead(node)
                if (read === undefined) continue
                read.local = binding.local
                read.declaredAt = binding.declaredAt
                // 31.3 — a shorthand member is a value standing where its member's type is due.
                if (read.shape !== 'value' && read.shape !== 'shorthand') {
                    reads.push(read)
                    continue
                }
                holding.push(
                    holdsProp(checker, abide, node, reaching.has(node)).then(
                        (held) => {
                            if (!held) return void reads.push(read)
                            // Classified as a page's own name is, reaching a cell over the accessor.
                            const asHeld = classifyRead(node) as Read
                            if (asHeld.shape === 'value')
                                asHeld.shape = 'asWritten'
                            asHeld.held = true
                            asHeld.local = binding.local
                            asHeld.declaredAt = binding.declaredAt
                            reads.push(asHeld)
                        },
                    ),
                )
            }
            continue
        }
        binding.call.path.push({ name: binding.key, start: 0, end: 0 })
        for (const read of binding.defaults) read.through = true
        // A written prop's cell is already a `Reactive`, and a position due one holds it.
        for (const { node, read } of uses) {
            read.through = true
            read.local = binding.local
            read.declaredAt = binding.declaredAt
            reads.push(read)
            if (read.shape === 'value')
                holding.push(holdIn(checker, abide, node, read))
        }
    }
    await Promise.all(holding)
    return reads
}

/**
 * 31.5 — the member a property access on the name asks for — `n.ready`, `calls.append` — or
 * `undefined` where the name is not the receiver of one. Whether it reaches the `Reactive` is the
 * types' to say (`reactiveMembers`).
 */
function memberNamed(node: Node): string | undefined {
    const parent = node.parent
    return isPropertyAccessExpression(parent) &&
        parent.expression === node &&
        isIdentifier(parent.name)
        ? parent.name.text
        : undefined
}

/**
 * 31.5 — the occurrences among `nodes` whose property access reaches the `Reactive` rather than its
 * value: a member the `Reactive` declares (`REACTIVE_MEMBERS`) or one the NAME's own type adds —
 * a ledger's `append`, a pipe's `status` — where the VALUE's type declares no member of that name.
 * A `Map`'s `set` is the map's. Asked before any is classified, so each is classified once.
 *
 * THE NAME'S OWN MEMBERS ARE ITS TYPE'S PROPERTIES, never what `getPropertyOfType` answers: that
 * augments a callable with `Function`'s members, and every `Reactive` is callable — `deal.name`
 * would reach `Function.prototype.name`.
 *
 * Per union member, because a union's properties are only those every member shares, and
 * `undefined` shares none — so `HTMLVideoElement | undefined` would declare no `error`. A value
 * typed `any` or `unknown` declares none: its type says nothing of what it holds.
 */
async function reactiveMembers(
    checker: Checker,
    nodes: readonly (Node | undefined)[],
    valueOf: (node: Node) => Promise<Type | undefined>,
): Promise<Set<Node>> {
    const reaching = new Set<Node>()
    // One properties walk per name type, however many accesses share it.
    const declaredBy = new Map<number, Promise<Set<string>>>()
    const declares = async (node: Node, member: string): Promise<boolean> => {
        if (REACTIVE_MEMBERS.has(member)) return true
        const named = await checker.getTypeAtLocation(node)
        if (named === undefined) return false
        let names = declaredBy.get(named.id)
        if (names === undefined) {
            names = checker.getPropertiesOfType(named).then((properties) => {
                const found = new Set<string>()
                for (const property of properties) found.add(property.name)
                return found
            })
            declaredBy.set(named.id, names)
        }
        return (await names).has(member)
    }
    const asked: Promise<void>[] = []
    for (const node of nodes) {
        if (node === undefined) continue
        const member = memberNamed(node)
        if (member === undefined) continue
        asked.push(
            (async () => {
                if (!(await declares(node, member))) return
                const value = await valueOf(node)
                if (value !== undefined)
                    for (const held of await presentMembers(value))
                        if (
                            (await checker.getPropertyOfType(held, member)) !==
                            undefined
                        )
                            return
                reaching.add(node)
            })(),
        )
    }
    await Promise.all(asked)
    return reaching
}

/**
 * 31.9 — the occurrences among `nodes` that call an array mutator through a member path, where the
 * receiver's type is an array: `tags.push(t)`, `deal.notes.splice(0, 1)`. The name says which
 * method and the type says whose, so a class's own `push` is left a call on the class.
 *
 * The receiver's type is walked down from the value's, step by step: in the projection a member of
 * the name is the `Reactive`'s, which declares none of the value's.
 */
async function liftedMutators(
    checker: Checker,
    nodes: readonly (Node | undefined)[],
    valueOf: (node: Node) => Promise<Type | undefined>,
): Promise<Set<Node>> {
    const lifted = new Set<Node>()
    const asked: Promise<void>[] = []
    for (const node of nodes) {
        if (node === undefined) continue
        const steps: (string | undefined)[] = []
        let receiver: Node = node
        let mutator = false
        while (true) {
            const up = receiver.parent
            if (isPropertyAccessExpression(up) && up.expression === receiver) {
                if (
                    RESHAPING.has(up.name.text) &&
                    isCallExpression(up.parent) &&
                    up.parent.expression === up
                ) {
                    mutator = true
                    break
                }
                steps.push(up.name.text)
            } else if (
                isElementAccessExpression(up) &&
                up.expression === receiver
            )
                steps.push(undefined)
            else break
            receiver = up
        }
        if (!mutator) continue
        asked.push(
            valueOf(node).then(async (value) => {
                if (value === undefined) return
                // `null` and `undefined` aside at the root as at every step down: `drafts?.push(d)`
                // over a `Reactive<Draft[] | undefined>` is a mutator on an array.
                let types = await presentMembers(value)
                for (const step of steps)
                    types = await stepTypes(checker, types, step)
                if (types.length === 0) return
                for (const type of types)
                    if (
                        !(await checker.isArrayType(type)) &&
                        !(await checker.isTupleType(type))
                    )
                        return
                lifted.add(node)
            }),
        )
    }
    await Promise.all(asked)
    return lifted
}

/**
 * The types one step down from `types`, `null` and `undefined` aside: a property's by its name, and
 * an element's or an index signature's where the step is computed.
 */
async function stepTypes(
    checker: Checker,
    types: readonly Type[],
    step: string | undefined,
): Promise<Type[]> {
    const next: Type[] = []
    // `types` is present members already: the root's, or this walk's own.
    for (const held of types) {
        if (step !== undefined) {
            const member = await checker.getPropertyOfType(held, step)
            const stepped =
                member === undefined
                    ? undefined
                    : await checker.getTypeOfSymbol(member)
            if (stepped !== undefined)
                next.push(...(await presentMembers(stepped)))
            continue
        }
        if (await checker.isArrayType(held)) {
            const [element] = await checker.getTypeArguments(
                held as TypeReference,
            )
            if (element !== undefined)
                next.push(...(await presentMembers(element)))
            continue
        }
        for (const index of await checker.getIndexInfosOfType(held))
            next.push(...(await presentMembers(index.valueType)))
    }
    return next
}

/**
 * 31.7, 33.6, 33.7 — `n.set(v)` and `n.patch(…)` are writes by name, called or handed on, where the
 * value's own type declares no member of that name — a `Map`'s `set` writes the map, not the prop.
 */
function writesThrough(node: Node, reaching: ReadonlySet<Node>): boolean {
    const member = memberNamed(node)
    return (member === 'set' || member === 'patch') && reaching.has(node)
}

/**
 * 33.27 — whether a prop the child only reads stands where its `Reactive` is due, as a page's own
 * name would: an `await` operand (31.3), a `Reactive`'s member its value does not declare (31.5),
 * or a position typed as a `Reactive` or a `Selection` (31.3, 31.13).
 */
async function holdsProp(
    checker: Checker,
    abide: Abide,
    node: Node,
    reachesReactive: boolean,
): Promise<boolean> {
    if (node.parent.kind === SyntaxKind.AwaitExpression) return true
    if (reachesReactive) return true
    const member = memberNamed(node)
    if (member !== undefined && REACTIVE_MEMBERS.has(member)) return false
    return typedReactive(checker, abide, node)
}

/**
 * 31.3, 31.13 — `read` holds the `Reactive` where `node` stands in a position whose declared type
 * is a `Reactive` or a `Selection`.
 */
async function holdIn(
    checker: Checker,
    abide: Abide,
    node: Node,
    read: Read,
): Promise<void> {
    if (await typedReactive(checker, abide, node)) read.shape = 'asWritten'
}

/** 31.3, 31.13 — whether `node`'s position is declared a `Reactive` or a `Selection`. */
async function typedReactive(
    checker: Checker,
    abide: Abide,
    node: Node,
): Promise<boolean> {
    const type = await declaredType(checker, node)
    return (
        type !== undefined && (await isReactiveType(checker, abide, type, true))
    )
}

/**
 * 33.15 — the reads of a props rest element: `rest.note`, each read of the accessor it holds.
 *
 * THE REST ELEMENT IS THE RECORD OF ACCESSORS the caller passed, not one of them, so the name alone
 * is never called — `rest()` would call the record. A member read is the key's accessor called,
 * `?.` because a key the caller left out has none (33.4), and `rest.note()` is that accessor called
 * by hand, left alone as 31.7's is.
 *
 * 33.22 — HANDED ON WHOLE, IT IS THE VALUES. A `{...rest}` enumerates what it is given, and given
 * the accessors an element's spread skipped every one as a function and a component's passed each
 * child an accessor where its value was due.
 */
function restReads(nodes: (Node | undefined)[], reads: Read[]): void {
    for (const node of nodes) {
        const parent = node?.parent
        if (
            node === undefined ||
            parent === undefined ||
            parent.kind === SyntaxKind.BindingElement ||
            parent.kind === SyntaxKind.TypeQuery
        )
            continue
        if (isPropertyAccessExpression(parent) && parent.expression === node) {
            const outer = parent.parent
            if (isCallExpression(outer) && outer.expression === parent) continue
            reads.push(newRead(node.getStart(), parent.end, 'restMember'))
            continue
        }
        const whole = newRead(node.getStart(), node.end, 'restWhole')
        // `{ rest }` is a key and a value, and only the value lowers.
        if (parent.kind === SyntaxKind.ShorthandPropertyAssignment)
            whole.keys = ['shorthand']
        reads.push(whole)
    }
}

/** A name standing alone as a `bind:` operand, on an element or on a component. */
function isBindOperand(positions: PositionTable, node: Node): boolean {
    return holdsReactive(positions.of(node))
}

/**
 * Orders reads by offset, a default's open before a read at the same offset and its close after.
 *
 * ASCENDING, AND AN INSERTION KNOWS WHICH SIDE IT IS ON. A default's open stands at the same
 * offset as the first read inside it — `currency = fallback` — and a sort by offset alone leaves
 * which comes first to the order the two passes happened to push in.
 */
function byPosition(left: Read, right: Read): number {
    // 31.15 — a member read and its receiver's name start together, and the member, longer, lowers
    // the name inside itself (`Lowering.nameOf`).
    return (
        left.start - right.start ||
        side(left) - side(right) ||
        right.end - left.end
    )
}

function side(read: Read): number {
    if (read.shape === 'defaultOpen') return -1
    return read.shape === 'defaultClose' ? 1 : 0
}

/**
 * 34.33 — the names a `<script module>` declares at its top, which a browser module loaded outside a
 * bundle binds from its server module rather than declaring again (`abideModules`) — or none, where
 * the block holds a declaration this does not read, or where a plain name it declares is written
 * outside it, which an imported binding refuses. A `Reactive` (`reactiveNames`) is written through
 * its `set`, so writing one by name is no write to the binding.
 */
function moduleBindings(
    statements: readonly Node[],
    modules: Span,
    reactiveNames: ReadonlySet<string>,
): string[] {
    const declared: string[] = []
    const outside: Node[] = []
    for (const statement of statements) {
        const start = statement.getStart()
        if (start < modules.start || start >= modules.end) {
            outside.push(statement)
            continue
        }
        if (isVariableStatement(statement)) {
            if (isAmbient(statement)) continue
            for (const declaration of statement.declarationList.declarations)
                patternNames(declaration.name, (name) =>
                    declared.push(name.text),
                )
        } else if (
            isFunctionDeclaration(statement) ||
            isClassDeclaration(statement) ||
            isEnumDeclaration(statement)
        ) {
            if (isAmbient(statement)) continue
            if (statement.name === undefined) return []
            declared.push(statement.name.text)
        } else if (
            isImportDeclaration(statement) ||
            isInterfaceDeclaration(statement) ||
            isTypeAliasDeclaration(statement)
        )
            continue
        else if (statement.kind === SyntaxKind.ModuleDeclaration) return []
    }
    if (declared.length === 0) return declared
    const plain = new Set<string>()
    for (const name of declared) if (!reactiveNames.has(name)) plain.add(name)
    if (plain.size === 0) return declared
    let written = false
    const walk = (node: Node): void => {
        if (written) return
        if (isIdentifier(node) && plain.has(node.text)) {
            const parent = node.parent
            if (
                isAssigned(parent, node) ||
                isIncrement(parent) ||
                ((isForOfStatement(parent) || isForInStatement(parent)) &&
                    parent.initializer === node)
            ) {
                written = true
                return
            }
        }
        node.forEachChild(walk)
    }
    for (const statement of outside) walk(statement)
    return written ? [] : declared
}

function isAmbient(statement: Node): boolean {
    const modifiers = (statement as { modifiers?: readonly Node[] | undefined })
        .modifiers
    if (modifiers === undefined) return false
    for (const modifier of modifiers)
        if (modifier.kind === SyntaxKind.DeclareKeyword) return true
    return false
}
