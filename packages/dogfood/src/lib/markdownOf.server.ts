// A DOCS PAGE AS MARKDOWN, read off the page the app rendered: the `.md` twin a reader downloads and
// `abide.md` strings together. Derived from the HTML rather than written twice, so the words have one
// home — the page — and the twin cannot say something the page does not.
//
// A READER FOR THE MARKUP `Doc` AND ITS PARTS WRITE, not for HTML at large: headings, prose, lists,
// tables, and code under a caption.

import { isPagelessAddress, markdownAddressOf } from './sitePages.ts'
import { VOID_ELEMENTS } from './VOID_ELEMENTS.ts'

const ENTITIES: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    '#39': "'",
    nbsp: ' ',
    larr: '←',
    rarr: '→',
}

function decoded(text: string): string {
    return text.replace(/&(#\d+|#x[\da-f]+|\w+);/gi, (whole, name: string) => {
        if (name in ENTITIES) return ENTITIES[name] as string
        if (name.startsWith('#x'))
            return String.fromCodePoint(Number.parseInt(name.slice(2), 16))
        if (name.startsWith('#'))
            return String.fromCodePoint(Number(name.slice(1)))
        return whole
    })
}

type Element = {
    tag: string
    attributes: Record<string, string>
    children: Node[]
}
type Node = Element | string

const TOKEN =
    /<!--[\s\S]*?-->|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s=>]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]*))?)*)\s*\/?>|[^<]+/g
const ATTRIBUTE = /([^\s=>]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s>]*)))?/g

/** The markup as a tree. Comments — the anchors hydration walks — are dropped. */
function parse(html: string): Element {
    const root: Element = { tag: '', attributes: {}, children: [] }
    const open: Element[] = [root]
    for (const match of html.matchAll(TOKEN)) {
        const [whole, closing, opening, attributes] = match
        const parent = open[open.length - 1] as Element
        if (whole.startsWith('<!--')) continue
        if (closing !== undefined) {
            for (let at = open.length - 1; at > 0; at -= 1)
                if ((open[at] as Element).tag === closing.toLowerCase()) {
                    open.length = at
                    break
                }
            continue
        }
        if (opening === undefined) {
            parent.children.push(decoded(whole))
            continue
        }
        const element: Element = {
            tag: opening.toLowerCase(),
            attributes: {},
            children: [],
        }
        for (const [, name, double, single, bare] of (
            attributes ?? ''
        ).matchAll(ATTRIBUTE))
            element.attributes[name as string] = decoded(
                double ?? single ?? bare ?? '',
            )
        parent.children.push(element)
        if (!VOID_ELEMENTS.has(element.tag) && !whole.endsWith('/>'))
            open.push(element)
    }
    return root
}

function classes(element: Element): string[] {
    return (element.attributes.class ?? '').split(/\s+/)
}

function find(
    element: Element,
    matches: (node: Element) => boolean,
): Element | undefined {
    for (const child of element.children) {
        if (typeof child === 'string') continue
        if (matches(child)) return child
        const found = find(child, matches)
        if (found !== undefined) return found
    }
    return undefined
}

function textOf(node: Node): string {
    if (typeof node === 'string') return node
    let text = ''
    for (const child of node.children) text += textOf(child)
    return text
}

/** Whether `href` is an address of this site, which every one the app writes carries the mount of (16.10). */
function isUnder(href: string, mount: string): boolean {
    return href.startsWith(`${mount}/`) && !href.startsWith('//')
}

