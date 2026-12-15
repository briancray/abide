import { SERVER_RUNTIME_SPECIFIER } from '#shared/SPECIFIERS.ts'

import { BRIDGE_REPLY } from './BRIDGE_REPLY.ts'

// 38.305-38.315 — WHAT A `.rs` IMPORT IS, read off the compiler's own account of the crate: the JSON
// rustdoc writes lists every item with its exact types, the file and lines it is declared at, every
// trait each type implements, and the module tree, so no Rust is parsed here — save serde's own
// attributes, which rustdoc drops, read from the source just before the struct or field it located.
// From it come three texts — the Rust the bridge library compiles, and per file the module an import
// loads and the declaration `abide check` types it by.
//
// EVERY VALUE CROSSES AS JSON, one array of arguments in and one value out, so one C entry point
// (`abide_rust_call`) serves every function and the Rust side decodes with serde alone. The one
// exception is `Vec<u8>` or `&[u8]` as a parameter, a result or an iterator's item itself, which
// crosses as its bytes, as `swiftBridge` carries `Data`. One anywhere else — optional, in a vector, a
// map or a struct's field — is the array of numbers serde writes, and the module says where it lies
// (`Shape`) so the JS side turns it to and from a `Uint8Array`.
//
// 38.311-38.313 — AN ITERATOR IS PULLED: the thread a call runs on makes the iterator and then waits
// for the reader to ask before each `next()`, so nothing is computed ahead of the stream's queue, and
// a cancel drops the iterator where it waits.

/** A type as rustdoc spells it: one key naming its kind. */
// biome-ignore lint/suspicious/noExplicitAny: rustdoc's type is a tagged union read by its tag
type RustType = Record<string, any>

/** The parts of an item rustdoc describes that are read here. */
type Item = {
    crate_id: number
    name: string | null
    span: {
        filename: string
        begin: [number, number]
        end: [number, number]
    } | null
    visibility: unknown
    // biome-ignore lint/suspicious/noExplicitAny: rustdoc's item kinds are a tagged union read by their tag
    inner: Record<string, any>
}

/** The parts of rustdoc's JSON read here. */
export type RustDoc = {
    root: number | string
    index: Record<string, Item>
    paths: Record<string, { crate_id: number; path: string[]; kind: string }>
}

/** What an import of one `.rs` file is: its module, its declaration, and its refusal if any. */
export type RustFile = {
    module: string
    declaration: string
    refusal: string | undefined
}

/** What `rustLibrary` writes beside the build, by file path below the crate's directory. */
export type RustManifest = { files: Record<string, RustFile> }

/**
 * A type a value crosses as: its TypeScript, the owned Rust it is decoded into or encoded from,
 * whether the function takes it by reference, whether it crosses as its bytes, and, as a JS
 * expression, the `Shape` its nested bytes lie in, if any.
 */
type Crossing = {
    ts: string
    rust: string
    borrowed: boolean
    bytes: boolean
    shape: string | undefined
}

/** A struct serde reads and writes whole: its Rust path, its name, and each field as JSON names it. */
type SerdeStruct = {
    rust: string
    name: string
    fields: { json: string; type: RustType; optional: boolean }[]
    refusal: string | undefined
}

/**
 * What one file's types reach: their declarations, the shapes of those holding bytes, why each
 * struct that does not cross does not, and the TypeScript name each is declared under.
 */
type Reached = {
    types: Map<string, string>
    shapes: Map<string, { shape: string; assigned: string[] }>
    refused: Map<string, string>
    names: Map<string, string>
}

const NUMBERS = new Set([
    'i8',
    'i16',
    'i32',
    'i64',
    'i128',
    'isize',
    'u8',
    'u16',
    'u32',
    'u64',
    'u128',
    'usize',
    'f32',
    'f64',
])
const STRING = 'alloc::string::String'
const VEC = 'alloc::vec::Vec'
const OPTION = 'core::option::Option'
const RESULT = 'core::result::Result'
const BOX = 'alloc::boxed::Box'
const HASH_MAP = 'std::collections::hash::map::HashMap'
const BTREE_MAP = 'alloc::collections::btree::map::BTreeMap'
const ITERATOR = 'core::iter::traits::iterator::Iterator'
const DISPLAY = 'core::fmt::Display'
const SERDE = new Set(['serde', 'serde_core'])

/** The crate the bridge depends on the app's crate as, whatever the app's crate is named. */
const APP_CRATE = 'abide_app'

// Rustdoc names `r#type` as `type`, and a path to it written back needs the `r#`.
const RUST_KEYWORDS = new Set(
    'abstract as async await become box break const continue do dyn else enum extern false final fn for gen if impl in let loop macro match mod move mut override priv pub ref return static struct trait true try type typeof unsafe unsized use virtual where while yield'.split(
        ' ',
    ),
)

/** serde's `rename_all` rules, as it applies each to a field's snake_case name. */
const RENAME_ALL: Record<string, (field: string) => string> = {
    lowercase: (field) => field,
    snake_case: (field) => field,
    UPPERCASE: (field) => field.toUpperCase(),
    SCREAMING_SNAKE_CASE: (field) => field.toUpperCase(),
    'kebab-case': (field) => field.replaceAll('_', '-'),
    'SCREAMING-KEBAB-CASE': (field) => field.toUpperCase().replaceAll('_', '-'),
    PascalCase: pascal,
    camelCase: (field) => {
        const named = pascal(field)
        return named.charAt(0).toLowerCase() + named.slice(1)
    },
}

