// WHAT THE DOCS APP SERVES, read off the app itself: each page's document and its markdown twin, and
// the bundle of all of them. A page is written once, as `index.abide`, and everything here is derived
// from it at run time — so what is gated is the derivation, which fails silently: the page still
// renders and the twin still reads.

import { beforeAll, expect, test } from 'bun:test'

import { withoutExcerpt } from '../src/lib/highlight.ts'
import { markdownOf } from '../src/lib/markdownOf.server.ts'
import { PAGES } from '../src/lib/sitePages.ts'
import {
    docsPages,
    renderedHtml,
    renderedMarkdown,
    servedDocs,
    written,
} from './docsPages.ts'

// EVERY PAGE, LOADED ONCE AHEAD OF THE TESTS: under the parallel gate the first test to ask would pay
// for the whole load against the other suites, inside its own five seconds. The bundle renders every
// page again, one after another, so it is loaded here too.
let bundle = ''
beforeAll(async () => {
    const { base } = await servedDocs()
    const [, , answer] = await Promise.all([
        renderedMarkdown(),
        renderedHtml(),
        Bun.fetch(`${base}/abide.md`),
    ])
    bundle = await answer.text()
}, 60_000)

/** Every route the site has: its pages, and the rulebook a page links each clause it cites into (40.11). */
function routes(): Set<string> {
    const listed = new Set<string>(['/rulebook'])
    for (const page of PAGES) listed.add(page.route)
    return listed
}

// 40.22 — A TWIN IS THE PAGE, READ. Every page's `.md` is what `markdownOf` reads off the document
// the same app serves at the page's address, so the twin cannot say a word the page does not.
// THE REVERT: have `pageMarkdown` write the twin from the page's `SITE` entry — `# title` and its description — rather than read it off the page; 193 pages read as differing where none may.
test("every page's markdown twin is read off the page it renders — 40.22", async () => {
    const twins = await renderedMarkdown()
    const documents = await renderedHtml()
    const differs: string[] = []
    for (const page of await docsPages()) {
        const document = documents.get(page.route) ?? ''
        if (markdownOf(document) !== twins.get(page.route))
            differs.push(page.route)
    }
    expect(differs).toEqual([])
})

// 40.22, 16.10 — BELOW A SUB-PATH A PAGE'S LINKS CARRY THE MOUNT, and its twin's are links all the same.
// THE REVERT: read the `href` with the mount on; `isFramed` takes every one for the CRM's, and 1 link of 3
// is left, the one off the site.
test("a twin read below a mount keeps the page's links — 40.22", () => {
    const twin = markdownOf(
        '<main id="content"><p><a href="/docs/reactive/watch#x">a</a> <a href="/docs/">b</a> <a href="https://bun.sh">c</a> <a href="/docs/deals">d</a></p></main>',
        '/docs',
    )
    expect(twin.trim()).toBe(
        '[a](/docs/reactive/watch.md#x) [b](/docs/index.md) [c](https://bun.sh) d',
    )
})

// A region rendered twice shows on the one thing it cannot hide: a heading appearing twice.
test('no page ships a section twice', async () => {
    const doubled: string[] = []
    for (const [route, body] of await renderedMarkdown()) {
        const seen = new Set<string>()
        for (const line of body.split('\n')) {
            if (!line.startsWith('## ')) continue
            if (seen.has(line)) doubled.push(`${route}: ${line}`)
            seen.add(line)
        }
    }
    expect(doubled).toEqual([])
})

