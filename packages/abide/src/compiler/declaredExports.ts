import type {
    CallExpression,
    Node,
    ObjectLiteralExpression,
    SourceFile,
} from 'typescript/ast'
import { SyntaxKind } from 'typescript/ast'
import {
    isArrayLiteralExpression,
    isCallExpression,
    isExportAssignment,
    isFunctionDeclaration,
    isIdentifier,
    isNoSubstitutionTemplateLiteral,
    isObjectLiteralExpression,
    isPropertyAccessExpression,
    isPropertyAssignment,
    isSpreadAssignment,
    isSpreadElement,
    isStringLiteral,
    isVariableDeclaration,
} from 'typescript/ast/is'
import {
    type Checker,
    ObjectFlags,
    type ObjectType,
    type Project,
    SignatureKind,
    type Symbol as CheckedSymbol,
    SymbolFlags,
    type Type,
    TypeFlags,
    type TypeReference,
} from 'typescript/async'

import type { Mount } from '#server/mountHandlers.ts'
import { RENAMED } from '#server/RENAMED.ts'
import type { CopyOptions } from '#shared/CopyOptions.ts'
import { formatAt } from '#shared/formatAt.ts'
import type { JsonValue } from '#shared/JsonValue.ts'
import { METHODS } from '#shared/METHODS.ts'
import {
    type Defaults,
    defaultsInSource,
} from '#shared/reactive/parameterDefaults.ts'
import type { Method } from '#shared/rpc.ts'
import { SOURCE_MEMBERS } from '#shared/SOURCE_MEMBERS.ts'

import { aliasedSymbol, calleeNameOf, namesAbide } from './aliasedSymbol.ts'
import { defaultedMembers, parameterPattern } from './argsDefaultsIn.ts'
import {
    argsSchemaOf,
    argsTakeRecord,
    chunkSchemaOf,
    DEEPEST,
    holdsUndefined,
    resultSchemaOf,
    type Walk,
    writeSchemaOf,
} from './argsSchemaOf.ts'
import { type Diagnosis, diagnosisAt, type Diagnostics } from './Diagnostics.ts'
import { literalJson } from './literalJson.ts'
import {
    inlineOptions,
    isReactiveCall,
    optionNamed,
} from './reactiveOptions.ts'
import {
    type Abide,
    abideIn,
    boundInitializer,
    callReturnOf,
    isReactiveMember,
    memberTypeOf,
    unionMembers,
} from './reactiveTypes.ts'
import type { ShadowHost } from './ShadowHost.ts'

/**
 * Every value each module exports, with the abide method that declares it.
 *
 * 16.73 — EVERY VALUE EACH MODULE EXPORTS, and the method of the abide call that declares it, or
 * `undefined` where it is not one. The checker's own export table, so a name exported apart from
 * its declaration, under another name or from another module is the same export it is to an
 * importer; and the callee's own symbol, so `GET` imported under another name or through a
 * namespace is abide's, and an app's own function of that spelling is not. A type is not an
 * export here: it is erased, and has no address to answer at.
 *
 * Per module's `path`: a module `onDisk` is a file the host may not hold yet, which is made a root
 * of the project where it has to be (`ShadowHost.ask`); a projection is one the host registered.
 * Where the checker opened no project, every module exports nothing.
 *
 * 38.33 — WHAT IS REFUSED OF A MODULE IS REFUSED AT ITS `file`, every export read either way: a
 * module with a refusal — one outside the project among them — is `undefined`, so nothing refuses
 * it twice.
 */
export async function declaredExports(
    host: ShadowHost,
    modules: readonly { path: string; file: string; onDisk: boolean }[],
    refusals: Diagnostics,
): Promise<Map<string, DeclaredExport[] | undefined>> {
    const declared = new Map<string, DeclaredExport[] | undefined>()
    if (modules.length === 0) return declared
    const onDisk: string[] = []
    for (const module of modules) if (module.onDisk) onDisk.push(module.path)
    const asked = await host.ask(
        (project) => exportsIn(host, project, modules, refusals),
        { modules: onDisk },
    )
    for (let at = 0; at < modules.length; at += 1)
        declared.set(
            (modules[at] as (typeof modules)[number]).path,
            asked === undefined ? [] : asked[at],
        )
    return declared
}

