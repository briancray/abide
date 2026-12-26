import type { Expression, Node } from 'typescript/ast'
import {
    isTypeAliasDeclaration,
    isVariableDeclaration,
} from 'typescript/ast/is'
import {
    type Checker,
    ObjectFlags,
    type ObjectType,
    type Project,
    SignatureKind,
    type Symbol as CheckedSymbol,
    type Type,
    TypeFlags,
    type TypeParameter,
    type TypeReference,
    type UnionOrIntersectionType,
} from 'typescript/async'

import { aliasedSymbol } from './aliasedSymbol.ts'
import { FRAMEWORK_SOURCES } from './FRAMEWORK_SOURCES.ts'

// WHAT THE CHECKER SAYS A NAME OR A CALLABLE TYPE HOLDS: whether it is a `Reactive` or nests one
// (16.39), what its `get` or its call hands back, and what its call takes.

/** What the `get` of the `Reactive` a name holds hands back. */
export async function valueTypeOf(
    checker: Checker,
    node: Node,
): Promise<Type | undefined> {
    const type = await checker.getTypeAtLocation(node)
    return type === undefined ? undefined : readReturnOf(checker, type)
}

/** What a `Reactive`'s `get` hands back: the value it holds. */
export async function readReturnOf(
    checker: Checker,
    type: Type,
): Promise<Type | undefined> {
    const present = await checker.getNonNullableType(type)
    if (present === undefined) return undefined
    const read = await memberTypeOf(checker, present, 'get')
    return read === undefined ? undefined : callReturnOf(checker, read)
}

/** The type `member` of `type` has, or `undefined` where it has none. */
export async function memberTypeOf(
    checker: Checker,
    type: Type,
    member: string,
): Promise<Type | undefined> {
    const property = await checker.getPropertyOfType(type, member)
    return property === undefined
        ? undefined
        : checker.getTypeOfSymbol(property)
}

/** What the first parameter of a callable type's call takes: an `Rpc`'s args, a component's props. */
export async function firstParameterType(
    checker: Checker,
    handler: Type,
): Promise<Type | undefined> {
    const [call] = await checker.getSignaturesOfType(
        handler,
        SignatureKind.Call,
    )
    return call === undefined ? undefined : checker.getParameterType(call, 0)
}

/** What calling `type` hands back, by its first call signature. */
export async function callReturnOf(
    checker: Checker,
    type: Type,
): Promise<Type | undefined> {
    const [call] = await checker.getSignaturesOfType(type, SignatureKind.Call)
    return call === undefined
        ? undefined
        : checker.getReturnTypeOfSignature(call)
}

/**
 * What the value a symbol names was initialized with, through an import to the module that declares
 * it: `reactive(…)` in `const rows = reactive(…)`, wherever `rows` is read from.
 */
export async function boundInitializer(
    checker: Checker,
    symbol: CheckedSymbol,
): Promise<Expression | undefined> {
    const bound = await (
        await aliasedSymbol(checker, symbol)
    ).valueDeclaration?.resolve()
    return bound !== undefined && isVariableDeclaration(bound)
        ? bound.initializer
        : undefined
}

/** A union's members, or the type alone where it is not one. */
export async function unionMembers(type: Type): Promise<readonly Type[]> {
    return (type.flags & TypeFlags.Union) !== 0
        ? await (type as UnionOrIntersectionType).getTypes()
        : [type]
}

/**
 * Whether every member of the type passes, `null` and `undefined` aside, and one at least is left
 * to: an optional parameter is its type or `undefined`, and is still the type.
 */
async function everyPresentMember(
    type: Type,
    test: (member: Type) => Promise<boolean>,
): Promise<boolean> {
    let present = false
    for (const member of await unionMembers(type)) {
        if ((member.flags & (TypeFlags.Undefined | TypeFlags.Null)) !== 0)
            continue
        if (!(await test(member))) return false
        present = true
    }
    return present
}

