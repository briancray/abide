/**
 * `text` as one single-quoted POSIX shell word: a `'` inside closes the quote, is escaped, and
 * reopens it.
 */
export function shellQuoted(text: string): string {
    return `'${text.replaceAll("'", "'\\''")}'`
}
