// A SIGNATURE'S SHORT FORM, derived from REGISTRY's full one so the two cannot drift (40.32): a call
// by the type parameters it shows, then its parameters' names and their types, an object by its keys,
// a generic by its name and what it is given — in short form too, or `…` where even that runs long.
// Untyped, a call is its parameters' names alone, as a reader who hides types asks. The full form is
// the page's Types.

const OPENERS = '(<[{'
const CLOSERS = ')>]}'
/** The longest a generic stays spelled out, its arguments already short; past it, `Name<…>`. */
const GENERIC_LENGTH = 40

/**
 * Every backticked span of a REGISTRY cell, in its short form; the prose around them as written.
 * `typed` false gives each call by its parameters' names alone, and what it hands back by a name
 * for it (`returnedName`), `standIn` naming a type the registry gives a stand-in for its value.
 */
export function shortSignature(
    cell: string,
    typed = true,
    standIn: (type: string) => string | undefined = () => undefined,
): string {
    return cell.replace(
        /`([^`]+)`/g,
        (_, code: string) => `\`${shortType(code, typed, standIn)}\``,
    )
}

// A KEY THAT IS AN ELEMENT'S: an attribute, a listener or a binding, as a behavior's part spreads.
const ATTRIBUTE_KEY =
    /^'?(aria-|data-|bind:|on[a-z]|role\b|tabindex\b|type\b|id\b|hidden\b)/

/**
 * What a call hands back, named rather than typed, for a signature read by its names alone: a
 * promise by what it settles to, an element's attributes as `attributes`, an object spelled in place
 * by its keys, a type the registry gives a stand-in for (`handler`) by that, a type parameter as
 * `value`, and any other type by the last word of its name — `DialogParts` as `parts` — a list's
 * in the plural. Nothing is named where nothing is handed back.
 */
export function returnedName(
    type: string,
    standIn: (type: string) => string | undefined,
): string {
    // A conditional type is named by its branches, as its short form is.
    const asked = topLevel(type, '?')[0]
    if (asked !== undefined) {
        const branches = type.slice(asked + 1)
        const otherwise = topLevel(branches, ':')[0] ?? branches.length
        return joined(
            [
                returnedName(branches.slice(0, otherwise), standIn),
                returnedName(branches.slice(otherwise + 1), standIn),
            ],
            ' | ',
        )
    }
    const members = splitTop(type.trim(), '|').filter(
        (one) => !/^(Record<string, never>|undefined|null)$/.test(one),
    )
    if (members.length === 0) return type.trim()
    if (members.length > 1)
        return joined(
            members.map((one) => returnedName(one, standIn)),
            ' | ',
        )
    let text = (members[0] as string).replace(/^readonly\s+/, '')
    if (/^(void|undefined|never|null)$/.test(text)) return text
    if (text.endsWith('[]'))
        return `${returnedName(text.slice(0, -2), standIn)}s`
    if (text.startsWith('{')) {
        const keys = splitTop(text.slice(1, -1), ';').flatMap((member) =>
            splitTop(member, ','),
        )
        const attributes = keys.every((key) =>
            ATTRIBUTE_KEY.test(key.replace(/^readonly\s+/, '')),
        )
        return attributes ? 'attributes' : shortType(text, false)
    }
    if (text.startsWith('(')) return shortType(text, false)
    const generic = text.indexOf('<')
    const name = generic > 0 ? text.slice(0, generic) : text
    if (/^(Promise|PromiseLike)$/.test(name) && generic > 0)
        return returnedName(text.slice(generic + 1, -1), standIn)
    const stood = standIn(name)
    if (stood !== undefined) return stood
    if (/^(Uint8Array|ArrayBuffer|Blob)$/.test(name)) return 'bytes'
    if (/^[A-Z]$/.test(name)) return 'value'
    if (!/^[A-Z]/.test(name)) return name
    const words = name.match(/[A-Z][a-z0-9]*|[a-z0-9]+/g) ?? [name]
    return (words.at(-1) as string).toLowerCase()
}

