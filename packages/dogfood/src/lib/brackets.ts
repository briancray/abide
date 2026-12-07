// A TYPE'S TEXT WALKED BY ITS BRACKETS: what the signature and type readers share to find a bracket's
// partner and to split at a separator outside every bracket and quote. A `>` after `=` is an arrow's,
// never a closing angle.

export const OPENERS = '(<[{'
export const CLOSERS = ')>]}'

function isQuote(char: string): boolean {
    return char === "'" || char === '"' || char === '`'
}

/** Whether the character at `at` closes a bracket: an arrow's `>` does not. */
export function closes(text: string, at: number): boolean {
    const char = text[at] as string
    return CLOSERS.includes(char) && !(char === '>' && text[at - 1] === '=')
}

/** The index of each top-level occurrence of `separator` in `text`, outside brackets and quotes. */
export function topLevel(text: string, separator: string): number[] {
    const found: number[] = []
    let depth = 0
    let quote: string | undefined
    for (let at = 0; at < text.length; at += 1) {
        const char = text[at] as string
        if (quote !== undefined) {
            if (char === quote) quote = undefined
            continue
        }
        if (isQuote(char)) quote = char
        else if (OPENERS.includes(char)) depth += 1
        else if (closes(text, at)) depth -= 1
        else if (depth === 0 && text.startsWith(separator, at)) found.push(at)
    }
    return found
}

/** `text` split at each top-level `separator`, each part trimmed and the empty ones left out. */
export function splitTop(text: string, separator: string): string[] {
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

/** The index of the bracket closing the one at `from`, quotes passed over, or `-1`. */
export function closing(text: string, from: number): number {
    let depth = 0
    let quote: string | undefined
    for (let at = from; at < text.length; at += 1) {
        const char = text[at] as string
        if (quote !== undefined) {
            if (char === quote) quote = undefined
            continue
        }
        if (isQuote(char)) quote = char
        else if (OPENERS.includes(char)) depth += 1
        else if (closes(text, at)) {
            depth -= 1
            if (depth === 0) return at
        }
    }
    return -1
}

/** The index of the bracket opening the one that closes `text`, or `-1`. */
export function opening(text: string): number {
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