function pascal(field: string): string {
    let named = ''
    let upper = true
    for (const character of field) {
        if (character === '_') upper = true
        else if (upper) {
            named += character.toUpperCase()
            upper = false
        } else named += character
    }
    return named
}

/**
 * The bridge's Rust and each file's module and declaration, from rustdoc's account of the app's
 * crate, whose files lie under `crate` and whose relative file names are below `workspace` (both real
 * paths), each read as `read` answers it. `library` is the bridge library a module calls into when it
 * runs from source (38.309).
 */
export function rustBridge(
    doc: RustDoc,
    crate: string,
    workspace: string,
    read: (file: string) => string | undefined,
    library: string,
): { rust: string; manifest: RustManifest } {
    const index = doc.index
    const pathOf = (id: unknown) =>
        doc.paths[String(id)]?.path.join('::') ?? undefined
    const located = { crate, workspace }
    const structs = serdeStructs(doc, located, read)
    const cases: string[] = []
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
    const visit = (moduleId: string, modulePath: string[]) => {
        const module = index[moduleId]
        for (const child of module?.inner.module?.items ?? []) {
            const item = index[String(child)]
            if (item === undefined || item.visibility !== 'public') continue
            if (item.inner.module !== undefined) {
                visit(String(child), [...modulePath, item.name as string])
                continue
            }
            if (item.inner.function === undefined || item.span === null)
                continue
            const file = fileBelow(item.span.filename, located)
            if (file === undefined) continue
            let entry = byFile.get(file)
            if (entry === undefined) {
                entry = {
                    functions: [],
                    declarations: [],
                    reached: {
                        types: new Map(),
                        shapes: new Map(),
                        refused: new Map(),
                        names: new Map(),
                    },
                    refusals: [],
                    names: new Set(),
                }
                byFile.set(file, entry)
            }
            const name = item.name as string
            if (entry.names.has(name)) {
                entry.refusals.push(
                    `${file} declares more than one public function named ${name}, and an import names each once.`,
                )
                continue
            }
            entry.names.add(name)
            const key = [...modulePath, name].join('::')
            const refused = (why: string) =>
                entry.refusals.push(
                    `${file}: the public function ${key} ${why}.`,
                )
            if (RESERVED.has(name)) {
                refused(
                    'is named for a word JavaScript reserves, which no import can export: give it another name',
                )
                continue
            }
            const declared = item.inner.function
            if (declared.header.is_async === true) {
                refused(
                    "is async, which no import runs: call a runtime's block_on inside a function that is not",
                )
                continue
            }
            if (declared.header.is_unsafe === true) {
                refused('is unsafe, which no import calls')
                continue
            }
            if (
                (declared.generics.params as { kind: RustType }[]).some(
                    (param) => param.kind.lifetime === undefined,
                )
            ) {
                refused('is generic, which no import crosses')
                continue
            }
            const parameters: { name: string; crossing: Crossing }[] = []
            let failed: string | undefined
            const taken = new Set<string>()
            for (const [position, [given, type]] of (
                declared.sig.inputs as [string, RustType][]
            ).entries()) {
                const crossing = crossingOf(
                    type,
                    'parameter',
                    structs,
                    entry.reached,
                    pathOf,
                )
                if (typeof crossing === 'string') {
                    failed = `takes ${crossing}`
                    break
                }
                const plain = given.replace(/^r#/, '')
                const named =
                    IDENTIFIER.test(plain) &&
                    !RESERVED.has(plain) &&
                    !taken.has(plain)
                        ? plain
                        : `argument${position + 1}`
                taken.add(named)
                parameters.push({ name: named, crossing })
            }
            const answered =
                failed === undefined
                    ? resultOf(
                          declared.sig.output,
                          structs,
                          entry.reached,
                          pathOf,
                          index,
                      )
                    : undefined
            if (typeof answered === 'string') failed = `answers ${answered}`
            if (failed !== undefined || typeof answered !== 'object') {
                refused(
                    `${failed ?? 'answers nothing'}, which no import crosses`,
                )
                continue
            }
            const { result, stream, failing } = answered
            cases.push(bridgeCase(key, parameters, result, stream, failing))
            const list = parameters
                .map(({ name, crossing }) => `${name}: ${crossing.ts}`)
                .join(', ')
            const resultType = result?.ts ?? 'undefined'
            entry.declarations.push(
                `export declare function ${name}(${list}): ${stream ? `ReadableStream<${resultType}>` : `Promise<${resultType}>`}`,
            )
            const values = parameters
                .map((parameter) => parameter.name)
                .join(', ')
            const decoding =
                result === undefined
                    ? "'json'"
                    : result.bytes
                      ? "'bytes'"
                      : (result.shape ?? "'json'")
            // A parameter that is bytes itself, or their optional, crosses as its bytes (`bridgeCall`).
            const sent = parameters.map(({ crossing }) =>
                crossing.bytes ? undefined : crossing.shape,
            )
            const shapes = sent.some((shape) => shape !== undefined)
                ? `, [${sent.map((shape) => shape ?? 'undefined').join(', ')}]`
                : ''
            entry.functions.push(
                `export const ${name} = (${values}) => ${stream ? '__rustStream' : '__rustCall'}(__library, ${JSON.stringify(key)}, [${values}], ${decoding}${shapes})`,
            )
        }
    }
    visit(String(doc.root), [])
    const files: Record<string, RustFile> = {}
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
            module: `import { rustCall as __rustCall, rustStream as __rustStream } from '${SERVER_RUNTIME_SPECIFIER}'\nconst __library = ${JSON.stringify(library)}\n${[...shapes, ...entry.functions].join('\n')}\n`,
            declaration: `${[...types, ...entry.declarations].join('\n')}\nexport {}\n`,
            refusal:
                entry.refusals.length === 0
                    ? undefined
                    : entry.refusals.join('\n'),
        }
    }
    return { rust: bridgeRust(cases), manifest: { files } }
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/
const RESERVED = new Set([
    'arguments',
    'await',
    'break',
    'case',
    'catch',
    'class',
    'const',
    'continue',
    'debugger',
    'default',
    'delete',
    'do',
    'else',
    'enum',
    'eval',
    'export',
    'extends',
    'false',
    'finally',
    'for',
    'function',
    'if',
    'implements',
    'import',
    'in',
    'instanceof',
    'interface',
    'let',
    'new',
    'null',
    'package',
    'private',
    'protected',
    'public',
    'return',
    'static',
    'super',
    'switch',
    'this',
    'throw',
    'true',
    'try',
    'typeof',
    'var',
    'void',
    'while',
    'with',
    'yield',
])