/** The parameters of the call a signature is, each as declared, or `undefined` for one that is not a call. */
function parametersIn(code: string): string[] | undefined {
    let callable = code.trim()
    if (callable.startsWith('<'))
        callable = callable.slice(closing(callable, 0) + 1).trim()
    if (!callable.startsWith('(')) return undefined
    const end = closing(callable, 0)
    if (
        !callable
            .slice(end + 1)
            .trim()
            .startsWith('=>')
    )
        return undefined
    return splitTop(callable.slice(1, end), ',')
}

/** A declared parameter's type, in short form, or `''` where it declares none. */
function typeOf(declared: string): string {
    const colon = topLevel(declared, ':')[0]
    return colon === undefined ? '' : shortType(declared.slice(colon + 1))
}

function closes(text: string, at: number): boolean {
    const char = text[at] as string
    return CLOSERS.includes(char) && !(char === '>' && text[at - 1] === '=')
}

/** The index of each top-level occurrence of `separator` in `text`, outside brackets and quotes. */
function topLevel(text: string, separator: string): number[] {
    const found: number[] = []
    let depth = 0
    let quote: string | undefined
    for (let at = 0; at < text.length; at += 1) {
        const char = text[at] as string
        if (quote !== undefined) {
            if (char === quote) quote = undefined
            continue
        }
        if (char === "'" || char === '"') quote = char
        else if (OPENERS.includes(char)) depth += 1
        else if (closes(text, at)) depth -= 1
        else if (depth === 0 && text.startsWith(separator, at)) found.push(at)
    }
    return found
}

function splitTop(text: string, separator: string): string[] {
    const parts: string[] = []
    let start = 0
    for (const at of topLevel(text, separator)) {
        parts.push(text.slice(start, at))
        start = at + separator.length
    }
    parts.push(text.slice(start))
    const kept: string[] = []
    for (const part of parts) if (part.trim() !== '') kept.push(part.trim())
    return kept
}

/** The index of the bracket closing the one opening `text` at `from`. */
function closing(text: string, from: number): number {
    let depth = 0
    for (let at = from; at < text.length; at += 1) {
        if (OPENERS.includes(text[at] as string)) depth += 1
        else if (closes(text, at)) {
            depth -= 1
            if (depth === 0) return at
        }
    }
    return -1
}

/** The index of the bracket opening the one that closes `text`. */
function opening(text: string): number {
    let depth = 0
    for (let at = text.length - 1; at >= 0; at -= 1) {
        if (closes(text, at)) depth += 1
        else if (OPENERS.includes(text[at] as string)) {
            depth -= 1
            if (depth === 0) return at
        }
    }
    return -1
}

/** A parameter or a generic's declared name, its type, default and constraint left out. */
function nameOf(declared: string): string {
    const colon = topLevel(declared, ':')[0]
    const named = colon === undefined ? declared : declared.slice(0, colon)
    return named.split(/\s+extends\s+|\s*=\s*/)[0]?.trim() ?? named
}

/** `(a: A, b?: B)` with each type in short form, or by its names alone where `typed` is false. */
function parametersOf(list: string, typed: boolean): string {
    const names: string[] = []
    for (const one of splitTop(list, ',')) {
        const type = typed ? typeOf(one) : ''
        names.push(type === '' ? nameOf(one) : `${nameOf(one)}: ${type}`)
    }
    return `(${names.join(', ')})`
}

/** An object member by its key, a method's or a call's by its parameters. */
function memberOf(member: string): string {
    const colon = topLevel(member, ':')[0]
    const head = (colon === undefined ? member : member.slice(0, colon)).trim()
    if (!head.endsWith(')')) return head
    const open = opening(head)
    return `${head.slice(0, open).replace(/<.*>$/, '')}${parametersOf(head.slice(open + 1, -1), false)}`
}