/** What each of `modules` exports in `project`, in their order (`declaredExports`). */
async function exportsIn(
    host: ShadowHost,
    project: Project,
    modules: readonly { path: string; file: string }[],
    refusals: Diagnostics,
): Promise<(DeclaredExport[] | undefined)[]> {
    const checker = project.checker
    const abide = await abideIn(project)
    return allSettled(
        modules.map(async ({ path, file }) => {
            let sourceFile: SourceFile
            try {
                sourceFile = await host.sourceFile(
                    project,
                    path,
                    path,
                    'what it exports cannot be read (RULEBOOK 16.73)',
                )
            } catch (thrown) {
                refusals.at(file, thrown)
                return undefined
            }
            const module = await checker.getSymbolAtLocation(sourceFile)
            if (module === undefined) return []
            const exports = await checker.getExportsOfModule(module)
            let refused = false
            const found = await allSettled(
                exports.map(async (exported) => {
                    try {
                        const target = await aliasedSymbol(checker, exported)
                        if ((target.flags & SymbolFlags.Value) === 0)
                            return undefined
                        const declared = await declaringMethod(
                            checker,
                            target,
                            abide,
                        )
                        const unread: Diagnosis[] = []
                        for (const value of declared?.unread ?? []) {
                            const file = value.getSourceFile()
                            unread.push(
                                diagnosisAt(
                                    file.fileName === sourceFile.fileName
                                        ? path
                                        : file.fileName,
                                    file.text,
                                    value.getStart(),
                                    'warning',
                                    `abide: \`${value.parent.getText()}\` is not a value the build can read, so \`${exported.name}\`'s browser copy is built without it. Write it as a literal, or as a \`const\` whose type is one. RULEBOOK 18.15.`,
                                ),
                            )
                        }
                        // 19.9 — a handler's args, as its annotation types them.
                        const handlerType =
                            declared === undefined
                                ? undefined
                                : await checker.getTypeOfSymbol(target)
                        const value =
                            handlerType === undefined
                                ? undefined
                                : await valueOfRpc(checker, handlerType)
                        if (handlerType !== undefined) {
                            const found = await unwiredIn(
                                checker,
                                abide.reactive,
                                value,
                                '',
                                { seen: new Set(), depth: 0 },
                            )
                            if (found?.reactive === true)
                                throw new Error(
                                    `abide: ${path} — \`${exported.name}\` returns a \`Reactive\` at \`${found.at}\`, which the wire would carry as the function it is rather than the value it holds. Read it there, or return the \`Reactive\` itself to have it adopted (RULEBOOK 11.12). RULEBOOK 16.39.`,
                                )
                            if (found !== undefined)
                                throw new Error(
                                    `abide: ${path} — \`${exported.name}\` returns an item that may be \`undefined\` at \`${found.at}\`, which the wire carries as \`null\`, so a browser would read what a server call never does. Write \`null\` there, or leave the item out. RULEBOOK 16.105.`,
                                )
                        }
                        // 19.28 — a declared `jsonSchema` literal where there is one.
                        const args =
                            declared?.document ??
                            (handlerType === undefined
                                ? undefined
                                : await argsSchemaOf(
                                      checker,
                                      handlerType,
                                      declared?.defaulted ?? [],
                                  ))
                        const fileAt =
                            args === undefined
                                ? undefined
                                : formatAt(args, 'binary')
                        // 16.131 — a URL carries no file.
                        const inUrl = (declared?.methods ?? []).find(
                            (verb) => verb === 'GET' || verb === 'DELETE',
                        )
                        if (fileAt !== undefined && inUrl !== undefined)
                            throw new Error(
                                `abide: ${path} — \`${exported.name}\` answers a \`${inUrl}\`, whose args ride in its URL, and takes a \`Blob\` at \`${fileAt}\`, which a URL cannot carry. Declare it \`rpc.POST\`, \`rpc.PUT\` or \`rpc.PATCH\`. RULEBOOK 16.131.`,
                            )
                        const writes =
                            declared === undefined ||
                            handlerType === undefined ||
                            declared.methods.length < 2
                                ? undefined
                                : await writesOf(
                                      checker,
                                      handlerType,
                                      value,
                                      declared,
                                  )
                        // 16.37 — no value a tool or the shell can publish, or no file either can send.
                        const offSurfaces =
                            declared?.answersResponse === true ||
                            fileAt !== undefined
                        return {
                            name: exported.name,
                            method: declared?.method,
                            undeclaredRpc:
                                declared === undefined
                                    ? await rpcKindOf(
                                          checker,
                                          abide.methods,
                                          await checker.getTypeOfSymbol(target),
                                      )
                                    : undefined,
                            methods: declared?.methods ?? [],
                            address: declared?.address,
                            cli: declared?.cli ?? !offSurfaces,
                            mcp: declared?.mcp ?? !offSurfaces,
                            description: declared?.description,
                            middleware:
                                declared === undefined
                                    ? []
                                    : declared.middleware,
                            copy: declared?.copy,
                            defaults: declared?.defaults,
                            args,
                            takesRecord:
                                handlerType !== undefined &&
                                (await argsTakeRecord(checker, handlerType)),
                            // 19.21 — a stream's chunks are framed one by one, never one JSON value.
                            result: declared?.copy?.stream
                                ? undefined
                                : await resultSchemaOf(checker, value),
                            chunk: declared?.copy?.stream
                                ? await chunkSchemaOf(checker, value)
                                : undefined,
                            writes,
                            unread,
                        }
                    } catch (thrown) {
                        refused = true
                        refusals.at(file, thrown)
                        return undefined
                    }
                }),
            )
            if (refused) return undefined
            const handlers: DeclaredExport[] = []
            for (const entry of found)
                if (entry !== undefined) handlers.push(entry)
            return handlers
        }),
    )
}

/** The verb a declared export is mounted at. */
type Declared = Mount['method']
export type DeclaredExport = Pick<
    Mount,
    | 'name'
    | 'cli'
    | 'mcp'
    | 'copy'
    | 'defaults'
    | 'args'
    | 'takesRecord'
    | 'result'
    | 'chunk'
    | 'description'
    | 'middleware'
