// WHAT A NATIVE WINDOW AND ITS PAGE SAY TO EACH OTHER, one spelling for the Mac's window
// (`openNativeWindow`) and the Linux and Windows ones' (`windowDriver`): each runs these scripts in its
// own web view, and nothing here reaches a platform's library.

/** A bridge message's kind — its first word — and the rest of it, `''` where there is none. */
export function kindAndRest(body: string): [kind: string, rest: string] {
    const space = body.indexOf(' ')
    return space === -1
        ? [body, '']
        : [body.slice(0, space), body.slice(space + 1)]
}

/** The script that tells a page `detail` as the event `abide:<type>`. */
export function pageEvent(type: string, detail: unknown): string {
    return `dispatchEvent(new CustomEvent('abide:${type}', { detail: ${JSON.stringify(detail)} }))`
}

/** 38.153 — the script that tells a page how much of it the titlebar covers, in pixels. */
export function titlebarScript(height: number, inset: number): string {
    return `document.documentElement.style.setProperty('--abide-titlebar-height','${height}px');document.documentElement.style.setProperty('--abide-titlebar-inset','${inset}px')`
}

/** The page a window opens on before the launcher's first: the last background, or the platform's ground. */
export function blankPage(background: [number, number, number] | null): string {
    return background !== null
        ? `<!doctype html><style>:root{background:rgb(${background.join(' ')})}</style>`
        : '<!doctype html><style>:root{color-scheme:light dark;background:#f5f5f7}@media (prefers-color-scheme:dark){:root{background:#1c1c1e}}</style>'
}