function joined(parts: string[], separator: string): string {
    return [...new Set(parts)].join(separator)
}

function shortType(
    source: string,
    typed = true,
    standIn: (type: string) => string | undefined = () => undefined,
): string {
    const text = source.trim()

    const assigned = topLevel(text, '=').find((at) => text[at + 1] !== '>')
    if (assigned !== undefined)
        return `${shortType(text.slice(0, assigned))} = ${shortType(text.slice(assigned + 1))}`

    let callable = text
    // The call's own type parameters, by name: shown where the short form names them, so a type it
    // reads by (`Args`, `Result`) says where it comes from.
    let declared: string[] = []
    if (callable.startsWith('<')) {
        const end = closing(callable, 0)
        const after = callable.slice(end + 1).trim()
        if (after !== '' && !after.startsWith('('))
            return shortType(after, typed)
        if (after !== '') {
            declared = splitTop(callable.slice(1, end), ',').map((one) =>
                nameOf(one).replace(/^const\s+/, ''),
            )
            callable = after
        }
    }
    if (callable.startsWith('(')) {
        const end = closing(callable, 0)
        const rest = callable.slice(end + 1).trim()
        if (rest.startsWith('=>')) {
            if (!typed)
                return `${parametersOf(callable.slice(1, end), false)} => ${returnedName(rest.slice(2), standIn)}`
            const call = `${parametersOf(callable.slice(1, end), typed)} => ${shortType(rest.slice(2), typed)}`
            const named: string[] = []
            for (const name of declared)
                if (new RegExp(`\\b${name}\\b`).test(call)) named.push(name)
            return named.length === 0 ? call : `<${named.join(', ')}>${call}`
        }
    }

    const asked = topLevel(text, '?')[0]
    if (asked !== undefined) {
        const branches = text.slice(asked + 1)
        const otherwise = topLevel(branches, ':')[0] ?? branches.length
        return joined(
            [
                shortType(branches.slice(0, otherwise)),
                shortType(branches.slice(otherwise + 1)),
            ],
            ' | ',
        )
    }

    const members = splitTop(text, '|')
    if (members.length > 1)
        return joined(
            members.map((one) => shortType(one, typed)),
            ' | ',
        )
    const parts = splitTop(text, '&')
    if (parts.length > 1)
        return joined(
            parts.map((one) => shortType(one, typed)),
            ' & ',
        )

    if (/^\w+\s+is\s/.test(text)) return 'boolean'
    const prefix = /^(readonly|keyof|typeof|unique|interface|class)\s+/.exec(
        text,
    )
    if (prefix) return `${prefix[1]} ${shortType(text.slice(prefix[0].length))}`

    if (text.endsWith('}')) {
        const open = opening(text)
        const named = text.slice(0, open).trim()
        const keys: string[] = []
        for (const member of splitTop(text.slice(open + 1, -1), ';'))
            for (const one of splitTop(member, ',')) keys.push(memberOf(one))
        const body = keys.length === 0 ? '{}' : `{ ${joined(keys, ', ')} }`
        return named === '' ? body : `${named} ${body}`
    }
    if (text.endsWith(']') && !text.startsWith('[')) {
        const open = opening(text)
        return `${shortType(text.slice(0, open))}[${text.slice(open + 1, -1).trim()}]`
    }
    if (text.startsWith('(') && closing(text, 0) === text.length - 1)
        return `(${shortType(text.slice(1, -1))})`
    if (text.startsWith('[') && closing(text, 0) === text.length - 1)
        return `[${splitTop(text.slice(1, -1), ',')
            .map((one) => shortType(one, typed))
            .join(', ')}]`

    const generic = text.indexOf('<')
    if (generic > 0 && closing(text, generic) === text.length - 1) {
        const name = text.slice(0, generic)
        const given = splitTop(text.slice(generic + 1, -1), ',')
        const declared = given.some(
            (one) => topLevel(one, '=').length > 0 || /\sextends\s/.test(one),
        )
        const names = given.map((one) =>
            declared ? nameOf(one) : shortType(one),
        )
        const spelled = `${name}<${names.join(', ')}>`
        return declared || spelled.length <= GENERIC_LENGTH
            ? spelled
            : `${name}<…>`
    }
    return text
}

