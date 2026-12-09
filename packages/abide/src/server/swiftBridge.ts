import { SERVER_RUNTIME_SPECIFIER } from '#shared/SPECIFIERS.ts'

// 38.242-38.247 — WHAT A `.swift` IMPORT IS, read off the compiler's own account of the package: the
// symbol graph `swift build` writes beside each module lists every public function with its exact
// types, the file it is declared in, and every conformance, so no Swift is parsed here. From it come
// three texts — the Swift the bridge library compiles, and per file the module an import loads and
// the declaration `abide check` types it by.
//
// EVERY VALUE CROSSES AS JSON, one array of arguments in and one value out, so one C entry point
// (`abide_swift_call`) serves every function and the Swift side decodes with `Codable` alone. The one
// exception is `Data` as a parameter or a result itself, which JSON carries as base64 and the module
// turns to and from a `Uint8Array`.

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

/** What `swiftLibraries` writes beside the build, by file path below `src/native`. */
export type SwiftManifest = { files: Record<string, SwiftFile> }

/** A type a value of crosses as: its TypeScript, its Swift, and whether it is bytes. */
type Crossing = { ts: string; swift: string; bytes: boolean }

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
    const cases: string[] = []
    const imported = new Set<string>()
    const byFile = new Map<
        string,
        {
            functions: string[]
            declarations: string[]
            types: Map<string, string>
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
                    types: new Map(),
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
            const keywords = new Set(
                (symbol.declarationFragments ?? [])
                    .filter((fragment) => fragment.kind === 'keyword')
                    .map((fragment) => fragment.spelling),
            )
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
                    entry.types,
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
            const nothing =
                returned.length === 0 ||
                returned.map((fragment) => fragment.spelling).join('') ===
                    '()' ||
                returned.map((fragment) => fragment.spelling).join('') ===
                    'Void'
            let result: Crossing | undefined
            if (failed === undefined && !nothing) {
                const crossing = crossingOf(returned, structs, entry.types)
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
                    keywords.has('async'),
                    keywords.has('throws') || keywords.has('rethrows'),
                ),
            )
            const list = parameters
                .map(({ name, crossing }) => `${name}: ${crossing.ts}`)
                .join(', ')
            const resultType = result?.ts ?? 'undefined'
            entry.declarations.push(
                `export declare function ${name}(${list}): Promise<${resultType}>`,
            )
            const values = parameters
                .map(({ name, crossing }) =>
                    crossing.bytes ? `${name}.toBase64()` : name,
                )
                .join(', ')
            entry.functions.push(
                `export const ${name} = (${parameters.map((parameter) => parameter.name).join(', ')}) => __swiftCall(${JSON.stringify(key)}, [${values}], ${result?.bytes === true})`,
            )
        }
    }
    const files: Record<string, SwiftFile> = {}
    for (const [file, entry] of byFile) {
        const types = [...entry.types.values()].filter((type) => type !== '')
        files[file] = {
            module: `import { swiftCall as __swiftCall } from '${SERVER_RUNTIME_SPECIFIER}'\n${entry.functions.join('\n')}\n`,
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

/** Every public struct conforming to both halves of `Codable`, by its precise identifier. */
function codableStructs(
    graphs: SymbolGraph[],
): Map<string, { name: string; properties: Fragment[][]; names: string[] }> {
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
        { name: string; properties: Fragment[][]; names: string[] }
    >()
    for (const [precise, symbol] of symbols) {
        if (
            symbol.kind.identifier !== 'swift.struct' ||
            !encodable.has(precise) ||
            !decodable.has(precise)
        )
            continue
        const properties: Fragment[][] = []
        const names: string[] = []
        for (const member of members.get(precise) ?? []) {
            const property = symbols.get(member)
            const fragments = property?.declarationFragments
            if (
                property?.kind.identifier !== 'swift.property' ||
                fragments === undefined ||
                fragments.some((fragment) => fragment.spelling.includes('{'))
            )
                continue
            names.push(property.pathComponents.at(-1) as string)
            properties.push(
                afterColon(
                    fragments.slice(
                        fragments.findIndex(
                            (fragment) => fragment.kind === 'identifier',
                        ),
                    ),
                ),
            )
        }
        structs.set(precise, {
            name: symbol.pathComponents.join('.'),
            properties,
            names,
        })
    }
    return structs
}

/**
 * The crossing of the type `fragments` spell, or the type as written where none crosses. `types`
 * gains a declaration for every struct reached.
 */
function crossingOf(
    fragments: Fragment[],
    structs: ReturnType<typeof codableStructs>,
    types: Map<string, string>,
    bytesAllowed = true,
): Crossing | string {
    type Token = { text: string; precise: string | undefined }
    const tokens: Token[] = []
    for (const fragment of fragments) {
        if (fragment.kind === 'typeIdentifier')
            tokens.push({
                text: fragment.spelling,
                precise: fragment.preciseIdentifier,
            })
        else if (fragment.kind === 'text') {
            for (const character of fragment.spelling)
                if (character.trim() !== '')
                    tokens.push({ text: character, precise: undefined })
        } else tokens.push({ text: fragment.spelling, precise: undefined })
    }
    const written = fragments
        .map((fragment) => fragment.spelling)
        .join('')
        .trim()
    let at = 0
    const parse = (top: boolean): Crossing | undefined => {
        const token = tokens[at++]
        if (token === undefined) return undefined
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
                crossing = {
                    ts: `Record<string, ${value.ts}>`,
                    swift: `[String: ${value.swift}]`,
                    bytes: false,
                }
            } else {
                if (tokens[at++]?.text !== ']') return undefined
                crossing = {
                    ts: `(${element.ts})[]`,
                    swift: `[${element.swift}]`,
                    bytes: false,
                }
            }
        } else if (token.precise !== undefined) {
            if (tokens[at]?.text === '<') return undefined
            if (token.precise.startsWith('s:') && NUMBERS.has(token.text))
                crossing = { ts: 'number', swift: token.text, bytes: false }
            else if (token.precise === 's:SS')
                crossing = { ts: 'string', swift: 'String', bytes: false }
            else if (token.precise === 's:Sb')
                crossing = { ts: 'boolean', swift: 'Bool', bytes: false }
            else if (token.precise === DATA) {
                if (!top) return undefined
                crossing = { ts: 'Uint8Array', swift: 'Data', bytes: true }
            } else {
                const struct = structs.get(token.precise)
                if (struct === undefined) return undefined
                if (!types.has(token.precise)) {
                    types.set(token.precise, '')
                    const fields: string[] = []
                    for (let index = 0; index < struct.names.length; index++) {
                        const field = crossingOf(
                            struct.properties[index] as Fragment[],
                            structs,
                            types,
                            false,
                        )
                        if (typeof field === 'string') return undefined
                        const optional = field.swift.endsWith('?')
                        fields.push(
                            `${struct.names[index]}${optional ? '?' : ''}: ${field.ts}`,
                        )
                    }
                    types.set(
                        token.precise,
                        `export type ${struct.name.replaceAll('.', '_')} = { ${fields.join('; ')} }`,
                    )
                }
                crossing = {
                    ts: struct.name.replaceAll('.', '_'),
                    swift: struct.name,
                    bytes: false,
                }
            }
        } else return undefined
        // A JSON `null` is read back as `undefined` (`swiftCall`), so an optional is one.
        while (tokens[at]?.text === '?') {
            at++
            crossing = {
                ts: `${crossing.ts} | undefined`,
                swift: `${crossing.swift}?`,
                bytes: crossing.bytes,
            }
        }
        return crossing
    }
    const crossing = parse(bytesAllowed)
    // A default value is the function's own, and the import passes every argument.
    return crossing === undefined ||
        (at < tokens.length && tokens[at]?.text !== '=')
        ? written
        : crossing
}

