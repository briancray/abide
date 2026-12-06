// A SIGNATURE AS A PAGE SETS IT (40.62): its parameters' names in the code's own ink, and every type
// around them in a hue of its own, so a reader tells a name from its type at a glance. A type REGISTRY documents
// is a link to where it does. What the markup holds is the signature's text and nothing else, so a
// page's markdown twin, which reads a `code`'s text, reads the signature as written.

import { escapeHtml } from './escapeHtml.ts'

const OPENERS = '(<[{'
const CLOSERS = ')>]}'
const WORD = /[A-Za-z_$][\w$]*/y

/** The next character past `at` that is not a space, or `''` at the end. */
function nextSignificant(code: string, at: number): string {
    for (let index = at; index < code.length; index += 1)
        if (code[index] !== ' ') return code[index] as string
    return ''
}

/** The last character before `at` that is not a space, or `''` at the start. */
function previousSignificant(code: string, at: number): string {
    for (let index = at - 1; index >= 0; index -= 1)
        if (code[index] !== ' ') return code[index] as string
    return ''
}

/**
 * `code`, a signature, as HTML: each parameter's name in a `sig-name` span, everything else as it
 * stands, and each word `hrefOf` places a link to it.
 */
export function signatureMarkup(
    code: string,
    hrefOf: (name: string) => string | undefined,
): string {
    const open: string[] = []
    let html = ''
    let at = 0
    while (at < code.length) {
        WORD.lastIndex = at
        const word = WORD.exec(code)?.[0]
        if (word === undefined) {
            const char = code[at] as string
            if (OPENERS.includes(char)) open.push(char)
            else if (CLOSERS.includes(char) && !(char === '>' && code[at - 1] === '='))
                open.pop()
            html += escapeHtml(char)
            at += 1
            continue
        }
        const after = code[at + word.length] === '?' ? at + word.length + 1 : at + word.length
        // A parameter's name: in a call's parentheses, first in its slot, and declared there.
        const named =
            open.at(-1) === '(' &&
            ['(', ','].includes(previousSignificant(code, at)) &&
            [':', ',', ')'].includes(nextSignificant(code, after))
        const href = named ? undefined : hrefOf(word)
        html += named
            ? `<span class="sig-name">${word}</span>`
            : href === undefined
              ? word
              : `<a href="${escapeHtml(href)}">${word}</a>`
        at += word.length
    }
    return html
}