/** `filename`, as rustdoc names it, below the crate; `undefined` where it is not below it. */
function fileBelow(
    filename: string,
    { crate, workspace }: { crate: string; workspace: string },
): string | undefined {
    const path = filename.startsWith('/')
        ? filename
        : `${workspace}/${filename.replace(/^\.\//, '')}`
    return path.startsWith(`${crate}/`)
        ? path.slice(crate.length + 1)
        : undefined
}

/** The type's arguments in angle brackets, as rustdoc lists them. */
function typeArguments(type: RustType): RustType[] {
    const args = type.resolved_path?.args?.angle_bracketed?.args ?? []
    const types: RustType[] = []
    for (const arg of args as RustType[])
        if (arg.type !== undefined) types.push(arg.type)
    return types
}

/** The type as it is written, for a refusal to name. */
function written(type: RustType | null): string {
    if (type === null) return '()'
    if (type.primitive !== undefined) return type.primitive
    if (type.generic !== undefined) return type.generic
    if (type.resolved_path !== undefined) {
        const args = typeArguments(type)
        return `${type.resolved_path.path}${args.length === 0 ? '' : `<${args.map(written).join(', ')}>`}`
    }
    if (type.borrowed_ref !== undefined)
        return `&${type.borrowed_ref.is_mutable ? 'mut ' : ''}${written(type.borrowed_ref.type)}`
    if (type.slice !== undefined) return `[${written(type.slice)}]`
    if (type.array !== undefined)
        return `[${written(type.array.type)}; ${type.array.len}]`
    if (type.tuple !== undefined)
        return `(${(type.tuple as RustType[]).map(written).join(', ')})`
    if (type.impl_trait !== undefined) return `impl ${bounds(type.impl_trait)}`
    if (type.dyn_trait !== undefined)
        return `dyn ${bounds(type.dyn_trait.traits.map((trait: RustType) => ({ trait_bound: trait })))}`
    if (type.raw_pointer !== undefined)
        return `*${type.raw_pointer.is_mutable ? 'mut' : 'const'} ${written(type.raw_pointer.type)}`
    return 'a type'
}

function bounds(list: RustType[]): string {
    const named: string[] = []
    for (const bound of list)
        if (bound.trait_bound !== undefined) {
            const trait = bound.trait_bound.trait
            const item = trait.args?.angle_bracketed?.constraints?.[0]
            named.push(
                item?.binding?.equality?.type === undefined
                    ? trait.path
                    : `${trait.path}<${item.name} = ${written(item.binding.equality.type)}>`,
            )
        } else if (bound.outlives !== undefined) named.push(bound.outlives)
    return named.join(' + ')
}

/**
 * The item an `impl Iterator<Item = T>` or a `Box<dyn Iterator<Item = T>>` yields, or `undefined`
 * where `type` is neither.
 */
function iteratorItem(
    type: RustType,
    pathOf: (id: unknown) => string | undefined,
): RustType | undefined {
    let traits: RustType[] | undefined
    if (type.impl_trait !== undefined)
        traits = (type.impl_trait as RustType[])
            .filter((bound) => bound.trait_bound !== undefined)
            .map((bound) => bound.trait_bound.trait)
    else if (
        type.resolved_path !== undefined &&
        pathOf(type.resolved_path.id) === BOX
    ) {
        const boxed = typeArguments(type)[0]
        if (boxed?.dyn_trait !== undefined)
            traits = (boxed.dyn_trait.traits as RustType[]).map(
                (trait) => trait.trait,
            )
    }
    for (const trait of traits ?? [])
        if (pathOf(trait.id) === ITERATOR)
            for (const constraint of trait.args?.angle_bracketed?.constraints ??
                [])
                if (constraint.name === 'Item')
                    return constraint.binding?.equality?.type
    return undefined
}

/**
 * What a function answers: its result's crossing — `undefined` where it answers nothing — whether it
 * is an iterator's items, and whether it is a `Result` whose `Err` rejects; or the type as written
 * where none crosses.
 */
