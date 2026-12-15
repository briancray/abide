import { SERVER_RUNTIME_SPECIFIER } from '#shared/SPECIFIERS.ts'

import { BRIDGE_REPLY } from './BRIDGE_REPLY.ts'

// 38.245-38.250 — WHAT A `.swift` IMPORT IS, read off the compiler's own account of the package: the
// symbol graph `swift build` writes beside each module lists every public function with its exact
// types, the file it is declared in, and every conformance, so no Swift is parsed here. From it come
// three texts — the Swift the bridge library compiles, and per file the module an import loads and
// the declaration `abide check` types it by.
//
// EVERY VALUE CROSSES AS JSON, one array of arguments in and one value out, so one C entry point
// (`abide_swift_call`) serves every function and the Swift side decodes with `Codable` alone. The one
// exception is `Data` as a parameter or a result itself, which crosses as its bytes: a parameter's
// follow the arguments' JSON, which holds where they lie in its place (`swiftCall`), and a result's,
// or a stream element's, are the answer. A `Data` anywhere else — optional, in an array, a dictionary
// or a struct's field — is base64 in the JSON, as `Codable` writes it by default, and the module says
// where it lies (`Shape`) so the JS side turns it to and from a `Uint8Array`.
//
// 38.252, 38.253 — A SEQUENCE IS PULLED: a function answering an `AsyncStream`, an `AsyncThrowingStream`
// or a `some` / `any` `AsyncSequence` is a `ReadableStream`, and the Swift side asks its sequence for the
// next element only once the reader has asked for one (`abide_swift_pull`), so a producer runs no
// further ahead than the stream's queue.

/** A fragment of a declaration, as the symbol graph spells it. */
type Fragment = {
    kind: string
    spelling: string
    preciseIdentifier?: string | undefined
}

/** The parts of a symbol graph read here. */
export type SymbolGraph = {
    module: { name: string }
    symbols: {
        kind: { identifier: string }
        identifier: { precise: string }
        pathComponents: string[]
        location?: { uri: string } | undefined
        declarationFragments?: Fragment[] | undefined
        swiftGenerics?: unknown
        functionSignature?:
            | {
                  parameters?:
                      | {
                            name: string
                            internalName?: string | undefined
                            declarationFragments: Fragment[]
                        }[]
                      | undefined
                  returns?: Fragment[] | undefined
              }
            | undefined
    }[]
    relationships: { kind: string; source: string; target: string }[]
}

/** What an import of one `.swift` file is: its module, its declaration, and its refusal if any. */
export type SwiftFile = {
    module: string
    declaration: string
    refusal: string | undefined
}

/** What `swiftLibraries` writes beside the build, by file path below `src/native/lib`. */
export type SwiftManifest = { files: Record<string, SwiftFile> }

/**
 * A type a value of crosses as: its TypeScript, its Swift, whether it is bytes, whether it is a
 * stream — whose Swift is then its element's — and, as a JS expression, the `Shape` its base64
 * `Data` lie in, if any.
 */
type Crossing = {
    ts: string
    swift: string
    bytes: boolean
    stream: boolean
    shape: string | undefined
}

/**
 * What one file's types reach: their declarations, the shapes of those holding `Data`, and why each
 * struct that does not cross does not.
 */
type Reached = {
    types: Map<string, string>
    shapes: Map<string, { shape: string; assigned: string[] }>
    refused: Map<string, string>
}

const NUMBERS = new Set([
    'Int',
    'Int8',
    'Int16',
    'Int32',
    'Int64',
    'UInt',
    'UInt8',
    'UInt16',
    'UInt32',
    'UInt64',
    'Double',
    'Float',
])
const DATA = 's:10Foundation4DataV'
const ENCODABLE = 's:SE'
const DECODABLE = 's:Se'
const ASYNC_STREAM = 's:ScS'
const ASYNC_THROWING_STREAM = 's:Scs'
const ASYNC_SEQUENCE = 's:Sci'
const MAIN_ACTOR = 's:ScM'
const GLOBAL_ACTOR = 's:12_Concurrency11GlobalActorP'

/** The Swift the bridge holds before any function is known: the helpers and an empty dispatch. */
export const EMPTY_BRIDGE = bridgeSwift([], [])

/**
 * The bridge's Swift and each file's module and declaration, from the symbol graphs of `modules`,
 * whose files lie under `native` (a real path).
 */