/**
 * Abide's own `Reactive` and `Selection` declarations, and its `props`, `route`, `onConfig`,
 * `methods` and `deepEqual` files, as this project's checker names them.
 *
 * 31.3 — A `Reactive` IS TOLD BY ITS DECLARATION, never by how it prints. Every instantiation of
 * abide's `Reactive` carries the symbol of the one type literal it is declared as, whatever alias
 * or re-export the app reached it through — so `type Counter = Reactive<number>` is one, and an
 * app's own type that happens to be spelled `Reactive` is not. `undefined` where the project never
 * reaches abide, and then nothing in it is one. `props`, `route`, `onConfig`, `methods` and
 * `deepEqual` are abide's files AS THE CHECKER NAMES THEM, not as this module does: it canonicalizes a path to the
 * disk's case rules, so on a case-insensitive disk `/Users/…/Code` comes back `/users/…/code` and a
 * string compared against `import.meta.url` never matched.
 */
export type Abide = {
    /** 23.9 — abide's `route`, as the file the checker names it. */
    route: string | undefined
    reactive: CheckedSymbol | undefined
    /** 31.3 — `Bindable`'s `{ get, set }` pair, which a position may take beside a `Reactive`. */
    pair: CheckedSymbol | undefined
    /** 10.3 — abide's `Shared`, the type a `reactive.shared` handle is. */
    shared: CheckedSymbol | undefined
    /**
     * 31.13 — abide's `Selection` alias, which a position may be typed as rather than as a `Reactive`.
     */
    selection: CheckedSymbol | undefined
    props: string | undefined
    /** 27.13 — abide's `onConfig`, as the file the checker names it. */
    onConfig: string | undefined
    /** 16.73 — the file declaring `rpc`. */
    methods: string | undefined
    /** 18.4 — the file declaring `deepEqual`. */
    deepEqual: string | undefined
    /** 19.28 — the file declaring `jsonSchema`. */
    jsonSchema: string | undefined
}

export async function abideIn(project: Project): Promise<Abide> {
    const [
        declares,
        shares,
        props,
        selects,
        route,
        hooks,
        methods,
        deepEqual,
        documents,
        binds,
    ] = await Promise.all([
        project.program.getSourceFile(FRAMEWORK_SOURCES.reactive),
        project.program.getSourceFile(FRAMEWORK_SOURCES.share),
        project.program.getSourceFile(FRAMEWORK_SOURCES.props),
        project.program.getSourceFile(FRAMEWORK_SOURCES.selection),
        project.program.getSourceFile(FRAMEWORK_SOURCES.route),
        project.program.getSourceFile(FRAMEWORK_SOURCES.hooks),
        project.program.getSourceFile(FRAMEWORK_SOURCES.methods),
        project.program.getSourceFile(FRAMEWORK_SOURCES.deepEqual),
        project.program.getSourceFile(FRAMEWORK_SOURCES.jsonSchema),
        project.program.getSourceFile(FRAMEWORK_SOURCES.bindable),
    ])
    const selection = await aliasSymbolIn(project, selects, 'Selection')
    const [reactive, shared, pair] = await Promise.all([
        literalSymbolOf(project, declares, 'Reactive'),
        literalSymbolOf(project, shares, 'Shared'),
        literalSymbolOf(project, binds, 'Bindable'),
    ])
    return {
        route: route?.path,
        reactive,
        pair,
        shared,
        selection,
        props: props?.path,
        onConfig: hooks?.path,
        methods: methods?.path,
        deepEqual: deepEqual?.path,
        jsonSchema: documents?.path,
    }
}

type CheckedFile = Awaited<ReturnType<Project['program']['getSourceFile']>>

/** The type alias `name` declared in `file`, or `undefined`. */
function aliasNamed(file: CheckedFile, name: string) {
    for (const statement of file?.statements ?? [])
        if (isTypeAliasDeclaration(statement) && statement.name.text === name)
            return statement
    return undefined
}

/** The symbol of the type alias `name` declares in `file`, as the checker names it, or `undefined`. */
export async function aliasSymbolIn(
    project: Project,
    file: CheckedFile,
    name: string,
): Promise<CheckedSymbol | undefined> {
    const alias = aliasNamed(file, name)
    return alias && project.checker.getSymbolAtLocation(alias.name)
}