function resultOf(
    output: RustType | null,
    structs: Map<string, SerdeStruct>,
    reached: Reached,
    pathOf: (id: unknown) => string | undefined,
    index: RustDoc['index'],
):
    | { result: Crossing | undefined; stream: boolean; failing: boolean }
    | string {
    let type = output
    let failing = false
    if (type?.resolved_path !== undefined) {
        const id = type.resolved_path.id
        const args = typeArguments(type)
        // `Result<T, E>`, or an alias of it naming T alone — `io::Result<T>`, `anyhow::Result<T>`.
        if (
            (pathOf(id) === RESULT && args.length === 2) ||
            (type.resolved_path.path.split('::').at(-1) === 'Result' &&
                args.length === 1 &&
                pathOf(id) !== RESULT)
        ) {
            const error = args[1]
            const local =
                error?.resolved_path === undefined
                    ? undefined
                    : index[String(error.resolved_path.id)]
            if (
                local !== undefined &&
                local.crate_id === 0 &&
                !displays(local, pathOf, index)
            )
                return `${written(output)}, whose ${written(error ?? null)} implements no Display`
            failing = true
            type = args[0] ?? null
        }
    }
    if (type === null || (type.tuple !== undefined && type.tuple.length === 0))
        return { result: undefined, stream: false, failing }
    const item = iteratorItem(type, pathOf)
    if (item !== undefined) {
        const crossing = crossingOf(item, 'result', structs, reached, pathOf)
        return typeof crossing === 'string'
            ? `${written(output)}, whose item is ${crossing}`
            : { result: crossing, stream: true, failing }
    }
    const crossing = crossingOf(type, 'result', structs, reached, pathOf)
    return typeof crossing === 'string'
        ? crossing === written(type)
            ? written(output)
            : crossing
        : { result: crossing, stream: false, failing }
}

/** Whether `item` implements `Display`, by the impls rustdoc lists for it. */
function displays(
    item: Item,
    pathOf: (id: unknown) => string | undefined,
    index: RustDoc['index'],
): boolean {
    const kind = item.inner.struct ?? item.inner.enum ?? item.inner.union
    for (const id of kind?.impls ?? []) {
        const trait = index[String(id)]?.inner.impl?.trait
        if (
            trait !== undefined &&
            trait !== null &&
            pathOf(trait.id) === DISPLAY
        )
            return true
    }
    return false
}

/** Every struct of the crate deriving serde's `Serialize` and `Deserialize`, by its id. */
function serdeStructs(
    doc: RustDoc,
    located: { crate: string; workspace: string },
    read: (file: string) => string | undefined,
): Map<string, SerdeStruct> {
    const structs = new Map<string, SerdeStruct>()
    for (const [id, item] of Object.entries(doc.index)) {
        const struct = item.inner.struct
        if (item.crate_id !== 0 || struct === undefined) continue
        let serializes = false
        let deserializes = false
        for (const implId of struct.impls ?? []) {
            const trait = doc.index[String(implId)]?.inner.impl?.trait
            if (trait === undefined || trait === null) continue
            const path = doc.paths[String(trait.id)]?.path
            if (path === undefined || !SERDE.has(path[0] as string)) continue
            if (path.at(-1) === 'Serialize') serializes = true
            if (path.at(-1) === 'Deserialize') deserializes = true
        }
        if (!serializes || !deserializes) continue
        const path = doc.paths[id]?.path ?? [item.name as string]
        const name = item.name as string
        const entry: SerdeStruct = {
            rust: [APP_CRATE, ...path.slice(1)].join('::'),
            name,
            fields: [],
            refusal: undefined,
        }
        structs.set(id, entry)
        if (struct.generics.params.length > 0) {
            entry.refusal = `${name} is generic`
            continue
        }
        if (struct.kind.plain === undefined) {
            entry.refusal = `${name} has no named fields`
            continue
        }
        const source =
            item.span === null
                ? undefined
                : read(
                      `${located.crate}/${fileBelow(item.span.filename, located) ?? ''}`,
                  )
        let rename: ((field: string) => string) | undefined
        for (const attribute of serdeAttributes(source, item)) {
            if (
                attribute.key === 'rename_all' &&
                attribute.value !== undefined
            ) {
                rename = RENAME_ALL[attribute.value]
                if (rename !== undefined) continue
            }
            if (CONTAINER_KEPT.has(attribute.key)) continue
            entry.refusal = `${name} carries #[serde(${attribute.text})]`
            break
        }
        if (entry.refusal !== undefined) continue
        for (const fieldId of struct.kind.plain.fields) {
            const field = doc.index[String(fieldId)]
            if (field === undefined) continue
            const own = (field.name as string).replace(/^r#/, '')
            let json = rename?.(own) ?? own
            let optional = false
            let skipped = false
            for (const attribute of serdeAttributes(source, field)) {
                if (attribute.key === 'rename' && attribute.value !== undefined)
                    json = attribute.value
                else if (attribute.key === 'skip') skipped = true
                else if (
                    attribute.key === 'default' ||
                    attribute.key === 'skip_serializing_if'
                )
                    optional = true
                else if (!FIELD_KEPT.has(attribute.key)) {
                    entry.refusal = `${name}.${own} carries #[serde(${attribute.text})]`
                    break
                }
            }
            if (entry.refusal !== undefined) break
            if (!skipped)
                entry.fields.push({
                    json,
                    type: field.inner.struct_field,
                    optional,
                })
        }
    }
    return structs
}

/** The serde attributes a container reads that change nothing about the JSON it crosses as. */
const CONTAINER_KEPT = new Set(['deny_unknown_fields', 'rename', 'crate'])

/** The serde attributes a field reads that change nothing about the JSON it crosses as. */
const FIELD_KEPT = new Set(['alias'])

/**
 * Each part of every `#[serde(...)]` attribute just before `item` in `source`: its key, its quoted
 * value if it has one, and its text. Rustdoc locates the item and drops derive helper attributes, so
 * they are read here, from the attributes and comments between the item and what precedes it.
 */
function serdeAttributes(
    source: string | undefined,
    item: Item,
): { key: string; value: string | undefined; text: string }[] {
    if (source === undefined || item.span === null) return []
    const found: { key: string; value: string | undefined; text: string }[] = []
    for (const attribute of attributesBefore(
        source,
        offsetOf(source, item.span.begin),
    )) {
        const inside = /^#\s*\[\s*serde\s*\(([\s\S]*)\)\s*\]$/.exec(attribute)
        if (inside === null) continue
        // A comment inside the attribute's parentheses is the author's, never a part of it.
        const parts = (inside[1] as string)
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .split('\n')
            .map((line) => {
                const comment = lineComment(line)
                return comment === -1 ? line : line.slice(0, comment)
            })
            .join('\n')
        for (const part of topLevel(parts)) {
            const text = part.trim()
            if (text === '') continue
            const assigned = /^(\w+)\s*=\s*"((?:[^"\\]|\\.)*)"$/.exec(text)
            found.push(
                assigned === null
                    ? {
                          key: /^\w+/.exec(text)?.[0] ?? text,
                          value: undefined,
                          text,
                      }
                    : {
                          key: assigned[1] as string,
                          value: assigned[2] as string,
                          text,
                      },
            )
        }
    }
    return found
}