/** A full signature an app reads by calling: a function, an object of calls, or a callable value. */
const CALLED =
    /^`(?:\(|<[^`]*?>\s*\(|\{\s*\(|(?:Reactive|Rpc|Keyed|Middleware)\b)/

/**
 * Whether a row directly under a REGISTRY section is in the page's Syntax (40.32): the name the page
 * documents, or a name that is not a type and is called. Every other row is in the page's Types alone.
 */
export function inSyntax(
    name: string,
    signature: string,
    section: string,
): boolean {
    const names = [...name.matchAll(/`([^`]+)`/g)].map((match) => match[1])
    const documented = [...section.matchAll(/`([^`]+)`/g)].map(
        (match) => match[1],
    )
    if (names.length > 0 && names.every((one) => documented.includes(one)))
        return true
    const last = names[0]?.split('.').at(-1) ?? ''
    return !/^[A-Z][a-z]/.test(last) && CALLED.test(signature)
}

/**
 * A call's parameters typed by a name or by an object spelled in place: `options: Name<…>` by
 * `Name`, `options?: { a: A }` by its braces. A parameter typed anything else is left out.
 */
export function parametersTyped(
    signature: string,
): { parameter: string; type: string }[] {
    const code = /`([^`]+)`/.exec(signature)?.[1]
    const typed: { parameter: string; type: string }[] = []
    for (const declared of (code === undefined
        ? undefined
        : parametersIn(code)) ?? []) {
        const colon = topLevel(declared, ':')[0]
        if (colon === undefined) continue
        const type = typeNamedOrSpelled(declared.slice(colon + 1))
        if (type !== undefined)
            typed.push({ parameter: nameOf(declared), type })
    }
    return typed
}

/** A type by its bare name — `Name` of `readonly Name<…>` — or an object spelled in place, whole. */
function typeNamedOrSpelled(written: string): string | undefined {
    const type = written.trim()
    if (type.startsWith('{') && closing(type, 0) === type.length - 1)
        return type
    return /^(?:readonly\s+)?(\w+)(?:<.*>)?$/s.exec(type)?.[1]
}

/**
 * The type a call's signature cell returns: by its bare name — `Tabs` of `(…) => Tabs<Item>` — or
 * an object spelled in place, whole; a list's by its item's, `[]` after it — `LabelRun[]` of
 * `readonly LabelRun[]`. `undefined` where the cell is not a call or returns none of these.
 */
export function returnTyped(signature: string): string | undefined {
    let callable = /`([^`]+)`/.exec(signature)?.[1]?.trim()
    if (callable === undefined) return undefined
    if (callable.startsWith('<'))
        callable = callable.slice(closing(callable, 0) + 1).trim()
    if (!callable.startsWith('(')) return undefined
    const after = callable.slice(closing(callable, 0) + 1).trim()
    if (!after.startsWith('=>')) return undefined
    const returned = after.slice(2).trim()
    const item = /^(?:readonly\s+)?(\w+)(?:<.*>)?\[\]$/s.exec(returned)?.[1]
    return item === undefined ? typeNamedOrSpelled(returned) : `${item}[]`
}

/**
 * The members of the object type a signature cell spells — `{ a: A; b?(x: X): B }`, behind a generic's
 * parameters or `Name<…> =` where it has them — each by its key and its type in full, a method's as an
 * arrow. `undefined` for a cell spelling anything else.
 */
export function membersOf(
    signature: string,
    spelledAs?: (name: string) => string | undefined,
    visiting: ReadonlySet<string> = new Set(),
): { name: string; type: string }[] | undefined {
    let code = /^`([^`]+)`$/.exec(signature.trim())?.[1]?.trim()
    if (code === undefined) return undefined
    const assigned = topLevel(code, '=').find((at) => code?.[at + 1] !== '>')
    if (assigned !== undefined) code = code.slice(assigned + 1).trim()
    if (code.startsWith('<')) code = code.slice(closing(code, 0) + 1).trim()
    // An intersection of objects — a named row, `Omit<Name, 'key'>` of one, or one spelled here — is
    // the members of each in order, a later one standing for an earlier of its name as it narrows it.
    const parts = splitTop(code, '&')
    if (parts.length > 1 || !code.startsWith('{')) {
        if (spelledAs === undefined) return undefined
        // Keyed by the bare name, so `side` and `side?` are one member, the later spelling kept.
        const merged = new Map<string, { name: string; type: string }>()
        for (const part of parts) {
            const members = partMembers(part, spelledAs, visiting)
            if (members === undefined) return undefined
            for (const member of members) {
                const bare = member.name.replace(/\?$/, '')
                merged.delete(bare)
                merged.set(bare, member)
            }
        }
        return [...merged.values()]
    }
    if (closing(code, 0) !== code.length - 1) return undefined
    const members: { name: string; type: string }[] = []
    for (const member of splitTop(code.slice(1, -1), ';')) {
        const colon = topLevel(member, ':')[0]
        // A member is read by its key: `readonly` is the Types' to say, and a getter reads as the
        // property it is.
        const head = (colon === undefined ? member : member.slice(0, colon))
            .trim()
            .replace(/^readonly\s+/, '')
        // A mapped type's `[K in keyof T]` names no member of its own: the object has none to list.
        if (/^\[.+\s+in\s+/.test(head)) continue
        const getter = /^get\s+(\w+)\(\)$/.exec(head)?.[1]
        if (getter !== undefined) {
            members.push({
                name: getter,
                type: colon === undefined ? '' : member.slice(colon + 1).trim(),
            })
            continue
        }
        if (!head.endsWith(')')) {
            members.push({
                // A quoted key is the key: `'Function'` is `Function`.
                name: head.replace(/^(['"])(.*)\1(\??)$/, '$2$3'),
                type: colon === undefined ? '' : member.slice(colon + 1).trim(),
            })
            continue
        }
        const open = opening(head)
        // A call signature has no key, and a type that is called is its signature, not a member.
        if (open === 0) continue
        const returned =
            colon === undefined ? 'void' : member.slice(colon + 1).trim()
        members.push({
            name: head.slice(0, open).replace(/<.*>$/, ''),
            type: `${head.slice(open)} => ${returned}`,
        })
    }
    return members
}

/** The members of one part of an intersection: an object spelled out, a named row's, or `Omit` of one. */
function partMembers(
    part: string,
    spelledAs: (name: string) => string | undefined,
    visiting: ReadonlySet<string>,
): { name: string; type: string }[] | undefined {
    if (part.startsWith('{')) return membersOf(`\`${part}\``)
    const omitted = /^Omit<(\w+),\s*(.+)>$/s.exec(part)
    const name = omitted?.[1] ?? /^\w+$/.exec(part)?.[0]
    // Two rows spelling each other have no members to show, rather than a stack with no floor.
    if (name === undefined || visiting.has(name)) return undefined
    const spelled = spelledAs(name)
    const members =
        spelled === undefined
            ? undefined
            : membersOf(spelled, spelledAs, new Set([...visiting, name]))
    if (members === undefined || omitted === null) return members
    const dropped = new Set<string>()
    for (const key of (omitted[2] ?? '').matchAll(/'([^']+)'/g))
        dropped.add(key[1] as string)
    const kept: { name: string; type: string }[] = []
    for (const member of members)
        if (!dropped.has(member.name.replace(/\?$/, ''))) kept.push(member)
    return kept
}