export function swiftBridge(
    graphs: SymbolGraph[],
    modules: Set<string>,
    native: string,
): { swift: string; manifest: SwiftManifest } {
    const structs = codableStructs(graphs)
    const actors = globalActors(graphs)
    const cases: string[] = []
    const imported = new Set<string>()
    const byFile = new Map<
        string,
        {
            functions: string[]
            declarations: string[]
            reached: Reached
            refusals: string[]
            names: Set<string>
        }
    >()
    for (const graph of graphs) {
        const module = graph.module.name
        if (!modules.has(module)) continue
        for (const symbol of graph.symbols) {
            if (
                symbol.kind.identifier !== 'swift.func' ||
                symbol.pathComponents.length !== 1 ||
                symbol.location === undefined
            )
                continue
            const path = Bun.fileURLToPath(symbol.location.uri)
            if (!path.startsWith(`${native}/`)) continue
            const file = path.slice(native.length + 1)
            let entry = byFile.get(file)
            if (entry === undefined) {
                entry = {
                    functions: [],
                    declarations: [],
                    reached: {
                        types: new Map(),
                        shapes: new Map(),
                        refused: new Map(),
                    },
                    refusals: [],
                    names: new Set(),
                }
                byFile.set(file, entry)
            }
            const title = symbol.pathComponents[0] as string
            const name = title.slice(0, title.indexOf('('))
            if (entry.names.has(name)) {
                entry.refusals.push(
                    `${file} declares more than one public function named ${name}, and an import names each once.`,
                )
                continue
            }
            entry.names.add(name)
            const keywords = new Set<string>()
            // 38.257 — an attribute naming a global actor, which the function is isolated to.
            let isolated = false
            for (const fragment of symbol.declarationFragments ?? []) {
                if (fragment.kind === 'keyword') keywords.add(fragment.spelling)
                else if (
                    fragment.kind === 'attribute' &&
                    fragment.preciseIdentifier !== undefined &&
                    actors.has(fragment.preciseIdentifier)
                )
                    isolated = true
            }
            const refused = (why: string) =>
                entry.refusals.push(
                    `${file}: the public function ${title} ${why}, which no import crosses.`,
                )
            if (symbol.swiftGenerics !== undefined) {
                refused('is generic')
                continue
            }
            const parameters: { name: string; crossing: Crossing }[] = []
            let failed: string | undefined
            for (const parameter of symbol.functionSignature?.parameters ??
                []) {
                const crossing = crossingOf(
                    afterColon(parameter.declarationFragments),
                    structs,
                    entry.reached,
                )
                if (typeof crossing === 'string') {
                    failed = `takes ${crossing}`
                    break
                }
                parameters.push({
                    name: parameter.internalName ?? parameter.name,
                    crossing,
                })
            }
            const returned = symbol.functionSignature?.returns ?? []
            const spelled = returned
                .map((fragment) => fragment.spelling)
                .join('')
            const nothing =
                spelled === '' || spelled === '()' || spelled === 'Void'
            let result: Crossing | undefined
            if (failed === undefined && !nothing) {
                const crossing = crossingOf(
                    returned,
                    structs,
                    entry.reached,
                    'result',
                )
                if (typeof crossing === 'string') failed = `answers ${crossing}`
                else result = crossing
            }
            if (failed !== undefined) {
                refused(failed)
                continue
            }
            const key = `${module}.${title}`
            imported.add(module)
            cases.push(
                bridgeCase(
                    key,
                    module,
                    title,
                    parameters,
                    result,
                    // 38.257 — an isolated function is awaited as an async one is, which hops to
                    // its actor from the task it is called in.
                    keywords.has('async') || isolated,
                    keywords.has('throws') || keywords.has('rethrows'),
                ),
            )
            const list = parameters
                .map(({ name, crossing }) => `${name}: ${crossing.ts}`)
                .join(', ')
            const resultType = result?.ts ?? 'undefined'
            entry.declarations.push(
                `export declare function ${name}(${list}): ${result?.stream === true ? resultType : `Promise<${resultType}>`}`,
            )
            const values = parameters
                .map((parameter) => parameter.name)
                .join(', ')
            // `Data` itself crosses as its bytes, any other as base64 where its shape says.
            const decoding =
                result === undefined
                    ? "'json'"
                    : result.bytes && result.swift === 'Data'
                      ? "'bytes'"
                      : (result.shape ?? "'json'")
            // A parameter that is `Data` itself, or its optional, crosses as its bytes (`swiftCall`).
            const sent = parameters.map(({ crossing }) =>
                crossing.bytes ? undefined : crossing.shape,
            )
            const shapes = sent.some((shape) => shape !== undefined)
                ? `, [${sent.map((shape) => shape ?? 'undefined').join(', ')}]`
                : ''
            entry.functions.push(
                `export const ${name} = (${values}) => ${result?.stream === true ? '__swiftStream' : '__swiftCall'}(${JSON.stringify(key)}, [${values}], ${decoding}${shapes})`,
            )
        }
    }
    const files: Record<string, SwiftFile> = {}
    for (const [file, entry] of byFile) {
        const types = [...entry.reached.types.values()].filter(
            (type) => type !== '',
        )
        // Every shape declared before any is filled, since a struct's may name another's.
        const shapes: string[] = []
        for (const { shape } of entry.reached.shapes.values())
            shapes.push(`const ${shape} = {}`)
        for (const { assigned } of entry.reached.shapes.values())
            shapes.push(...assigned)
        files[file] = {
            module: `import { swiftCall as __swiftCall, swiftStream as __swiftStream } from '${SERVER_RUNTIME_SPECIFIER}'\n${[...shapes, ...entry.functions].join('\n')}\n`,
            declaration: `${[...types, ...entry.declarations].join('\n')}\nexport {}\n`,
            refusal:
                entry.refusals.length === 0
                    ? undefined
                    : entry.refusals.join('\n'),
        }
    }
    return {
        swift: bridgeSwift([...imported].sort(), cases),
        manifest: { files },
    }
}

