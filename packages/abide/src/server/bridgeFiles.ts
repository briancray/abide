// WHAT A BRIDGED FILE'S IMPORT IS, once for every native language: `swiftBridge` and `rustBridge`
// each read their compiler's account of the code and decide how each function crosses, and hand
// each function here, where it becomes a line of the module an import loads and a line of the
// declaration `abide check` types it by.

/** What an import of one bridged source file is: its module, its declaration, and why it is refused. */
export type BridgedFile = {
    module: string
    declaration: string
    refusal: string | undefined
}

/** What a native build writes beside the build, by file path below its package. */
export type BridgedManifest = { files: Record<string, BridgedFile> }

/**
 * What one file's types reach: their declarations, the shapes of those holding bytes, why each
 * struct that does not cross does not, and the name each is declared under.
 */
export type Reached = {
    types: Map<string, string>
    shapes: Map<string, { shape: string; assigned: string[] }>
    refused: Map<string, string>
    names: Map<string, string>
}

/** One file's functions as they are exported and declared, and what refuses its import. */
export type BridgedEntry = {
    functions: string[]
    declarations: string[]
    reached: Reached
    refusals: string[]
    names: Set<string>
}

/** How a value of a function crosses, as far as its module and declaration need to know. */
type Crossed = { ts: string; bytes: boolean; shape: string | undefined }

export const IDENTIFIER = /^[A-Za-z_$][\w$]*$/

/** The words a module cannot bind, so neither an export nor a parameter is named by one. */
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

/** The entry for `file` in `byFile`, made on its first function. */
export function bridgedEntry(
    byFile: Map<string, BridgedEntry>,
    file: string,
): BridgedEntry {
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
    return entry
}

/**
 * 38.249, 38.310 — whether `file` may export a function `name`: refused, as `shown` names the
 * function, where JavaScript reserves the name or the file declares it twice.
 */
export function claimedName(
    entry: BridgedEntry,
    file: string,
    name: string,
    shown: string,
): boolean {
    if (entry.names.has(name)) {
        entry.refusals.push(
            `${file} declares more than one public function named ${name}, and an import names each once.`,
        )
        return false
    }
    entry.names.add(name)
    if (!RESERVED.has(name)) return true
    entry.refusals.push(
        `${file}: the public function ${shown} is named for a word JavaScript reserves, which no import can export: give it another name.`,
    )
    return false
}

/** `given` as a parameter of the module's function, or its place where no binding can be named so. */
export function parameterName(
    given: string,
    position: number,
    taken: Set<string>,
): string {
    const named =
        IDENTIFIER.test(given) && !RESERVED.has(given) && !taken.has(given)
            ? given
            : `argument${position + 1}`
    taken.add(named)
    return named
}

/**
 * Exports the function `name` from `entry`'s module and declares it answering `returns`: the module's
 * opens `call` — the runtime's call and any arguments before the rest — with the bridge's `key`, the values, how its answer reads (`decoding`) and, where a
 * parameter holds bytes inside it, where they lie. A parameter that is bytes itself crosses as them.
 */
export function exportedFunction(
    entry: BridgedEntry,
    name: string,
    parameters: { name: string; crossing: Crossed }[],
    returns: string,
    call: string,
    key: string,
    decoding: string,
): void {
    let list = ''
    let values = ''
    let shaped = false
    let shapes = ''
    for (const [
        position,
        { name: parameter, crossing },
    ] of parameters.entries()) {
        const separator = position === 0 ? '' : ', '
        list += `${separator}${parameter}: ${crossing.ts}`
        values += `${separator}${parameter}`
        const shape = crossing.bytes ? undefined : crossing.shape
        if (shape !== undefined) shaped = true
        shapes += `${separator}${shape ?? 'undefined'}`
    }
    entry.declarations.push(
        `export declare function ${name}(${list}): ${returns}`,
    )
    entry.functions.push(
        `export const ${name} = (${values}) => ${call}${JSON.stringify(key)}, [${values}], ${decoding}${shaped ? `, [${shapes}]` : ''})`,
    )
}

/** Each file's module, opened with `header`, and declaration, from what was exported from it. */
export function bridgedManifest(
    byFile: Map<string, BridgedEntry>,
    header: string,
): BridgedManifest {
    const files: Record<string, BridgedFile> = {}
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
            module: `${header}\n${[...shapes, ...entry.functions].join('\n')}\n`,
            declaration: `${[...types, ...entry.declarations].join('\n')}\nexport {}\n`,
            refusal:
                entry.refusals.length === 0
                    ? undefined
                    : entry.refusals.join('\n'),
        }
    }
    return { files }
}