> & {
    method: Declared | undefined
    /**
     * 16.124 — an `Rpc`, or a member of one's face, by its type, that no call of abide's `rpc`
     * declares.
     */
    undeclaredRpc: 'rpc' | 'member' | undefined
    /** 16.111 — every verb it answers, `method` first. */
    methods: Method[]
    /** 16.113 — the address its options name, where they name one as a literal. */
    address: string | undefined
    /** 19.36 — what each verb but `method` is sent and answers. */
    writes: Writes | undefined
    /** 18.15 — what its copy's options declare and the build could not read. */
    unread: Diagnosis[]
}

/** 19.36 — by verb: the schema a write is held to, what it answers, and whether a tool may send it. */
type Writes = Partial<
    Record<Method, Pick<Mount, 'args' | 'result' | 'cli' | 'mcp'>>
>

/** 19.36 — each write of a source's or a value's face, as its member's type says. */
async function writesOf(
    checker: Checker,
    rpc: Type,
    value: Type | undefined,
    declared: {
        methods: readonly Method[]
        copy: CopyOptions | undefined
        cli: boolean | undefined
        mcp: boolean | undefined
    },
): Promise<Writes> {
    const writes: Writes = {}
    // A plain value's copy is written no faces (`valueFaces`).
    const faces = declared.copy?.faces ?? SOURCE_MEMBERS.value.members
    const held =
        declared.copy?.faces === undefined || declared.copy.held === true
    for (const [member, verb] of Object.entries(faces)) {
        if (!declared.methods.includes(verb)) continue
        const owner = held && member !== 'refresh'
        const args = await writeSchemaOf(checker, rpc, member, owner, value)
        // 16.115 — an owner's write answers the value it leaves.
        const answered = owner
            ? value
            : held
              ? undefined
              : await answeredBy(checker, rpc, member)
        // 16.37 — a file is one no tool and no shell can send.
        const sendable =
            args === undefined || formatAt(args, 'binary') === undefined
        writes[verb] = {
            args,
            result: await resultSchemaOf(checker, answered),
            cli: declared.cli ?? sendable,
            mcp: declared.mcp ?? sendable,
        }
    }
    return writes
}

/** What a call of `rpc`'s `member` settles to. */
async function answeredBy(
    checker: Checker,
    rpc: Type,
    member: string,
): Promise<Type | undefined> {
    const typed = await memberTypeOf(checker, rpc, member)
    const returned =
        typed === undefined ? undefined : await callReturnOf(checker, typed)
    return returned === undefined ? undefined : checker.getAwaitedType(returned)
}

/**
 * The method of the abide call a value is declared by — `const x = rpc(…)` or `export default
 * rpc(…)` — or `undefined` where it is declared any other way.
 */
async function declaringMethod(
    checker: Checker,
    symbol: CheckedSymbol,
    abide: Abide,
): Promise<
    | {
          method: Declared
          methods: Method[]
          address: string | undefined
          /** Where its `publish` says, and `undefined` for 16.37's default. */
          cli: boolean | undefined
          mcp: boolean | undefined
          /** 16.37 — whether it answers a whole `Response`. */
          answersResponse: boolean
          description: string | undefined
          middleware: string[] | null
          copy: CopyOptions | undefined
          unread: Node[]
          defaulted?: string[] | undefined
          defaults?: Defaults | undefined
          document?: JsonValue | undefined
      }
    | undefined
> {
    const declaration = await symbol.valueDeclaration?.resolve()
    let call =
        declaration === undefined
            ? undefined
            : isVariableDeclaration(declaration)
              ? declaration.initializer
              : isExportAssignment(declaration)
                ? declaration.expression
                : undefined
    // 16.73 — A BINDING NAMING ANOTHER BINDING is the call that one was declared by: `export const
    // named = drop` is `drop`'s handler under another name. Bounded, so a cycle the checker would
    // refuse anyway cannot spin here.
    for (
        let hops = 0;
        hops < 8 && call !== undefined && isIdentifier(call);
        hops += 1
    ) {
        const bound = await checker.getSymbolAtLocation(call)
        if (bound === undefined) return undefined
        call = await boundInitializer(checker, bound)
    }
    if (call === undefined || !isCallExpression(call)) return undefined
    return declaredBy(checker, call, abide)
}