/** The offset of rustdoc's 1-based line and column in `source`. */
function offsetOf(source: string, [line, column]: [number, number]): number {
    let at = 0
    for (let current = 1; current < line; current++) {
        const next = source.indexOf('\n', at)
        if (next === -1) return source.length
        at = next + 1
    }
    return at + column - 1
}

/** `text` split at each comma outside quotes and brackets. */
function topLevel(text: string): string[] {
    const parts: string[] = []
    let depth = 0
    let quoted = false
    let start = 0
    for (let at = 0; at < text.length; at++) {
        const character = text[at]
        if (quoted) {
            if (character === '\\') at++
            else if (character === '"') quoted = false
        } else if (character === '"') quoted = true
        else if (character === '(' || character === '[') depth++
        else if (character === ')' || character === ']') depth--
        else if (character === ',' && depth === 0) {
            parts.push(text.slice(start, at))
            start = at + 1
        }
    }
    parts.push(text.slice(start))
    return parts
}

/** The attributes written just before `offset`, past whitespace and comments, first to last. */
function attributesBefore(source: string, offset: number): string[] {
    const found: string[] = []
    let at = offset
    for (;;) {
        while (at > 0 && /\s/.test(source[at - 1] as string)) at--
        if (source.startsWith('*/', at - 2)) {
            at = source.lastIndexOf('/*', at - 2)
            if (at === -1) break
            continue
        }
        const lineStart = source.lastIndexOf('\n', at - 1) + 1
        const comment = lineComment(source.slice(lineStart, at))
        if (comment !== -1) {
            at = lineStart + comment
            continue
        }
        if (source[at - 1] !== ']') break
        let depth = 0
        let start = -1
        for (let back = at - 1; back >= 0; back--) {
            const character = source[back]
            if (character === '"') {
                // A string's text, walked over whole.
                back--
                while (
                    back >= 0 &&
                    !(source[back] === '"' && source[back - 1] !== '\\')
                )
                    back--
                continue
            }
            if (character === ']') depth++
            else if (character === '[' && --depth === 0) {
                start = back
                break
            }
        }
        if (start < 1 || source[start - 1] !== '#') break
        found.unshift(source.slice(start - 1, at))
        at = start - 1
    }
    return found
}

/** Where a `//` comment starts in `line`, outside a string; -1 where none does. */
function lineComment(line: string): number {
    let quoted = false
    for (let at = 0; at < line.length - 1; at++) {
        const character = line[at]
        if (quoted) {
            if (character === '\\') at++
            else if (character === '"') quoted = false
        } else if (character === '"') quoted = true
        else if (character === '/' && line[at + 1] === '/') return at
    }
    return -1
}

/** The crossing of a type that is neither borrowed nor bytes. */
function plain(ts: string, rust: string, shape?: string): Crossing {
    return { ts, rust, borrowed: false, bytes: false, shape }
}

/** Whether `type` is `u8`. */
function isByte(type: RustType | undefined): boolean {
    return type?.primitive === 'u8'
}

/**
 * The crossing of `type` in `place`, or the type as written where none crosses — a struct's field
 * that does not cross named after it. Bytes cross as themselves only as a parameter or a result, and
 * a borrow only as a parameter. `reached` gains a declaration for every struct reached, and a shape
 * for every one holding bytes.
 */
