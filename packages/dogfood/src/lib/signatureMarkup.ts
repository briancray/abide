// A SIGNATURE AS A PAGE SETS IT (40.62): the words of its types in a hue of their own, and its
// parameters' names and the punctuation between — parentheses, arrows, braces — in the code's own
// ink, so a reader tells a name from its type at a glance and the shape reads as code. A type REGISTRY documents
// is a link to where it does. What the markup holds is the signature's text and nothing else, so a
// page's markdown twin, which reads a `code`'s text, reads the signature as written.

import { escapeHtml } from './escapeHtml.ts'

const OPENERS = '(<[{'
const CLOSERS = ')>]}'
const WORD = /[A-Za-z_$][\w$]*/y
// A type's keywords, set as the highlighter sets keywords rather than as types.
const KEYWORDS = new Set([
    'readonly',
    'keyof',
    'typeof',
    'extends',
    'infer',
    'is',
    'unique',
    'asserts',
    'new',
    'get',
    'set',
])

/** The next character past `at` that is not a space, or `''` at the end. */
function nextSignificant(code: string, at: number): string {
    for (let index = at; index < code.length; index += 1)
        if (!/\s/.test(code[index] as string)) return code[index] as string
    return ''
}

/** The last character before `at` that is not a space, or `''` at the start. */
function previousSignificant(code: string, at: number): string {
    for (let index = at - 1; index >= 0; index -= 1)
        if (!/\s/.test(code[index] as string)) return code[index] as string
    return ''
}

/**
 * `code`, a signature, as HTML: each word of a type in a `sig-type` span — a link where `hrefOf`
 * places one — each string literal in a `sig-string` span, and the parameters' names and the
 * punctuation between as they stand.
 */
export function signatureMarkup(
    code: string,
    hrefOf: (name: string) => string | undefined,
): string {
    const open: string[] = []
    let html = ''
    let at = 0
    while (at < code.length) {
        // A string literal is a value a type admits, set in the highlighter's string color whole.
        // A quoted key of an object type is a name, as a bare one is: in the braces, after no `:` or
        // `|` that would make it a value.
        const quote = code[at] as string
        if (quote === "'" || quote === '"') {
            const end = code.indexOf(quote, at + 1)
            const literal = code.slice(at, end === -1 ? code.length : end + 1)
            const keyed =
                open.at(-1) === '{' &&
                ![':', '|', '&', '<', '=', '?', '('].includes(
                    previousSignificant(code, at),
                )
            html += keyed
                ? escapeHtml(literal)
                : `<span class="sig-string">${escapeHtml(literal)}</span>`
            at += literal.length
            continue
        }
        WORD.lastIndex = at
        const word = WORD.exec(code)?.[0]
        if (word === undefined) {
            const char = code[at] as string
            if (OPENERS.includes(char)) open.push(char)
            else if (
                CLOSERS.includes(char) &&
                !(char === '>' && code[at - 1] === '=')
            )
                open.pop()
            html += escapeHtml(char)
            at += 1
            continue
        }
        const after =
            code[at + word.length] === '?'
                ? at + word.length + 1
                : at + word.length
        // A name, not a type: a parameter, first in its slot of a call's parentheses and declared
        // there, or a key of an object type, first in its slot of the braces — `{ status, headers }`,
        // a method's `call(name)` included.
        // A key's modifiers stand before it — `readonly form:`, `get dirty()` — so its slot opens before them.
        const modifiers =
            /(?:^|[\s{;,(])((?:(?:readonly|get|set|static)\s+)+)$/.exec(
                code.slice(0, at),
            )
        const before = previousSignificant(
            code,
            modifiers === null ? at : at - (modifiers[1] as string).length,
        )
        const next = nextSignificant(code, after)
        const named =
            (open.at(-1) === '(' &&
                ['(', ','].includes(before) &&
                [':', ',', ')'].includes(next)) ||
            (open.at(-1) === '{' &&
                ['{', ',', ';'].includes(before) &&
                [':', ',', ';', '}', '('].includes(next))
        if (!named && KEYWORDS.has(word)) {
            html += `<span class="sig-key">${word}</span>`
            at += word.length
            continue
        }
        const href = named ? undefined : hrefOf(word)
        html += named
            ? word
            : href === undefined
              ? `<span class="sig-type">${word}</span>`
              : `<a class="sig-type" href="${escapeHtml(href)}">${word}</a>`
        at += word.length
    }
    return html
}
