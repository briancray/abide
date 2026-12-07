import { escapeHtml } from './escapeHtml.ts'

// A compact highlighter: enough to make a snippet scannable, not a parser. Order in the alternation
// is the precedence — a keyword inside a string stays a string.
const TOKEN =
    /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|('[^'\n]*'|"[^"\n]*"|`[^`]*`)|(\{[#:/][a-zA-Z]*)|(<\/?[a-zA-Z][\w-]*)|\b(import|from|export|const|let|return|async|await|function|if|else|new|typeof|of|in|true|false|null|undefined)\b|\b(\d[\d_]*)\b/g

const TOKEN_CLASS = ['comment', 'string', 'block', 'tag', 'key', 'num']

/** The code as escaped HTML, each token wrapped in a `t-<class>` span. */
export function highlight(code: string): string {
    let html = ''
    let last = 0
    TOKEN.lastIndex = 0
    for (let match = TOKEN.exec(code); match; match = TOKEN.exec(code)) {
        html += escapeHtml(code.slice(last, match.index))
        let group = 0
        for (let index = 1; index < match.length; index += 1)
            if (match[index] !== undefined) {
                group = index
                break
            }
        html += `<span class="t-${TOKEN_CLASS[group - 1]}">${escapeHtml(match[0])}</span>`
        last = match.index + match[0].length
    }
    return html + escapeHtml(code.slice(last))
}

/**
 * The language a file's path names, 40.17: its file name's extension, or where the name has none — a
 * `Dockerfile`, a `Makefile` — the name itself, lowercased, as a fence spells either.
 */
export function languageOf(path: string): string {
    const name = path.slice(path.lastIndexOf('/') + 1)
    const dot = name.lastIndexOf('.')
    return dot === -1 ? name.toLowerCase() : name.slice(dot + 1)
}

/** What a caption marks a slice of a file with, which is never part of its path. */
export const EXCERPT = ' — excerpt'