/** A type's fragments after the parameter name and its colon. */
function afterColon(fragments: Fragment[]): Fragment[] {
    for (let index = 0; index < fragments.length; index++) {
        const fragment = fragments[index] as Fragment
        const colon = fragment.spelling.indexOf(':')
        if (fragment.kind === 'text' && colon !== -1)
            return [
                { kind: 'text', spelling: fragment.spelling.slice(colon + 1) },
                ...fragments.slice(index + 1),
            ]
    }
    return fragments
}

/** `MainActor`, and every global actor the graphs declare, by its precise identifier. */
function globalActors(graphs: SymbolGraph[]): Set<string> {
    const actors = new Set([MAIN_ACTOR])
    for (const graph of graphs)
        for (const relation of graph.relationships)
            if (
                relation.kind === 'conformsTo' &&
                relation.target === GLOBAL_ACTOR
            )
                actors.add(relation.source)
    return actors
}

/** Every public struct conforming to both halves of `Codable`, by its precise identifier. */
function codableStructs(graphs: SymbolGraph[]) {
    const encodable = new Set<string>()
    const decodable = new Set<string>()
    const members = new Map<string, string[]>()
    const symbols = new Map<string, SymbolGraph['symbols'][number]>()
    for (const graph of graphs) {
        for (const symbol of graph.symbols)
            symbols.set(symbol.identifier.precise, symbol)
        for (const relation of graph.relationships) {
            if (relation.kind === 'conformsTo') {
                if (relation.target === ENCODABLE)
                    encodable.add(relation.source)
                if (relation.target === DECODABLE)
                    decodable.add(relation.source)
            } else if (relation.kind === 'memberOf') {
                const list = members.get(relation.target) ?? []
                list.push(relation.source)
                members.set(relation.target, list)
            }
        }
    }
    const structs = new Map<
        string,
        { name: string; fields: { name: string; type: Fragment[] }[] }
    >()
    for (const [precise, symbol] of symbols) {
        if (
            symbol.kind.identifier !== 'swift.struct' ||
            !encodable.has(precise) ||
            !decodable.has(precise)
        )
            continue
        const fields: { name: string; type: Fragment[] }[] = []
        for (const member of members.get(precise) ?? []) {
            const property = symbols.get(member)
            const fragments = property?.declarationFragments
            if (
                property?.kind.identifier !== 'swift.property' ||
                fragments === undefined ||
                fragments.some((fragment) => fragment.spelling.includes('{'))
            )
                continue
            fields.push({
                name: property.pathComponents.at(-1) as string,
                type: afterColon(
                    fragments.slice(
                        fragments.findIndex(
                            (fragment) => fragment.kind === 'identifier',
                        ),
                    ),
                ),
            })
        }
        structs.set(precise, {
            name: symbol.pathComponents.join('.'),
            fields,
        })
    }
    return structs
}

