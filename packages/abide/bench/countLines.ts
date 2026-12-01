// LINES OF CODE — CODE LINES ONLY. Blank lines and comment-only lines are not what a reader is being
// asked to compare, and counting them makes the ratio a function of how a file was
// laid out.

/** Matches a line a comment opens. A block's other lines are `inBlock`'s, so `*[Symbol.iterator]()` is code. */
const COMMENT_OPENS = /^\s*\/[/*]/

/** Counts the code lines across `files`, each resolved against `directory`. */
export async function countLines(
    directory: URL,
    files: string[],
): Promise<number> {
    let lines = 0
    for (const name of files)
        lines += codeLinesOf(await Bun.file(new URL(name, directory)).text())
    return lines
}

/** Counts the lines of `text` that are neither blank nor comment-only. */
function codeLinesOf(text: string): number {
    let lines = 0
    // A `/* */` BODY IS STILL A COMMENT even when its lines do not start with `*`.
    // The per-line test alone counts the prose inside one as code, which makes the
    // ratio a function of which comment style an arm was written in.
    let inBlock = false
    for (const line of text.split('\n')) {
        const trimmed = line.trim()
        if (trimmed === '') continue
        if (inBlock) {
            if (trimmed.includes('*/')) inBlock = false
            continue
        }
        if (COMMENT_OPENS.test(line)) {
            if (trimmed.startsWith('/*') && !trimmed.includes('*/'))
                inBlock = true
            continue
        }
        lines += 1
    }
    return lines
}