/** `declaringMethod` past the declaration: what the declaring `call` says, where it is an `rpc`. */
async function declaredBy(
    checker: Checker,
    call: CallExpression,
    abide: Abide,
): ReturnType<typeof declaringMethod> {
    // 16.70 — `rpc(x)` over an `x` an `rpc` declared already is that one, as the runtime has it.
    const inner = await declarationOf(checker, call.arguments[0])
    if (
        call.arguments.length === 1 &&
        inner !== undefined &&
        isCallExpression(inner) &&
        inner !== call &&
        (await rpcVerbOf(checker, inner, abide)) !== null
    )
        return declaredBy(checker, inner, abide)
    const pinned = await rpcVerbOf(checker, call, abide)
    if (pinned === null) return undefined
    refuseRenamedOptions(call)
    const description = literalOption(call, 'description')
    // 16.111, 16.112, 16.117, 16.122 — the verbs it answers: the one its member names, the ones
    // `methods` names, or the ones its value does, and the members a source's copy writes by.
    const { methods, faces, held, stream } = await declaredMethods(
        checker,
        call,
        pinned,
    )
    const method = methods[0] as Method
    const declared =
        method === 'GET'
            ? await declaredCopy(checker, call, abide)
            : { copy: undefined, unread: [] }
    if (faces !== undefined)
        declared.copy = {
            ...declared.copy,
            faces,
            ...(held ? { held: true as const } : {}),
        }
    if (stream) declared.copy = { ...declared.copy, stream: true }
    const body = await handlerBodyOf(checker, call.arguments[0])
    // 16.32 — A HANDLER RETURNING AN ASYNC GENERATOR ANSWERS A STREAM, and the browser's copy has to
    // read it as one rather than wait out the whole response: the one thing about it the build can
    // tell from its type and the wire cannot tell from its first byte in time. A mutation's stream is
    // read the same way.
    const returned = await awaitedReturnOf(checker, body)
    if (await isGenerator(checker, returned))
        declared.copy = { ...declared.copy, stream: true }
    // 16.37 — A HANDLER ANSWERING A WHOLE `Response` HAS NO VALUE A TOOL OR THE SHELL CAN PUBLISH, so
    // both default off where its `publish` does not say — as where its args take a file, read once
    // the args' schema is. Read off the type, since the runtime only
    // learns it by calling the handler; `response.page`, `response.redirect` and the stream helpers hand back what
    // they were given, and are not a `Response`.
    const answersResponse = await isResponse(returned)
    return {
        method,
        methods,
        address: literalOption(call, 'address'),
        cli: declaredFor(call, 'cli'),
        mcp: declaredFor(call, 'mcp'),
        answersResponse,
        description,
        middleware: rungsNamed(call),
        ...declared,
        defaulted: defaultedMembers(body),
        defaults: literalDefaults(body) ?? undefined,
        document: await declaredDocument(checker, call, abide),
    }
}

/**
 * 16.122 — the verb `call` is an `rpc` under — `POST` for `rpc.POST(…)`, `undefined` for `rpc(…)` —
 * or `null` where it calls anything but abide's `rpc`.
 */
async function rpcVerbOf(
    checker: Checker,
    call: CallExpression,
    abide: Abide,
): Promise<Method | undefined | null> {
    const callee = call.expression
    // `rpc(…)` and `abide.rpc(…)`, or `rpc.POST(…)` and `abide.rpc.POST(…)`.
    if (
        isPropertyAccessExpression(callee) &&
        (METHODS as readonly string[]).includes(callee.name.text)
    ) {
        const under = callee.expression
        const named = isPropertyAccessExpression(under) ? under.name : under
        return (await namesAbide(checker, named, 'rpc', abide.methods))
            ? (callee.name.text as Method)
            : null
    }
    return (await namesAbide(checker, calleeNameOf(call), 'rpc', abide.methods))
        ? undefined
        : null
}

/**
 * 16.124 — what of an `rpc` `type` is: an `Rpc`, carrying the `methods` abide's `rpc` file declares,
 * a member of its face, carrying that file's `method` alone (16.117), or neither.
 */
async function rpcKindOf(
    checker: Checker,
    methods: string | undefined,
    type: Type | undefined,
): Promise<'rpc' | 'member' | undefined> {
    if (methods === undefined || type === undefined) return undefined
    const answered = await checker.getPropertyOfType(type, 'methods')
    if (answered?.valueDeclaration?.path === methods) return 'rpc'
    const sent = await checker.getPropertyOfType(type, 'method')
    return sent?.valueDeclaration?.path === methods ? 'member' : undefined
}

/**
 * The document a handler's `args` declares, where it is `jsonSchema(…)` over a literal: written inline
 * in the options, or bound to a name first — or `undefined` where it is anything else.
 *
 * 19.28 — WHAT THE BUILD CAN READ OF A DECLARED GATE without running the module: the literal its
 * `jsonSchema` is handed. A gate built any other way — another library's schema, a document assembled
 * at run time — is the server's alone, and the build keeps the schema its annotation derives (19.9).
 */
async function declaredDocument(
    checker: Checker,
    call: CallExpression,
    abide: Abide,
): Promise<JsonValue | undefined> {
    if (abide.jsonSchema === undefined) return undefined
    const options = await optionsOf(checker, call)
    if (options === undefined) return undefined
    const gate = await declarationOf(checker, optionNamed(options, 'args'))
    if (gate === undefined || !isCallExpression(gate)) return undefined
    const callee = calleeNameOf(gate)
    if (!(await namesAbide(checker, callee, 'jsonSchema', abide.jsonSchema)))
        return undefined
    const document = await declarationOf(checker, gate.arguments[0])
    return document === undefined ? undefined : literalJson(document)
}

/**
 * The function a handler call is handed, followed through names and `memo(…)`.
 *
 * What a handler call is handed, followed to its function — written inline, bound to a name,
 * declared as a function, or handed to `memo` first — or what it is where it is no function.
 */