function crossingOf(
    type: RustType,
    place: 'parameter' | 'result' | 'nested',
    structs: Map<string, SerdeStruct>,
    reached: Reached,
    pathOf: (id: unknown) => string | undefined,
): Crossing | string {
    // The field of a struct reached that crosses as nothing, named in place of the type as written.
    let field: string | undefined
    const walk = (
        type: RustType,
        place: 'parameter' | 'result' | 'nested',
    ): Crossing | undefined => {
        if (type.borrowed_ref !== undefined) {
            if (place !== 'parameter' || type.borrowed_ref.is_mutable)
                return undefined
            const referent = type.borrowed_ref.type as RustType
            if (referent.primitive === 'str')
                return { ...plain('string', 'String'), borrowed: true }
            if (referent.slice !== undefined) {
                if (isByte(referent.slice))
                    return {
                        ts: 'Uint8Array',
                        rust: 'Vec<u8>',
                        borrowed: true,
                        bytes: true,
                        shape: undefined,
                    }
                const element = walk(referent.slice, 'nested')
                if (element === undefined) return undefined
                return {
                    ...plain(
                        `(${element.ts})[]`,
                        `Vec<${element.rust}>`,
                        element.shape === undefined
                            ? undefined
                            : `[${element.shape}]`,
                    ),
                    borrowed: true,
                }
            }
            const owned = walk(referent, 'parameter')
            return owned === undefined || owned.borrowed
                ? undefined
                : { ...owned, borrowed: true }
        }
        if (type.primitive !== undefined) {
            if (type.primitive === 'bool') return plain('boolean', 'bool')
            if (type.primitive === 'char') return plain('string', 'char')
            if (NUMBERS.has(type.primitive))
                return plain('number', type.primitive)
            return undefined
        }
        if (type.resolved_path === undefined) return undefined
        const id = type.resolved_path.id
        const path = pathOf(id)
        const args = typeArguments(type)
        if (path === STRING) return plain('string', 'String')
        if (path === VEC && args.length === 1) {
            if (isByte(args[0]))
                return place === 'nested'
                    ? plain('Uint8Array', 'Vec<u8>', '2')
                    : {
                          ts: 'Uint8Array',
                          rust: 'Vec<u8>',
                          borrowed: false,
                          bytes: true,
                          shape: undefined,
                      }
            const element = walk(args[0] as RustType, 'nested')
            if (element === undefined) return undefined
            return plain(
                `(${element.ts})[]`,
                `Vec<${element.rust}>`,
                element.shape === undefined ? undefined : `[${element.shape}]`,
            )
        }
        if (path === OPTION && args.length === 1) {
            // A parameter's optional bytes cross as their bytes or `null`; any other is JSON.
            if (place === 'parameter' && isVecOfBytes(args[0], pathOf))
                return {
                    ts: 'Uint8Array | undefined',
                    rust: 'Option<Vec<u8>>',
                    borrowed: false,
                    bytes: true,
                    shape: undefined,
                }
            const inner = walk(args[0] as RustType, 'nested')
            if (inner === undefined) return undefined
            return plain(
                `${inner.ts} | undefined`,
                `Option<${inner.rust}>`,
                inner.shape,
            )
        }
        if (path === BOX && args.length === 1) {
            const inner = walk(args[0] as RustType, place)
            if (inner === undefined || inner.bytes) return undefined
            return { ...inner, rust: `Box<${inner.rust}>` }
        }
        if ((path === HASH_MAP || path === BTREE_MAP) && args.length === 2) {
            const key = args[0] as RustType
            if (
                key.resolved_path === undefined ||
                pathOf(key.resolved_path.id) !== STRING
            )
                return undefined
            const value = walk(args[1] as RustType, 'nested')
            if (value === undefined) return undefined
            return plain(
                `Record<string, ${value.ts}>`,
                `::std::collections::${path === HASH_MAP ? 'HashMap' : 'BTreeMap'}<String, ${value.rust}>`,
                value.shape === undefined
                    ? undefined
                    : `{ '*': ${value.shape} }`,
            )
        }
        const precise = String(id)
        const struct = structs.get(precise)
        if (struct === undefined || args.length > 0) return undefined
        if (struct.refusal !== undefined) {
            field = struct.refusal
            return undefined
        }
        const refused = reached.refused.get(precise)
        if (refused !== undefined) {
            field = refused
            return undefined
        }
        const types = reached.types
        let named = reached.names.get(precise)
        if (named === undefined) {
            // A second struct of one name is declared by its path, so neither shadows the other.
            named = struct.name
            for (const taken of reached.names.values())
                if (taken === named) named = struct.rust.replaceAll('::', '_')
            reached.names.set(precise, named)
        }
        // Named by the item, which two structs of one name do not share, and declared before its
        // fields are walked, so a struct reaching itself names it.
        const shape = holdsBytes(precise, structs, pathOf)
            ? `__shape_${precise.replace(/\W/g, '_')}`
            : undefined
        if (!types.has(precise)) {
            // What this walk declares from here on, rolled back where it fails.
            const from = types.size
            types.set(precise, '')
            const assigned: string[] = []
            if (shape !== undefined)
                reached.shapes.set(precise, { shape, assigned })
            const fields: string[] = []
            for (const each of struct.fields) {
                const crossed = crossingOf(
                    each.type,
                    'nested',
                    structs,
                    reached,
                    pathOf,
                )
                if (typeof crossed === 'string') {
                    field = `${struct.name}.${each.json} is ${crossed}`
                    reached.refused.set(precise, field)
                    // A struct finished inside this walk may have read this one as crossing, being
                    // in progress then, so each is walked again.
                    for (const undone of [...types.keys()].slice(from)) {
                        types.delete(undone)
                        reached.shapes.delete(undone)
                    }
                    return undefined
                }
                const optional =
                    each.optional || crossed.rust.startsWith('Option<')
                const key = IDENTIFIER.test(each.json)
                    ? each.json
                    : JSON.stringify(each.json)
                fields.push(`${key}${optional ? '?' : ''}: ${crossed.ts}`)
                if (shape !== undefined && crossed.shape !== undefined)
                    assigned.push(
                        `${shape}[${JSON.stringify(each.json)}] = ${crossed.shape}`,
                    )
            }
            types.set(
                precise,
                `export type ${named} = { ${fields.join('; ')} }`,
            )
        }
        return plain(named, struct.rust, shape)
    }
    const crossing = walk(type, place)
    if (crossing === undefined)
        return field === undefined
            ? written(type)
            : `${written(type)}, whose field ${field}`
    return crossing
}

/** Whether `type` is `Vec<u8>`. */
function isVecOfBytes(
    type: RustType | undefined,
    pathOf: (id: unknown) => string | undefined,
): boolean {
    return (
        type?.resolved_path !== undefined &&
        pathOf(type.resolved_path.id) === VEC &&
        isByte(typeArguments(type)[0])
    )
}

