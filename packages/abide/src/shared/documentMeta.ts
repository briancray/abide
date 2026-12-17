// READ ONCE PER DOCUMENT. A document abide did not render carries no `<meta>`, and a selector that
// finds nothing has walked the whole document to say so — `url()` in a `{#for}` row paid that per
// row, 10.3 ms against 1.4 ms for a 1000-row build in chromium. The server writes each tag ahead of
// the script, so the first read already sees the answer every later one would.
const READ = new Map<string, string>()

/** The `content` of the document's `<meta name>`, or `''` where it carries none or there is no document. */
export function documentMeta(name: string): string {
    if (typeof document === 'undefined') return ''
    let content = READ.get(name)
    if (content === undefined) {
        content =
            document
                .querySelector(`meta[name="${name}"]`)
                ?.getAttribute('content') ?? ''
        READ.set(name, content)
    }
    return content
}