async function handlerBodyOf(
    checker: Checker,
    handed: Node | undefined,
): Promise<Node | undefined> {
    const node = await declarationOf(checker, handed)
    return node !== undefined && isCallExpression(node) && isReactiveCall(node)
        ? await declarationOf(checker, node.arguments[0])
        : node
}

const TRANSPILER = new Bun.Transpiler({ loader: 'ts' })

/**
 * The literal defaults a handler's parameter pattern writes, read as the runtime reads them.
 *
 * 11.29 — THE PATTERN'S OWN TEXT, TRANSPILED, through the reader the runtime uses on a body's
 * `toString()`: the server keys by what that reader makes of the handler, so the browser's copy is
 * handed the same answer rather than a second opinion of it. A default it cannot read is the
 * refusal the server would raise at import, raised here first.
 */
function literalDefaults(node: Node | undefined): Defaults | null {
    const pattern = parameterPattern(node)
    if (pattern === undefined) return null
    try {
        return defaultsInSource(
            TRANSPILER.transformSync(
                `export default (${pattern.getText()}) => 0`,
            ),
        )
    } catch (thrown) {
        throw new Error(
            `abide: ${pattern.getSourceFile().fileName}: ${(thrown as Error).message}`,
        )
    }
}

/**
 * The browser-copy options a `GET` declares, read statically, and the values that could not be.
 *
 * 18.4 — WHAT A `GET`'s VALUE DECLARES THAT ITS BROWSER COPY BEHAVES BY, read off its declaration for
 * 38.62's reason: what the build can read without running it. The `reactive(…)` the `GET` is handed,
 * or the `GET`'s own options where it is handed a plain function (16.6), and the options object,
 * each written inline or bound to a name first. A value is
 * read off its TYPE, so `key: KEY` over a `const KEY = 'id'` carries `'id'` as `key: 'id'` does: a
 * string `key`, string `tags`, and an `identity` of abide's `deepEqual`. A
 * function form has no serialization and stays the server's. 18.15 — anything else of `key` or `tags`
 * is handed back UNREAD, for the build to warn on.
 */
async function declaredCopy(
    checker: Checker,
    declaring: CallExpression,
    abide: Abide,
): Promise<{ copy: CopyOptions | undefined; unread: Node[] }> {
    const unread: Node[] = []
    const handed = await declarationOf(checker, declaring.arguments[0])
    const built =
        handed !== undefined &&
        isCallExpression(handed) &&
        isReactiveCall(handed)
            ? handed
            : declaring
    const options = await optionsOf(checker, built)
    if (options === undefined) return { copy: undefined, unread }
    const copy: CopyOptions = {}
    for (const property of options.properties) {
        if (!isPropertyAssignment(property) || !isIdentifier(property.name))
            continue
        const value = property.initializer
        const name = property.name.text
        if (name === 'identity') {
            if (
                isIdentifier(value) &&
                // Abide's own comparator by its symbol: an app's of the same name is not it.
                (await namesAbide(checker, value, 'deepEqual', abide.deepEqual))
            )
                copy.identity = 'deepEqual'
        } else if (name === 'throttle' || name === 'debounce') {
            // 16.110 — the pace, which the copy keeps for the keys a page reaches.
            const type = await checker.getTypeAtLocation(value)
            if (type?.isNumberLiteralType()) copy[name] = type.value
            else unread.push(value)
        } else if (name === 'key' || name === 'tags') {
            const type = await checker.getTypeAtLocation(value)
            if (type === undefined) continue
            if (
                (await checker.getSignaturesOfType(type, SignatureKind.Call))
                    .length > 0
            )
                continue
            if (name === 'key' && type.isStringLiteralType())
                copy.key = type.value
            else if (name === 'tags') {
                const tags = await stringLiteralsOf(checker, value, type)
                if (tags === undefined) unread.push(value)
                else copy.tags = tags
            } else unread.push(value)
        }
    }
    return {
        copy: Object.keys(copy).length > 0 ? copy : undefined,
        unread,
    }
}

/**
 * `Promise.all`, rejecting only once every promise has settled.
 *
 * A refusal thrown for one export ends the build, which closes the checker: a sibling's request
 * still in flight then writes to a closed pipe, and that throws from outside the build.
 */
async function allSettled<T>(promises: Promise<T>[]): Promise<T[]> {
    const settled = await Promise.allSettled(promises)
    const values: T[] = []
    for (const outcome of settled) {
        if (outcome.status === 'rejected') throw outcome.reason
        values.push(outcome.value)
    }
    return values
}

/**
 * What a handler's function returns, a promise's value in place of the promise: declared
 * `async function*`, an arrow, or a member naming one (`provider.bridge.pairing`).
 */
async function awaitedReturnOf(
    checker: Checker,
    body: Node | undefined,
): Promise<Type | undefined> {
    if (body === undefined) return undefined
    const handler = await checker.getTypeAtLocation(
        isFunctionDeclaration(body) && body.name !== undefined
            ? body.name
            : body,
    )
    const returned =
        handler === undefined ? undefined : await callReturnOf(checker, handler)
    if (
        returned !== undefined &&
        ((returned as ObjectType).objectFlags & ObjectFlags.Reference) !== 0 &&
        (await returned.getSymbol())?.name === 'Promise'
    )
        return (await checker.getTypeArguments(returned as TypeReference))[0]
    return returned
}