/** Whether a `Vec<u8>` lies anywhere in the struct `precise`, through its fields' types. */
function holdsBytes(
    precise: string,
    structs: Map<string, SerdeStruct>,
    pathOf: (id: unknown) => string | undefined,
    seen = new Set<string>(),
): boolean {
    seen.add(precise)
    const reaches = (type: RustType): boolean => {
        if (isVecOfBytes(type, pathOf)) return true
        if (type.resolved_path === undefined) return false
        const id = String(type.resolved_path.id)
        if (
            structs.has(id) &&
            !seen.has(id) &&
            holdsBytes(id, structs, pathOf, seen)
        )
            return true
        return typeArguments(type).some(reaches)
    }
    for (const field of structs.get(precise)?.fields ?? [])
        if (reaches(field.type)) return true
    return false
}

/** One arm of the bridge's dispatch: decode the arguments, call, encode what it answers. */
function bridgeCase(
    key: string,
    parameters: { name: string; crossing: Crossing }[],
    result: Crossing | undefined,
    stream: boolean,
    failing: boolean,
): string {
    const decodes = parameters
        .map(({ crossing }, index) =>
            !crossing.bytes
                ? `            let v${index}: ${crossing.rust} = abide_value!(values, ${index})?;`
                : crossing.rust === 'Vec<u8>'
                  ? `            let v${index}: Vec<u8> = abide_bytes(&bytes, &values, ${index})?;`
                  : `            let v${index}: Option<Vec<u8>> = abide_optional_bytes(&bytes, &values, ${index})?;`,
        )
        .join('\n')
    const path = key
        .split('::')
        .map((segment) => (RUST_KEYWORDS.has(segment) ? `r#${segment}` : segment))
        .join('::')
    const call = `${APP_CRATE}::${path}(${parameters
        .map(({ crossing }, index) =>
            crossing.borrowed ? `&v${index}` : `v${index}`,
        )
        .join(', ')})`
    const settled = failing
        ? `${call}.map_err(|error| error.to_string())?`
        : call
    const head = `            let mut values = abide_arguments(&input)?;\n${decodes}`
    if (stream)
        return `        ${JSON.stringify(key)} => abide_stream(id, done, move |stream| {
${head}
            let items = ${settled};
            abide_drain(items, stream, id, done, |item| ${result?.bytes === true ? 'Ok(item)' : 'serde_json::to_vec(&item).map_err(|error| error.to_string())'})
        }),`
    const answer =
        result === undefined
            ? `            ${settled};\n            Ok(b"null".to_vec())`
            : result.bytes
              ? `            Ok(${settled})`
              : `            let answer = ${settled};\n            serde_json::to_vec(&answer).map_err(|error| error.to_string())`
    return `        ${JSON.stringify(key)} => abide_answer(id, done, move || {
${head}
${answer}
        }),`
}

/**
 * The bridge library's Rust: the helpers, and `abide_rust_call`.
 *
 * 38.307 — NOTHING RUNS ON THE CALLER'S THREAD: each call, and each iterator, runs on a thread of its
 * own, and every answer goes back through `done`, a thread-safe callback bun runs on its own thread,
 * as one of `BRIDGE_REPLY`'s kinds. The bytes handed to `done` are the caller's to free
 * (`abide_rust_free`), which reads their length from just before them.
 */
