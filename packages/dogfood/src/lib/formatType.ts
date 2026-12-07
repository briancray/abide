// A TYPE LAID OUT AS IT WOULD BE WRITTEN: an object type too long for a line opens, a member to a
// line, indented a level deeper than the line it opens on. Only the whitespace around what is there
// moves — a space after `{` and `;` becomes a break and an indent, the space before `}` a break — so
// the type collapsed back to single spaces is the one REGISTRY spells, and a page's markdown twin,
// which collapses it, reads it as written.

import { closing, splitTop } from './brackets.ts'

const INDENT = '    '
// The longest an object's members run on one line before the object opens.
const WIDTH = 56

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
            out += `{\n${splitTop(inner, ';')
                .map((member) => deeper + formatType(member, deeper))
                .join(';\n')}\n${indent}}`
        }
        at = end + 1
    }
    return out
}