/** Whether a handler's returned type is an async generator, and so streams (9.6). */
async function isGenerator(
    checker: Checker,
    returned: Type | undefined,
): Promise<boolean> {
    if (returned === undefined) return false
    // An async generator's own members: `response.sse(…)`'s `Values` and a `ReadableStream` are iterated
    // too, and neither is typed as a stream.
    let iterates = false
    let throws = false
    for (const member of await checker.getPropertiesOfType(returned)) {
        if (member.name.startsWith('__@asyncIterator@')) iterates = true
        else if (member.name === 'throw') throws = true
    }
    return iterates && throws
}

/**
 * Whether a handler's returned type is a `Response`, or a union with one in it.
 *
 * 16.37 — ANY ARM: an arm answering a whole `Response` has no value to publish however the others
 * answer, and leaving a listing off is what `publish` turns back on. Read by the type's own name,
 * which the lib's global and Bun's both carry.
 */
async function isResponse(returned: Type | undefined): Promise<boolean> {
    if (returned === undefined) return false
    for (const member of await unionMembers(returned))
        if ((await member.getSymbol())?.name === 'Response') return true
    return false
}

/**
 * A node, or where it is a name, what the name was initialized with — or the function declaration,
 * where the name is one.
 */
async function declarationOf(
    checker: Checker,
    node: Node | undefined,
): Promise<Node | undefined> {
    if (node === undefined || !isIdentifier(node)) return node
    const named = await checker.getSymbolAtLocation(node)
    if (named === undefined) return undefined
    const declared = await (
        await aliasedSymbol(checker, named)
    ).valueDeclaration?.resolve()
    if (declared !== undefined && isFunctionDeclaration(declared))
        return declared
    return boundInitializer(checker, named)
}

/** The options `call` is handed, followed through a name — where `inlineOptions` reads them in place alone. */
async function optionsOf(
    checker: Checker,
    call: CallExpression,
): Promise<ObjectLiteralExpression | undefined> {
    const options = await declarationOf(checker, call.arguments[1])
    return options !== undefined && isObjectLiteralExpression(options)
        ? options
        : undefined
}

/**
 * A list of names: an array literal of string-literal-typed elements, or a tuple type of string
 * literals (`as const`). `undefined` where it is anything else.
 */
async function stringLiteralsOf(
    checker: Checker,
    value: Node,
    type: Type,
): Promise<string[] | undefined> {
    const names: string[] = []
    if (isArrayLiteralExpression(value)) {
        for (const element of value.elements) {
            const each = await checker.getTypeAtLocation(element)
            if (each === undefined || !each.isStringLiteralType())
                return undefined
            names.push(each.value)
        }
        return names
    }
    if (!(await checker.isTupleType(type))) return undefined
    for (const each of await checker.getTypeArguments(type as TypeReference)) {
        if (!each.isStringLiteralType()) return undefined
        names.push(each.value)
    }
    return names
}

/** 16.117 — a kind of addressable value whose writes are members of its face. */
type SourceKind = keyof typeof SOURCE_MEMBERS

/**
 * 16.117 — the members each source's TYPE answers by, which tell its kind apart without running it: a
 * memo's owner writes and triggers with no address (an `Rpc` has `url`), a table's rows upserted and
 * updated by key,
 * a job's run and status, a pipe's streams and status, a ledger's appends.
 */
const KIND_MEMBERS: readonly [
    SourceKind,
    readonly string[],
    readonly string[],
][] = [
    ['ledger', ['append', 'writable'], []],
    ['pipe', ['status', 'readable', 'writable', 'stop'], []],
    ['job', ['status', 'run', 'stop'], ['writable']],
    [
        'table',
        ['upsert', 'update', 'delete', 'readable', 'writable'],
        ['status'],
    ],
    ['memo', ['set', 'patch', 'refresh', 'invalidate', 'readable'], ['url']],
]

/** 16.117 — the kind of source `value`'s type is, or `undefined` for a function or a plain value. */
async function sourceKindOf(
    checker: Checker,
    value: Node | undefined,
): Promise<SourceKind | undefined> {
    if (value === undefined) return undefined
    const type = await checker.getTypeAtLocation(value)
    if (type === undefined) return undefined
    for (const [kind, has, lacks] of KIND_MEMBERS) {
        let matches = true
        for (const name of has)
            if ((await checker.getPropertyOfType(type, name)) === undefined) {
                matches = false
                break
            }
        if (!matches) continue
        for (const name of lacks)
            if ((await checker.getPropertyOfType(type, name)) !== undefined) {
                matches = false
                break
            }
        if (matches) return kind
    }
    return undefined
}

/**
 * 16.111, 16.112, 16.117 — the verbs an `rpc` answers, its call's first, and the members its copy
 * writes by: the `methods` its options write as a literal, or the ones its value answers by — a
 * function, a plain value and a memo `GET`, any other source `GET` and each verb its members write by. A memo's writes
 * are mounted where its options say `global: true` as written: a request's memo answers `GET` alone.
 */
