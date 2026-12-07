// A TYPE LAID OUT AS IT WOULD BE WRITTEN: an object type too long for a line opens, a member to a
// line, indented a level deeper than the line it opens on. Only the whitespace around what is there
// moves — a space after `{` and `;` becomes a break and an indent, the space before `}` a break — so
// the type collapsed back to single spaces is the one REGISTRY spells, and a page's markdown twin,
// which collapses it, reads it as written.

const INDENT = '    '
// The longest an object's members run on one line before the object opens.
const WIDTH = 56

const OPENERS = '([{<'
const CLOSERS = ')]}>'

/** The index of the bracket closing the one at `from`, quotes and arrows passed over. */
function closing(text: string, from: number): number {
    let depth = 0
    let quote: string | undefined
    for (let at = from; at < text.length; at += 1) {
        const char = text[at] as string
        if (quote !== undefined) {
            if (char === quote) quote = undefined
            continue
        }
        if (char === "'" || char === '"' || char === '`') quote = char
        else if (OPENERS.includes(char)) depth += 1
        else if (
            CLOSERS.includes(char) &&
            !(char === '>' && text[at - 1] === '=')
        ) {
            depth -= 1
            if (depth === 0) return at
        }
    }
    return -1
}

/** `text` split at each top-level `;`, quotes and brackets passed over. */
function members(text: string): string[] {
    const parts: string[] = []
    let depth = 0
    let quote: string | undefined
    let start = 0
    for (let at = 0; at < text.length; at += 1) {
        const char = text[at] as string
        if (quote !== undefined) {
            if (char === quote) quote = undefined
            continue
        }
        if (char === "'" || char === '"' || char === '`') quote = char
        else if (OPENERS.includes(char)) depth += 1
        else if (
            CLOSERS.includes(char) &&
            !(char === '>' && text[at - 1] === '=')
        )
            depth -= 1
        else if (char === ';' && depth === 0) {
            parts.push(text.slice(start, at))
            start = at + 1
        }
    }
    parts.push(text.slice(start))
    return parts.map((part) => part.trim()).filter((part) => part !== '')
}

/** `type` laid out over lines, its long object types opened a member to a line. */
export function formatType(type: string, indent = ''): string {
    let out = ''
    let at = 0
    while (at < type.length) {
        const char = type[at] as string
        if (char === "'" || char === '"' || char === '`') {
            const end = type.indexOf(char, at + 1)
            const stop = end === -1 ? type.length : end + 1
            out += type.slice(at, stop)
            at = stop
            continue
        }
        if (char !== '{') {
            out += char
            at += 1
            continue
        }
        const end = closing(type, at)
        if (end === -1) {
            out += type.slice(at)
            break
        }
        const inner = type.slice(at + 1, end)
        if (
            inner.trim().length <= WIDTH ||
            !inner.startsWith(' ') ||
            !inner.endsWith(' ')
        ) {
            out += `{${formatType(inner, indent)}}`
        } else {
            const deeper = indent + INDENT
            out += `{\n${members(inner)
                .map((member) => deeper + formatType(member, deeper))
                .join(';\n')}\n${indent}}`
        }
        at = end + 1
    }
    return out
}