/** The crossing of a type that is neither bytes nor a stream. */
function plain(ts: string, swift: string, shape?: string): Crossing {
    return { ts, swift, bytes: false, stream: false, shape }
}

/** Whether a `Data` lies anywhere in the struct `precise`, through its fields' types. */
function holdsData(
    precise: string,
    structs: ReturnType<typeof codableStructs>,
    seen = new Set<string>(),
): boolean {
    seen.add(precise)
    for (const field of structs.get(precise)?.fields ?? [])
        for (const fragment of field.type) {
            const reached = fragment.preciseIdentifier
            if (reached === DATA) return true
            if (
                reached !== undefined &&
                !seen.has(reached) &&
                structs.has(reached) &&
                holdsData(reached, structs, seen)
            )
                return true
        }
    return false
}

/**
 * The crossing of the type `fragments` spell in `place`, or the type as written where none crosses
 * — a struct's field that does not cross named after it. `Data` crosses as its bytes only as a
 * parameter, a result or a stream's element, and a stream only as a result. `reached` gains a
 * declaration for every struct reached, and a shape for every one holding `Data`.
 */
function crossingOf(
    fragments: Fragment[],
    structs: ReturnType<typeof codableStructs>,
    reached: Reached,
    place: 'parameter' | 'result' | 'nested' = 'parameter',
): Crossing | string {
    const types = reached.types
    type Token = { text: string; precise: string | undefined }
    const tokens: Token[] = []
    for (const fragment of fragments) {
        if (fragment.kind === 'typeIdentifier')
            tokens.push({
                text: fragment.spelling,
                precise: fragment.preciseIdentifier,
            })
        else if (fragment.kind === 'text') {
            // A word whole — `any` — and any other mark on its own.
            for (const [text] of fragment.spelling.matchAll(/\w+|\S/g))
                tokens.push({ text, precise: undefined })
        } else tokens.push({ text: fragment.spelling, precise: undefined })
    }
    const written = fragments
        .map((fragment) => fragment.spelling)
        .join('')
        .trim()
    let at = 0
    // The field of a struct reached that crosses as nothing, named in place of the type as written.
    let field: string | undefined
    const parse = (top: boolean): Crossing | undefined => {
        let token = tokens[at++]
        // `some` and `any` cross only before `AsyncSequence`, whose element and failure are spelled.
        const opaque = token?.text === 'some' || token?.text === 'any'
        if (opaque) token = tokens[at++]
        if (token === undefined) return undefined
        if (opaque !== (token.precise === ASYNC_SEQUENCE)) return undefined
        let crossing: Crossing | undefined
        if (token.text === '[') {
            const element = parse(false)
            if (element === undefined) return undefined
            if (tokens[at]?.text === ':') {
                at++
                const value = parse(false)
                if (
                    value === undefined ||
                    element.ts !== 'string' ||
                    tokens[at++]?.text !== ']'
                )
                    return undefined
                crossing = plain(
                    `Record<string, ${value.ts}>`,
                    `[String: ${value.swift}]`,
                    value.shape === undefined
                        ? undefined
                        : `{ '*': ${value.shape} }`,
                )
            } else {
                if (tokens[at++]?.text !== ']') return undefined
                crossing = plain(
                    `(${element.ts})[]`,
                    `[${element.swift}]`,
                    element.shape === undefined
                        ? undefined
                        : `[${element.shape}]`,
                )
            }
        } else if (
            token.precise === ASYNC_STREAM ||
            token.precise === ASYNC_THROWING_STREAM ||
            token.precise === ASYNC_SEQUENCE
        ) {
            if (!top || place !== 'result' || tokens[at++]?.text !== '<')
                return undefined
            // The element is a parameter's or a result's peer — `Data` crosses as itself — and
            // never a stream of its own.
            place = 'parameter'
            const element = parse(true)
            if (element === undefined) return undefined
            // The failure type, whichever: a failure crosses as its description.
            if (token.precise !== ASYNC_STREAM) {
                if (tokens[at++]?.text !== ',') return undefined
                while (at < tokens.length && tokens[at]?.text !== '>') at++
            }
            if (tokens[at++]?.text !== '>') return undefined
            return {
                ...element,
                ts: `ReadableStream<${element.ts}>`,
                stream: true,
            }
        } else if (token.precise !== undefined) {
            if (tokens[at]?.text === '<') return undefined
            if (token.precise.startsWith('s:') && NUMBERS.has(token.text))
                crossing = plain('number', token.text)
            else if (token.precise === 's:SS')
                crossing = plain('string', 'String')
            else if (token.precise === 's:Sb')
                crossing = plain('boolean', 'Bool')
            else if (token.precise === DATA)
                // Its optional is base64 in the JSON, where `nil` can be.
                crossing = {
                    ts: 'Uint8Array',
                    swift: 'Data',
                    bytes: top,
                    stream: false,
                    shape: '1',
                }
            else {
                const struct = structs.get(token.precise)
                if (struct === undefined) return undefined
                const refused = reached.refused.get(token.precise)
                if (refused !== undefined) {
                    field = refused
                    return undefined
                }
                const named = struct.name.replaceAll('.', '_')
                // Named by the symbol, which two structs of one name do not share, and declared
                // before its fields are walked, so a struct reaching itself names it.
                const shape = holdsData(token.precise, structs)
                    ? `__shape_${token.precise.replace(/\W/g, '_')}`
                    : undefined
                if (!types.has(token.precise)) {
                    // What this walk declares from here on, rolled back where it fails.
                    const from = types.size
                    types.set(token.precise, '')
                    const assigned: string[] = []
                    if (shape !== undefined)
                        reached.shapes.set(token.precise, { shape, assigned })
                    const fields: string[] = []
                    for (const each of struct.fields) {
                        const crossed = crossingOf(
                            each.type,
                            structs,
                            reached,
                            'nested',
                        )
                        if (typeof crossed === 'string') {
                            field = `${struct.name}.${each.name} is ${crossed}`
                            reached.refused.set(token.precise, field)
                            // A struct finished inside this walk may have read this one as
                            // crossing, being in progress then, so each is walked again.
                            for (const undone of [...types.keys()].slice(
                                from,
                            )) {
                                types.delete(undone)
                                reached.shapes.delete(undone)
                            }
                            return undefined
                        }
                        const optional = crossed.swift.endsWith('?')
                        fields.push(
                            `${each.name}${optional ? '?' : ''}: ${crossed.ts}`,
                        )
                        if (shape !== undefined && crossed.shape !== undefined)
                            assigned.push(
                                `${shape}[${JSON.stringify(each.name)}] = ${crossed.shape}`,
                            )
                    }
                    types.set(
                        token.precise,
                        `export type ${named} = { ${fields.join('; ')} }`,
                    )
                }
                crossing = plain(named, struct.name, shape)
            }
        } else return undefined
        // A JSON `null` is read back as `undefined` (`swiftCall`), so an optional is one.
        while (tokens[at]?.text === '?') {
            at++
            crossing = {
                ...crossing,
                ts: `${crossing.ts} | undefined`,
                swift: `${crossing.swift}?`,
            }
        }
        return crossing
    }
    const crossing = parse(place !== 'nested')
    // A default value is the function's own, and the import passes every argument.
    if (
        crossing === undefined ||
        (at < tokens.length && tokens[at]?.text !== '=')
    )
        return field === undefined
            ? written
            : `${written}, whose field ${field}`
    return crossing
}