// A twin is read where it lies, so a link in it names another twin — a dead one is a page the
// reader who downloaded the docs cannot follow.
test('every internal link in a markdown twin names a page that exists', async () => {
    const listed = routes()
    const broken: string[] = []
    for (const [route, body] of await renderedMarkdown())
        // A link spelled inside a fence is code, not a link.
        for (const [, target] of body
            .replaceAll(/```[\s\S]*?```/g, '')
            .matchAll(/\]\((\/[^)#]*)(?:#[^)]*)?\)/g)) {
            const page = (target as string).replace(/\.md$/, '')
            if (!listed.has(page === '/index' ? '/' : page))
                broken.push(`${route}: ${target}`)
        }
    expect(broken).toEqual([])
})

test('the bundle carries every page, in reading order', () => {
    const markers = [...bundle.matchAll(/^<!-- (\S+\.md) -->$/gm)].map(
        (match) => match[1],
    )
    const expected: string[] = []
    for (const page of PAGES)
        expected.push(
            page.route === '/' ? 'index.md' : `${page.route.slice(1)}.md`,
        )
    expect(markers).toEqual(expected)
})

// The rail carries the downloads on every page with one — the home page, the editor across it, has
// none — and the head of every page names its twin as an alternate.
test('every page offers its own markdown and the bundle', async () => {
    const missing: string[] = []
    for (const [route, document] of await renderedHtml()) {
        const twin = route === '/' ? '/index.md' : `${route}.md`
        if (route !== '/' && !document.includes(`<a href="${twin}" download>`))
            missing.push(`${route}: page`)
        if (
            route !== '/' &&
            !document.includes('<a href="/abide.md" download>')
        )
            missing.push(`${route}: bundle`)
        if (
            !document.includes(
                `<link rel="alternate" type="text/markdown" href="${twin}"`,
            )
        )
            missing.push(`${route}: alternate`)
    }
    expect(missing).toEqual([])
})

// A link in a page's prose is an address the app answers: a page, an anchor, or what a handler or a
// public file answers at — the last two asked of the app itself.
test('a page links to an address the app answers', async () => {
    const listed = routes()
    const { base } = await servedDocs()
    // Each address a page links once, with the pages linking it, a few at a time: one by one,
    // every repeat of a shared link was a request of its own and the walk outgrew its timeout.
    const linkedFrom = new Map<string, string[]>()
    for (const [route, document] of await renderedHtml()) {
        const main = document.slice(
            document.indexOf('<main'),
            document.indexOf('</main>'),
        )
        for (const [, target] of main.matchAll(
            /href="(\/[^"#]*)(?:#[^"]*)?"/g,
        )) {
            const address = (target as string).replaceAll('&amp;', '&')
            if (listed.has(address.split('?')[0] as string)) continue
            linkedFrom.set(address, [...(linkedFrom.get(address) ?? []), route])
        }
    }
    const broken: string[] = []
    const waiting = [...linkedFrom]
    // A few at once: every address at once is more than the served docs answer, and it says 502.
    const fetcher = async (): Promise<void> => {
        for (let next = waiting.pop(); next; next = waiting.pop()) {
            const [address, routes] = next
            const answer = await Bun.fetch(`${base}${address}`, {
                redirect: 'manual',
            })
            await answer.body?.cancel()
            if (answer.status >= 400)
                for (const route of routes)
                    broken.push(`${route}: ${address} ${answer.status}`)
        }
    }
    await Promise.all(Array.from({ length: 8 }, fetcher))
    expect(broken.sort()).toEqual([])
})

// A `**` or a `](` reaching the HTML is markdown a page carried as text, and the page shows its
// asterisks and brackets while every gate on the markdown passes.
test('no page ships markdown it did not render', async () => {
    const literal: string[] = []
    for (const [route, document] of await renderedHtml()) {
        const prose = document
            .slice(document.indexOf('<main'), document.indexOf('</main>'))
            .replace(/<pre[\s\S]*?<\/pre>/g, '')
            .replace(/<code[\s\S]*?<\/code>/g, '')
            // a field's value is what someone typed, markdown included, not the page's prose
            .replace(/<textarea[\s\S]*?<\/textarea>/g, '')
        if (prose.includes('**')) literal.push(`${route}: emphasis`)
        if (prose.includes('](')) literal.push(`${route}: link`)
    }
    expect(literal).toEqual([])
})

// A row whose header declares three columns has three cells: a union type's `|` in a cell is the
// one way to shunt every cell after it one column right with nothing failing.
test('a table row has as many cells as its header declares', async () => {
    const ragged: string[] = []
    for (const [route, document] of await renderedHtml())
        for (const table of document.matchAll(/<table>([\s\S]*?)<\/table>/g)) {
            const body = table[1] ?? ''
            const columns = (body.match(/<th>/g) ?? []).length
            if (!columns) continue
            for (const row of body.matchAll(
                /<tr>((?:<td>[\s\S]*?<\/td>)+)<\/tr>/g,
            )) {
                const cells = (row[1]?.match(/<td>/g) ?? []).length
                if (cells !== columns)
                    ragged.push(
                        `${route}: ${cells} cells under ${columns} columns`,
                    )
            }
        }
    expect(ragged).toEqual([])
})

// A CAPTION NAMES THE SYNTAX: a file, or a language beside the side it runs on. `browser` alone
// leaves a reader guessing between a name read by name in a `.abide` and `s()` in a `.ts`.
test('every code caption names a syntax or a file', async () => {
    const vague: string[] = []
    for (const [route, document] of await renderedHtml())
        // A code fence's caption alone: an example may draw a `<figure>` of its own as content.
        for (const [, text] of document.matchAll(
            /<figure class="snippet"[^>]*>\s*<figcaption>([^<]*)/g,
        )) {
            const caption = withoutExcerpt(text as string)
            if (caption.startsWith('.') || /\.\w+$/.test(caption)) continue
            vague.push(`${route}: "${text}"`)
        }
    expect([...new Set(vague)]).toEqual([])
})

// 40.31 — AN EXAMPLE THAT RUNS IS MOUNTED BESIDE ITS FENCE, and its twin is the fence alone: the chart
// the first example of `/behaviors/chart` draws is in the page, and none of the tick labels the
// second draws is in the twin. THE REVERT: drop the `data-result` skip from `markdownOf`, and
// `$40K` is in the twin.
test("an example's file is mounted under its fence, and only the fence is in the twin", async () => {
    const page = (await renderedHtml()).get('/behaviors/chart') ?? ''
    const twin = written(
        (await renderedMarkdown()).get('/behaviors/chart') ?? '',
    )
    expect(page).toMatch(
        /class="result"[^>]*>(?:<!--[^>]*-->)*<svg[^>]*aria-label="Sales against target"/,
    )
    expect(twin).toContain("    xFormat: (month) => MONTHS[month] ?? '',")
    expect(twin).not.toContain('$40K')
})