function bridgeRust(cases: string[]): string {
    return `// Written by abide from rustdoc's account of the app's crate. Not to be edited.
#![allow(unused, clippy::all)]

use std::ffi::{c_char, CStr};
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::{Arc, Condvar, Mutex, OnceLock};

pub type AbideDone = extern "C" fn(i64, *mut u8, i64, i32);

const ABIDE_ANSWER: i32 = ${BRIDGE_REPLY.answer};
const ABIDE_FAILURE: i32 = ${BRIDGE_REPLY.failure};
const ABIDE_END: i32 = ${BRIDGE_REPLY.end};
const ABIDE_HEADER: usize = 16;

fn abide_layout(length: usize) -> std::alloc::Layout {
    std::alloc::Layout::from_size_align(length + ABIDE_HEADER, ABIDE_HEADER).unwrap()
}

fn abide_reply(id: i64, done: AbideDone, data: &[u8], kind: i32) {
    unsafe {
        let layout = abide_layout(data.len());
        let base = std::alloc::alloc(layout);
        if base.is_null() {
            std::alloc::handle_alloc_error(layout)
        }
        (base as *mut usize).write(data.len());
        std::ptr::copy_nonoverlapping(data.as_ptr(), base.add(ABIDE_HEADER), data.len());
        done(id, base.add(ABIDE_HEADER), data.len() as i64, kind);
    }
}

fn abide_panic(panic: Box<dyn std::any::Any + Send>) -> String {
    if let Some(text) = panic.downcast_ref::<&str>() {
        return text.to_string();
    }
    if let Some(text) = panic.downcast_ref::<String>() {
        return text.clone();
    }
    "the Rust function panicked".to_string()
}

fn abide_answer(id: i64, done: AbideDone, body: impl FnOnce() -> Result<Vec<u8>, String> + Send + 'static) {
    std::thread::spawn(move || match catch_unwind(AssertUnwindSafe(body)) {
        Ok(Ok(data)) => abide_reply(id, done, &data, ABIDE_ANSWER),
        Ok(Err(message)) => abide_reply(id, done, message.as_bytes(), ABIDE_FAILURE),
        Err(panic) => abide_reply(id, done, abide_panic(panic).as_bytes(), ABIDE_FAILURE),
    });
}

fn abide_arguments(input: &[u8]) -> Result<Vec<serde_json::Value>, String> {
    serde_json::from_slice(input).map_err(|error| format!("the arguments did not read: {error}"))
}

macro_rules! abide_value {
    ($values:ident, $index:expr) => {
        serde_json::from_value(
            $values.get_mut($index).map(std::mem::take).unwrap_or(serde_json::Value::Null),
        )
        .map_err(|error| format!("argument {}: {}", $index + 1, error))
    };
}

/// The bytes a parameter crosses as: its start and end in the bytes after the JSON.
fn abide_bytes(bytes: &[u8], values: &[serde_json::Value], index: usize) -> Result<Vec<u8>, String> {
    let range = values.get(index).and_then(|value| value.as_array()).and_then(|range| match range.as_slice() {
        [start, end] => Some((start.as_u64()? as usize, end.as_u64()? as usize)),
        _ => None,
    });
    match range {
        Some((start, end)) if start <= end && end <= bytes.len() => Ok(bytes[start..end].to_vec()),
        _ => Err(format!("argument {}: no bytes", index + 1)),
    }
}

fn abide_optional_bytes(bytes: &[u8], values: &[serde_json::Value], index: usize) -> Result<Option<Vec<u8>>, String> {
    match values.get(index) {
        None | Some(serde_json::Value::Null) => Ok(None),
        Some(_) => abide_bytes(bytes, values, index).map(Some),
    }
}

/// What a stream's reader has asked for: one item per pull, until it cancels.
struct AbideStream {
    state: Mutex<(u64, bool)>,
    changed: Condvar,
}

impl AbideStream {
    fn pull(&self) {
        self.state.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).0 += 1;
        self.changed.notify_one();
    }

    fn cancel(&self) {
        self.state.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).1 = true;
        self.changed.notify_one();
    }

    /// Waits for the reader to ask for an item: false once it has cancelled.
    fn asked(&self) -> bool {
        let mut state = self.state.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        loop {
            if state.1 {
                return false;
            }
            if state.0 > 0 {
                state.0 -= 1;
                return true;
            }
            state = self.changed.wait(state).unwrap_or_else(|poisoned| poisoned.into_inner());
        }
    }
}

fn abide_streams() -> &'static Mutex<std::collections::HashMap<i64, Arc<AbideStream>>> {
    static STREAMS: OnceLock<Mutex<std::collections::HashMap<i64, Arc<AbideStream>>>> = OnceLock::new();
    STREAMS.get_or_init(Default::default)
}

fn abide_stream_of(id: i64) -> Option<Arc<AbideStream>> {
    abide_streams().lock().unwrap_or_else(|poisoned| poisoned.into_inner()).get(&id).cloned()
}

fn abide_stream(id: i64, done: AbideDone, body: impl FnOnce(&AbideStream) -> Result<(), String> + Send + 'static) {
    let stream = Arc::new(AbideStream { state: Mutex::new((0, false)), changed: Condvar::new() });
    abide_streams().lock().unwrap_or_else(|poisoned| poisoned.into_inner()).insert(id, stream.clone());
    std::thread::spawn(move || {
        let outcome = catch_unwind(AssertUnwindSafe(|| body(&stream)));
        abide_streams().lock().unwrap_or_else(|poisoned| poisoned.into_inner()).remove(&id);
        match outcome {
            Ok(Ok(())) => {}
            Ok(Err(message)) => abide_reply(id, done, message.as_bytes(), ABIDE_FAILURE),
            Err(panic) => abide_reply(id, done, abide_panic(panic).as_bytes(), ABIDE_FAILURE),
        }
    });
}

/// Each item only once the reader asks for it; the iterator is dropped where a cancel finds it.
fn abide_drain<I: Iterator>(items: I, stream: &AbideStream, id: i64, done: AbideDone, mut encode: impl FnMut(I::Item) -> Result<Vec<u8>, String>) -> Result<(), String> {
    let mut items = items;
    while stream.asked() {
        match items.next() {
            None => {
                abide_reply(id, done, &[], ABIDE_END);
                return Ok(());
            }
            Some(item) => {
                let data = encode(item)?;
                abide_reply(id, done, &data, ABIDE_ANSWER);
            }
        }
    }
    Ok(())
}

#[no_mangle]
pub extern "C" fn abide_rust_free(pointer: *mut u8) {
    if pointer.is_null() {
        return;
    }
    unsafe {
        let base = pointer.sub(ABIDE_HEADER);
        let length = (base as *const usize).read();
        std::alloc::dealloc(base, abide_layout(length));
    }
}

#[no_mangle]
pub extern "C" fn abide_rust_pull(id: i64) {
    if let Some(stream) = abide_stream_of(id) {
        stream.pull();
    }
}

#[no_mangle]
pub extern "C" fn abide_rust_cancel(id: i64) {
    if let Some(stream) = abide_stream_of(id) {
        stream.cancel();
    }
}

#[no_mangle]
pub unsafe extern "C" fn abide_rust_call(id: i64, name: *const c_char, pointer: *const u8, json_length: i64, length: i64, done: AbideDone) {
    let all = if length == 0 { &[][..] } else { std::slice::from_raw_parts(pointer, length as usize) };
    let input = all[..json_length as usize].to_vec();
    let bytes = all[json_length as usize..].to_vec();
    let name = CStr::from_ptr(name).to_string_lossy().into_owned();
    match name.as_str() {
${cases.join('\n')}
        _ => abide_answer(id, done, move || Err(format!("the Rust library holds no function {name}: build the app again"))),
    }
}
`
}