/** One `case` of the bridge's dispatch: decode the arguments, call, encode what it answers. */
function bridgeCase(
    key: string,
    module: string,
    title: string,
    parameters: { name: string; crossing: Crossing }[],
    result: Crossing | undefined,
    awaited: boolean,
    throwing: boolean,
): string {
    const labels = title
        .slice(title.indexOf('(') + 1, -1)
        .split(':')
        .slice(0, -1)
    const fields = parameters
        .map(
            (parameter, index) =>
                `            let v${index}: ${parameter.crossing.swift}`,
        )
        .join('\n')
    // A `Data` parameter is read as where its bytes lie, its optional as that or `nil`.
    const decodes = parameters
        .map(({ crossing }, index) =>
            !crossing.bytes
                ? `                v${index} = try values.decode((${crossing.swift}).self)`
                : crossing.swift === 'Data'
                  ? `                v${index} = try abideBytes(decoder, values.decode([Int].self))`
                  : `                v${index} = try values.decodeIfPresent([Int].self).map { try abideBytes(decoder, $0) }`,
        )
        .join('\n')
    const call = `${throwing ? 'try ' : ''}${awaited ? 'await ' : ''}${module}.${title.slice(0, title.indexOf('('))}(${labels
        .map((label, index) =>
            label === '_'
                ? `arguments.v${index}`
                : `${label}: arguments.v${index}`,
        )
        .join(', ')})`
    const raw = result?.swift === 'Data'
    const decoded =
        'let arguments = try abideDecoder(bytes).decode(Arguments.self, from: input)'
    let answer: string
    if (result?.stream === true)
        answer = `abideStream(id, done) { stream in
            ${decoded}
            try await abideDrain(${call}, ${raw}, stream, id, done)
        }`
    else
        answer = `${awaited ? 'abideAnswerLater' : 'abideAnswer'}(id, done) {
            ${decoded}
            ${result === undefined ? `${call}\n            return abideNothing` : raw ? `return ${call}` : `return try JSONEncoder().encode(${call})`}
        }`
    return `    case ${JSON.stringify(key)}:
        struct Arguments: Decodable {
${fields}
            init(from decoder: Decoder) throws {
                var values = try decoder.unkeyedContainer()
${decodes}
            }
        }
        ${answer}`
}