async function declaredMethods(
    checker: Checker,
    call: CallExpression,
    pinned: Method | undefined,
): Promise<{
    methods: Method[]
    faces: Record<string, Method> | undefined
    held: boolean
    stream: boolean
}> {
    const value = call.arguments[0]
    const kind = await sourceKindOf(checker, value)
    const type =
        value === undefined ? undefined : await checker.getTypeAtLocation(value)
    const called =
        kind === undefined &&
        type !== undefined &&
        (await checker.getSignaturesOfType(type, SignatureKind.Call)).length > 0
    const members: Record<string, Method> = called
        ? {}
        : kind === 'memo' && !(await declaresGlobal(checker, value))
          ? {}
          : { ...SOURCE_MEMBERS[kind ?? 'value'].members }
    const able: Method[] = ['GET']
    for (const member in members) {
        const verb = members[member] as Method
        if (!able.includes(verb)) able.push(verb)
    }
    const options = inlineOptions(call)
    const written =
        options === undefined || pinned !== undefined
            ? undefined
            : optionNamed(options, 'methods')
    // 16.111 — with no `methods`, a value and a memo answer their read alone. Options the build cannot
    // read — built elsewhere, or spread — may name any verb the value can answer by, so its copy keeps
    // every member.
    const unread =
        call.arguments[1] !== undefined &&
        (options === undefined ||
            (written === undefined &&
                options.properties.some(isSpreadAssignment)))
    let methods: Method[] =
        pinned !== undefined
            ? [pinned]
            : written === undefined &&
                !unread &&
                !SOURCE_MEMBERS[kind ?? 'value'].written
              ? ['GET']
              : able
    if (written !== undefined && isArrayLiteralExpression(written)) {
        const named: Method[] = []
        for (const element of written.elements)
            if (isStringLiteral(element)) named.push(element.text as Method)
        if (named.length === written.elements.length && named.length > 0)
            methods =
                named.includes('GET') && named[0] !== 'GET'
                    ? ['GET', ...named.filter((verb) => verb !== 'GET')]
                    : named
    }
    const faces: Record<string, Method> = {}
    for (const member in members)
        if (methods.includes(members[member] as Method))
            faces[member] = members[member] as Method
    return {
        methods,
        faces:
            kind === undefined || Object.keys(faces).length === 0
                ? undefined
                : faces,
        held: kind === 'memo',
        stream: kind === 'ledger',
    }
}

/** Whether the memo `value` names is declared with `global: true` written as a literal. */
async function declaresGlobal(
    checker: Checker,
    value: Node | undefined,
): Promise<boolean> {
    const built = await declarationOf(checker, value)
    if (built === undefined || !isCallExpression(built)) return false
    const options = await optionsOf(checker, built)
    if (options === undefined) return false
    const global = optionNamed(options, 'global')
    return global?.kind === SyntaxKind.TrueKeyword
}

/**
 * 20.24 — an option abide renamed, written in a handler call's inline options, refused naming what
 * took its place: the runtime reads no such option, so the handler would be built as though it were
 * not written.
 */
function refuseRenamedOptions(
    call: Node & { arguments?: readonly Node[] | undefined },
): void {
    const options = inlineOptions(call)
    if (options === undefined) return
    for (const [name, now] of Object.entries(RENAMED.rpcOptions))
        if (optionNamed(options, name) !== undefined)
            throw new Error(
                `abide: \`${name}\` is no option of \`rpc\` any more: it is ${now}. RULEBOOK 20.24.`,
            )
}

/**
 * The option `name` a handler call's inline options write as a string literal, or `undefined`.
 *
 * What the build can read without running the handler, as `declaredFor` reads `publish`: 16.113's
 * `address`, and the `description` the shell lists from the table the build wrote. One built at
 * run time still reaches OpenAPI and MCP off the handler itself, and is not in the table.
 */
function literalOption(
    call: Node & { arguments?: readonly Node[] | undefined },
    name: string,
): string | undefined {
    const options = inlineOptions(call)
    if (options === undefined) return undefined
    const option = optionNamed(options, name)
    return option !== undefined &&
        (isStringLiteral(option) || isNoSubstitutionTemplateLiteral(option))
        ? option.text
        : undefined
}

/**
 * The rung each entry of a handler call's inline `middleware` names, or `null` where its options are
 * not an object written inline.
 *
 * 38.135 — AS WRITTEN, which is what the build can read without running it: an entry is named by
 * the function it calls or the name it refers to, a spread by what it spreads, and an inline function
 * `<inline>`. A value that is not an array is read as one entry, so `middleware: homeAccess(…)` names
 * `homeAccess`.
 */
function rungsNamed(
    call: Node & { arguments?: readonly Node[] | undefined },
): string[] | null {
    const options = call.arguments?.[1]
    if (options === undefined) return []
    if (!isObjectLiteralExpression(options)) return null
    const written = optionNamed(options, 'middleware')
    // A spread may carry rungs the build cannot read.
    if (written === undefined)
        return options.properties.some(isSpreadAssignment) ? null : []
    const entries = isArrayLiteralExpression(written)
        ? written.elements
        : [written]
    const names: string[] = []
    for (const entry of entries)
        names.push(rungName(isSpreadElement(entry) ? entry.expression : entry))
    return names
}