/** One `case` of the bridge's dispatch: decode the arguments, call, encode what it answers. */
function bridgeCase(
    key: string,
    module: string,
    title: string,
    parameters: { name: string; crossing: Crossing }[],
    result: Crossing | undefined,
    isAsync: boolean,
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
    const decodes = parameters
        .map(
            (parameter, index) =>
                `                v${index} = try values.decode((${parameter.crossing.swift}).self)`,
        )
        .join('\n')
    const call = `${throwing ? 'try ' : ''}${isAsync ? 'await ' : ''}${module}.${title.slice(0, title.indexOf('('))}(${labels
        .map((label, index) =>
            label === '_'
                ? `arguments.v${index}`
                : `${label}: arguments.v${index}`,
        )
        .join(', ')})`
    const body =
        result === undefined
            ? `${call}\n            return abideNothing`
            : `return try JSONEncoder().encode(${call})`
    return `    case ${JSON.stringify(key)}:
        struct Arguments: Decodable {
${fields}
            init(from decoder: Decoder) throws {
                var values = try decoder.unkeyedContainer()
${decodes}
            }
        }
        ${isAsync ? 'abideAnswerLater' : 'abideAnswer'}(id, done) {
            let arguments = try JSONDecoder().decode(Arguments.self, from: input)
            ${body}
        }`
}

/**
 * The bridge library's Swift: the modules it imports, the helpers, and `abide_swift_call`.
 *
 * 38.244 — NOTHING RUNS ON THE CALLER'S THREAD: a function is called on a global queue, an `async`
 * one in a detached task, and the answer goes back through `done`, a thread-safe callback bun runs
 * on its own thread. The bytes handed to `done` are the caller's to free (`abide_swift_free`).
 */
function bridgeSwift(modules: string[], cases: string[]): string {
    return `// Written by abide from the symbol graphs of the app's Swift package. Not to be edited.
import Foundation
${modules.map((module) => `import ${module}`).join('\n')}

public typealias AbideDone = @convention(c) (Int, UnsafeMutablePointer<UInt8>?, Int, Bool) -> Void

let abideNothing = Data("null".utf8)

func abideReply(_ id: Int, _ done: AbideDone, _ data: Data, _ ok: Bool) {
    let buffer = UnsafeMutablePointer<UInt8>.allocate(capacity: max(data.count, 1))
    data.copyBytes(to: buffer, count: data.count)
    done(id, buffer, data.count, ok)
}

func abideFailure(_ error: Error) -> Data {
    Data(((error as? LocalizedError)?.errorDescription ?? String(describing: error)).utf8)
}

func abideAnswer(_ id: Int, _ done: AbideDone, _ body: @escaping () throws -> Data) {
    DispatchQueue.global().async {
        do { abideReply(id, done, try body(), true) } catch { abideReply(id, done, abideFailure(error), false) }
    }
}

func abideAnswerLater(_ id: Int, _ done: AbideDone, _ body: @escaping () async throws -> Data) {
    Task.detached {
        do { abideReply(id, done, try await body(), true) } catch { abideReply(id, done, abideFailure(error), false) }
    }
}

@_cdecl("abide_swift_free")
public func abideSwiftFree(_ pointer: UnsafeMutablePointer<UInt8>?) { pointer?.deallocate() }

@_cdecl("abide_swift_call")
public func abideSwiftCall(_ id: Int, _ name: UnsafePointer<CChar>, _ bytes: UnsafePointer<UInt8>, _ length: Int, _ done: AbideDone) {
    let input = Data(bytes: bytes, count: length)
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