/**
 * The bridge library's Swift: the modules it imports, the helpers, and `abide_swift_call`.
 *
 * 38.247 — NOTHING RUNS ON THE CALLER'S THREAD: a function is called on a global queue, an `async`
 * one and a stream in a detached task, and every answer goes back through `done`, a thread-safe
 * callback bun runs on its own thread, as one of `BRIDGE_REPLY`'s kinds — read as the import's module
 * says its result is (`Decoding`). The bytes handed to `done` are
 * the caller's to free (`abide_swift_free`).
 */
function bridgeSwift(modules: string[], cases: string[]): string {
    return `// Written by abide from the symbol graphs of the app's Swift package. Not to be edited.
import Foundation
${modules.map((module) => `import ${module}`).join('\n')}

public typealias AbideDone = @convention(c) (Int, UnsafeMutablePointer<UInt8>?, Int, Int32) -> Void

let abideNothing = Data("null".utf8)

func abideReply(_ id: Int, _ done: AbideDone, _ data: Data, _ kind: Int32) {
    let buffer = UnsafeMutablePointer<UInt8>.allocate(capacity: max(data.count, 1))
    data.copyBytes(to: buffer, count: data.count)
    done(id, buffer, data.count, kind)
}

let abideBytesKey = CodingUserInfoKey(rawValue: "abideBytes")!

/// A decoder of the arguments' JSON, carrying the bytes their \`Data\` lie in.
func abideDecoder(_ bytes: Data) -> JSONDecoder {
    let decoder = JSONDecoder()
    decoder.userInfo[abideBytesKey] = bytes
    return decoder
}

/// The \`Data\` a parameter crosses as: \`range\`, its start and end in the bytes after the JSON.
func abideBytes(_ decoder: Decoder, _ range: [Int]) throws -> Data {
    guard let bytes = decoder.userInfo[abideBytesKey] as? Data, range.count == 2, 0 <= range[0], range[0] <= range[1], range[1] <= bytes.count else {
        throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath, debugDescription: "no bytes at \\(range)"))
    }
    return bytes.subdata(in: range[0] ..< range[1])
}

func abideFailure(_ error: Error) -> Data {
    Data(((error as? LocalizedError)?.errorDescription ?? String(describing: error)).utf8)
}

func abideAnswer(_ id: Int, _ done: AbideDone, _ body: @escaping () throws -> Data) {
    DispatchQueue.global().async {
        do { abideReply(id, done, try body(), ${BRIDGE_REPLY.answer}) } catch { abideReply(id, done, abideFailure(error), ${BRIDGE_REPLY.failure}) }
    }
}

func abideAnswerLater(_ id: Int, _ done: AbideDone, _ body: @escaping () async throws -> Data) {
    Task.detached {
        do { abideReply(id, done, try await body(), ${BRIDGE_REPLY.answer}) } catch { abideReply(id, done, abideFailure(error), ${BRIDGE_REPLY.failure}) }
    }
}

/// What a stream's reader has asked for: one element per pull, until it cancels.
final class AbideStream: @unchecked Sendable {
    private let lock = NSLock()
    private var credit = 0
    private var cancelled = false
    private var waiting: CheckedContinuation<Bool, Never>?
    private var task: Task<Void, Never>?

    func attach(_ task: Task<Void, Never>) { lock.lock(); self.task = task; lock.unlock() }

    func pull() {
        lock.lock()
        if let waiting { self.waiting = nil; lock.unlock(); waiting.resume(returning: true); return }
        credit += 1
        lock.unlock()
    }

    func cancel() {
        lock.lock()
        cancelled = true
        let waiting = self.waiting
        self.waiting = nil
        let task = self.task
        lock.unlock()
        task?.cancel()
        waiting?.resume(returning: false)
    }

    /// Waits for the reader to ask for an element: false once it has cancelled.
    func asked() async -> Bool {
        await withCheckedContinuation { continuation in
            lock.lock()
            if cancelled { lock.unlock(); continuation.resume(returning: false) }
            else if credit > 0 { credit -= 1; lock.unlock(); continuation.resume(returning: true) }
            else { waiting = continuation; lock.unlock() }
        }
    }
}

let abideStreamsLock = NSLock()
var abideStreams: [Int: AbideStream] = [:]

func abideStreamOf(_ id: Int) -> AbideStream? {
    abideStreamsLock.lock()
    defer { abideStreamsLock.unlock() }
    return abideStreams[id]
}

func abideStreamSet(_ id: Int, _ stream: AbideStream?) {
    abideStreamsLock.lock()
    abideStreams[id] = stream
    abideStreamsLock.unlock()
}

func abideStream(_ id: Int, _ done: AbideDone, _ body: @escaping (AbideStream) async throws -> Void) {
    let stream = AbideStream()
    abideStreamSet(id, stream)
    stream.attach(Task.detached {
        defer { abideStreamSet(id, nil) }
        do { try await body(stream) } catch { abideReply(id, done, abideFailure(error), ${BRIDGE_REPLY.failure}) }
    })
}

/// The sequence is a parameter, and \`S\` appears in no other, so an \`any AsyncSequence\` is opened
/// here as a \`some\` one is bound. \`raw\` only where the element is \`Data\` itself, never an optional one.
func abideDrain<S: AsyncSequence>(_ sequence: S, _ raw: Bool, _ stream: AbideStream, _ id: Int, _ done: AbideDone) async throws where S.Element: Encodable {
    var iterator = sequence.makeAsyncIterator()
    while await stream.asked() {
        guard let element = try await iterator.next() else {
            abideReply(id, done, Data(), ${BRIDGE_REPLY.end})
            return
        }
        abideReply(id, done, raw ? element as! Data : try JSONEncoder().encode(element), ${BRIDGE_REPLY.answer})
    }
}

/// 38.256 — one pass of the main run loop, which serves the main queue too, where the caller is the
/// main thread: false anywhere else, where the thread that owns the main run loop serves it.
@_cdecl("abide_swift_serve_main")
public func abideSwiftServeMain() -> Bool {
    guard Thread.isMainThread else { return false }
    CFRunLoopRunInMode(.defaultMode, 0, false)
    return true
}

@_cdecl("abide_swift_free")
public func abideSwiftFree(_ pointer: UnsafeMutablePointer<UInt8>?) { pointer?.deallocate() }

@_cdecl("abide_swift_pull")
public func abideSwiftPull(_ id: Int) { abideStreamOf(id)?.pull() }

@_cdecl("abide_swift_cancel")
public func abideSwiftCancel(_ id: Int) { abideStreamOf(id)?.cancel() }

@_cdecl("abide_swift_call")
public func abideSwiftCall(_ id: Int, _ name: UnsafePointer<CChar>, _ pointer: UnsafePointer<UInt8>, _ jsonLength: Int, _ length: Int, _ done: AbideDone) {
    let input = Data(bytes: pointer, count: jsonLength)
    let bytes = Data(bytes: pointer + jsonLength, count: length - jsonLength)
    switch String(cString: name) {
${cases.join('\n')}
    default:
        let missing = String(cString: name)
        abideAnswer(id, done) { throw AbideMissing(name: missing) }
    }
}

struct AbideMissing: LocalizedError {
    let name: String
    var errorDescription: String? { "the Swift library holds no function \\(name): build the app again" }
}
`
}