/** A link to a page, as a link to its markdown twin — so the download reads without the site. */
function twinOf(href: string, mount: string): string {
    if (!isUnder(href, mount) || /\.\w+(#|$)/.test(href)) return href
    const [path, hash] = href.slice(mount.length).split('#')
    const twin = mount + markdownAddressOf(path?.replace(/\/$/, '') || '/')
    return hash === undefined ? twin : `${twin}#${hash}`
}

/** Inline markup as markdown, its whitespace collapsed as the browser collapses it. */
function inline(node: Node, mount: string): string {
    if (typeof node === 'string') return node.replace(/\s+/g, ' ')
    const inner = (): string => {
        let text = ''
        for (const child of node.children) text += inline(child, mount)
        return text
    }
    switch (node.tag) {
        case 'code':
            return `\`${textOf(node)}\``
        case 'strong':
        case 'b':
            return `**${inner()}**`
        case 'em':
            return `*${inner()}*`
        case 'a': {
            // An address with no page has no twin, so a twin read where it lies keeps its words and
            // drops a link nobody could follow.
            const href = node.attributes.href ?? ''
            const path = href.split(/[?#]/)[0] as string
            if (
                isUnder(href, mount) &&
                !/\.\w+$/.test(path) &&
                isPagelessAddress(path.slice(mount.length))
            )
                return inner()
            return `[${inner()}](${twinOf(href, mount)})`
        }
        case 'br':
            return '\n'
        default:
            return inner()
    }
}

/** A `<pre>` as a fence, in the language its code's class names. */
function fence(
    caption: string,
    pre: Element | undefined,
    twin?: string,
): string {
    const code = pre && find(pre, (node) => node.tag === 'code')
    const language =
        /\blanguage-(\w+)/.exec(code?.attributes.class ?? '')?.[1] ?? ''
    // A block's own twin, where it names one: the part of what it shows that holds whatever the render.
    const text = twin ?? (pre === undefined ? '' : textOf(pre))
    return `\`\`\`${language}${caption ? ` ${caption}` : ''}\n${text.replace(/\n$/, '')}\n\`\`\``
}

/** Block markup as markdown blocks. */
function blocks(element: Element, out: string[], mount: string): void {
    for (const child of element.children) {
        if (typeof child === 'string') {
            if (child.trim() !== '') out.push(child.trim())
            continue
        }
        // An example's running result is what its fence above says, drawn: it has no text of its own.
        if (child.attributes['data-result'] !== undefined) continue
        switch (child.tag) {
            case 'h1':
            case 'h2':
            case 'h3':
                out.push(
                    `${'#'.repeat(Number(child.tag[1]))} ${inline(child, mount).trim()}`,
                )
                break
            case 'p':
                out.push(inline(child, mount).trim())
                break
            case 'ul':
            case 'ol': {
                let list = ''
                let index = 1
                for (const item of child.children) {
                    if (typeof item === 'string') continue
                    list += `${child.tag === 'ul' ? '-' : `${index}.`} ${inline(item, mount).trim()}\n`
                    index += 1
                }
                out.push(list.trimEnd())
                break
            }
            case 'table': {
                const rows: string[][] = []
                // A row of detail — a case's code under its title — is not a row of the table: what
                // it holds follows the table, a block of its own.
                const details: Element[] = []
                const walk = (node: Element): void => {
                    for (const part of node.children) {
                        if (typeof part === 'string') continue
                        if (
                            part.tag === 'tr' &&
                            part.attributes['data-detail'] !== undefined
                        )
                            details.push(part)
                        else if (part.tag === 'tr') {
                            const cells: string[] = []
                            for (const cell of part.children)
                                if (typeof cell !== 'string')
                                    // A cell is one line: a type laid out over lines is read as spelled.
                                    cells.push(
                                        inline(cell, mount)
                                            .replace(/\s+/g, ' ')
                                            .trim()
                                            .replaceAll('|', '\\|'),
                                    )
                            rows.push(cells)
                        } else walk(part)
                    }
                }
                walk(child)
                // A table with no header is a list laid out in columns (Rules, See also): a row an item,
                // its cells read in turn.
                if (find(child, (node) => node.tag === 'thead') === undefined) {
                    if (rows.length > 0)
                        out.push(
                            rows
                                .map(
                                    (row) =>
                                        `- ${row.join(' — ').replaceAll('\\|', '|')}`,
                                )
                                .join('\n'),
                        )
                    for (const detail of details) blocks(detail, out, mount)
                    break
                }
                const [head, ...body] = rows
                if (head === undefined) break
                let table = `| ${head.join(' | ')} |\n|${' --- |'.repeat(head.length)}`
                for (const row of body) table += `\n| ${row.join(' | ')} |`
                out.push(table)
                for (const detail of details) blocks(detail, out, mount)
                break
            }
            case 'blockquote':
                out.push(`> ${inline(child, mount).trim()}`)
                break
            case 'aside':
                out.push(`> [!TIP]\n> ${inline(child, mount).trim()}`)
                break
            case 'pre':
                out.push(fence('', child))
                break
            case 'figure':
                // The caption as written — a path or a side word — rather than as shown.
                out.push(
                    fence(
                        child.attributes['data-caption'] ?? '',
                        find(child, (node) => node.tag === 'pre'),
                        child.attributes['data-twin'],
                    ),
                )
                break
            case 'header':
            case 'footer':
                break
            default:
                blocks(child, out, mount)
        }
    }
}

/**
 * The page at `html` as markdown: its title, intent, and everything its `main` holds. `mount` is the path
 * the site is served below, which the page's own links carry and a twin's link keeps.
 */
export function markdownOf(html: string, mount = ''): string {
    const tree = parse(html)
    const main = find(tree, (node) => node.attributes.id === 'content')
    if (main === undefined) return ''
    // The header holding the title: the page's sticky trail is a header too, and says nothing a
    // twin carries.
    const header = find(
        main,
        (node) =>
            node.tag === 'header' &&
            find(node, (inner) => inner.tag === 'h1') !== undefined,
    )
    const out: string[] = []
    const title = header && find(header, (node) => node.tag === 'h1')
    const intent =
        header && find(header, (node) => classes(node).includes('intent'))
    if (title !== undefined) out.push(`# ${inline(title, mount).trim()}`)
    if (intent !== undefined) out.push(`*${inline(intent, mount).trim()}*`)
    blocks(main, out, mount)
    return `${out.join('\n\n')}\n`
}