/**
 * The symbol of the type literal the alias `name` in `file` is — the one every instantiation of it
 * carries, which is how a position typed by it is told apart.
 */
async function literalSymbolOf(
    project: Project,
    file: CheckedFile,
    name: string,
): Promise<CheckedSymbol | undefined> {
    const alias = aliasNamed(file, name)
    return (
        alias && (await project.checker.getTypeFromTypeNode(alias.type))
    )?.getSymbol()
}

/**
 * Whether a position's type is abide's `Reactive`, or a `Selection`.
 *
 * A union is `Reactive`-typed only where EVERY member is, `null` and `undefined` aside: `s.set`
 * takes `Accepted | Promise<Accepted> | Reactive<Accepted>`, and a position that also takes a
 * plain value is one where a read is what was meant. An intersection with a `Reactive` in it is
 * one. `position` has `Reactive<X>[]` count too, being the shape a list of sources is declared as,
 * and `Bindable`'s `{ get, set }` pair, which an option a behavior binds takes beside a
 * `Reactive` (49.8) — a position's question, and never a name's: a name holding an array is read
 * as the array, and a name holding a pair is no `Reactive` to call.
 */
export async function isReactiveType(
    checker: Checker,
    abide: Abide,
    type: Type,
    position: boolean,
): Promise<boolean> {
    if (abide.reactive === undefined) return false
    if (await isSelection(checker, abide, type)) return true
    const { reactive, pair } = abide
    return everyPresentMember(
        type,
        async (member) =>
            (await isReactiveMember(checker, reactive, member, position)) ||
            (position &&
                pair !== undefined &&
                (await member.getSymbol())?.id === pair.id),
    )
}

/**
 * Whether the value `symbol` names is a `Reactive` (31.3) — the one question a binding is asked,
 * whether of its projection or of the program it lowers to.
 */
export async function isReactiveSymbol(
    checker: Checker,
    abide: Abide,
    symbol: CheckedSymbol,
): Promise<boolean> {
    const type = await checker.getTypeOfSymbol(symbol)
    return type !== undefined && isReactiveType(checker, abide, type, false)
}

/**
 * Whether a type is abide's `Selection`, or a type parameter constrained by one.
 *
 * 31.13 — A POSITION TYPED AS A `Selection`, or as a type parameter constrained by one (the free
 * `refresh`, `invalidate`, `busy` and `ready` take `Chosen extends Selection`). A value is never a
 * selection of itself, so a read there hands `refresh` the invoice rather than the thing to reload.
 */
async function isSelection(
    checker: Checker,
    abide: Abide,
    type: Type,
): Promise<boolean> {
    const selection = abide.selection
    if (selection === undefined) return false
    return everyPresentMember(type, async (member) => {
        const declared =
            (member.flags & TypeFlags.TypeParameter) !== 0
                ? await checker.getConstraintOfTypeParameter(
                      member as TypeParameter,
                  )
                : member
        return (await declared?.getAliasSymbol())?.id === selection.id
    })
}

/**
 * Whether one union member is abide's `Reactive`, an intersection with one, or a list of them.
 *
 * `getSymbol` is answered from the client's cache once a symbol has been seen, so past the first
 * `Reactive` in a snapshot this is no round-trip at all.
 */
export async function isReactiveMember(
    checker: Checker,
    reactive: CheckedSymbol,
    type: Type,
    lists: boolean,
): Promise<boolean> {
    if ((await type.getSymbol())?.id === reactive.id) return true
    if ((type.flags & TypeFlags.Intersection) !== 0) {
        for (const part of await (type as UnionOrIntersectionType).getTypes())
            if ((await part.getSymbol())?.id === reactive.id) return true
        return false
    }
    if (
        !lists ||
        ((type as ObjectType).objectFlags & ObjectFlags.Reference) === 0 ||
        !(await checker.isArrayType(type))
    )
        return false
    const [element] = await checker.getTypeArguments(type as TypeReference)
    return (await element?.getSymbol())?.id === reactive.id
}