function rungName(entry: Node): string {
    const named = isCallExpression(entry) ? entry.expression : entry
    return isIdentifier(named) || isPropertyAccessExpression(named)
        ? named.getText()
        : '<inline>'
}

/**
 * What a handler call's inline `publish` declares for `surface`, or `undefined` where it does not.
 *
 * 38.62 — written on the declaration, which is what the build can read without running it:
 * `cli: false` keeps it off the
 * shell's listing, which reads the table the build wrote (38.7); and an explicit `true` overrides
 * 16.37's default. An options object built elsewhere, or a value that is not a literal, is not read.
 */
function declaredFor(
    call: Node & { arguments?: readonly Node[] | undefined },
    surface: 'cli' | 'mcp',
): boolean | undefined {
    const options = inlineOptions(call)
    if (options === undefined) return undefined
    const publish = optionNamed(options, 'publish')
    if (publish === undefined || !isObjectLiteralExpression(publish))
        return undefined
    const kind = optionNamed(publish, surface)?.kind
    return kind === SyntaxKind.FalseKeyword
        ? false
        : kind === SyntaxKind.TrueKeyword
          ? true
          : undefined
}

/**
 * What a handler's value is, as its `Rpc` hands it back: the `Reactive` its call returns, read.
 *
 * `Kept<Awaited<…>>` has already adopted a `Reactive` returned whole (11.12), so what is left of
 * one here is nested.
 */
async function valueOfRpc(
    checker: Checker,
    rpc: Type,
): Promise<Type | undefined> {
    const returned = await callReturnOf(checker, rpc)
    if (returned === undefined) return undefined
    // 16.3 — the value a call's answer carries, typed on its `CALL_ENTRY` member.
    for (const member of await checker.getPropertiesOfType(returned)) {
        if (!member.name.startsWith('__@CALL_ENTRY@')) continue
        const typed = await checker.getTypeOfSymbol(member)
        const carried =
            typed === undefined
                ? undefined
                : await checker.getNonNullableType(typed)
        const value =
            carried === undefined
                ? undefined
                : await checker.getPropertyOfType(carried, 'value')
        return value === undefined ? undefined : checker.getTypeOfSymbol(value)
    }
    return undefined
}

/**
 * The path to the first thing in a handler's value the wire would not carry as it is, or `undefined`:
 * a `Reactive` nested below its top level (16.39), or an array or tuple item that may be `undefined`
 * (16.105).
 *
 * `.name` for a member, `[]` for an array's items and `[n]` for a tuple's. A callable that is not
 * a `Reactive` is not walked — it cannot be JSON, and a lib type's methods are most of what it is —
 * and nor is anything deeper than `argsSchemaOf`'s depth, for its reason. `reactive` is `undefined`
 * where the app reaches no `Reactive`, and none is looked for.
 */
async function unwiredIn(
    checker: Checker,
    reactive: CheckedSymbol | undefined,
    type: Type | undefined,
    path: string,
    walk: Walk<Set<number>>,
): Promise<{ at: string; reactive: boolean } | undefined> {
    if (type === undefined || walk.depth >= DEEPEST) return undefined
    if (type.flags & TypeFlags.Union) {
        for (const member of await unionMembers(type)) {
            const found = await unwiredIn(checker, reactive, member, path, walk)
            if (found !== undefined) return found
        }
        return undefined
    }
    if (!(type.flags & (TypeFlags.Object | TypeFlags.Intersection)))
        return undefined
    if (
        walk.depth > 0 &&
        reactive !== undefined &&
        (await isReactiveMember(checker, reactive, type, false))
    )
        return { at: path, reactive: true }
    if (walk.seen.has(type.id)) return undefined
    walk.seen.add(type.id)
    const inner: Walk<Set<number>> = { seen: walk.seen, depth: walk.depth + 1 }
    const [array, tuple, calls] = await Promise.all([
        checker.isArrayType(type),
        checker.isTupleType(type),
        checker.getSignaturesOfType(type, SignatureKind.Call),
    ])
    if (array || tuple) {
        const items = await checker.getTypeArguments(type as TypeReference)
        for (let at = 0; at < items.length; at += 1) {
            const item = items[at] as Type
            const itemPath = `${path}${array ? '[]' : `[${at}]`}`
            // 16.105 — JSON writes an `undefined` item as `null`.
            if (await holdsUndefined(item))
                return { at: itemPath, reactive: false }
            const found = await unwiredIn(
                checker,
                reactive,
                item,
                itemPath,
                inner,
            )
            if (found !== undefined) return found
        }
        return undefined
    }
    if (calls.length > 0) return undefined
    const members = await checker.getPropertiesOfType(type)
    const types = await checker.getTypeOfSymbol(members)
    for (let at = 0; at < members.length; at += 1) {
        const found = await unwiredIn(
            checker,
            reactive,
            types[at],
            `${path}.${(members[at] as CheckedSymbol).name}`,
            inner,
        )
        if (found !== undefined) return found
    }
    return undefined
}
