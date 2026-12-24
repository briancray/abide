// 40.57 — A BEHAVIOR'S STYLING TABLE NAMES WHAT ITS MARKUP CARRIES. Every page of the
// two groups has a table, save a behavior that writes no attribute, and each table is held to the
// files it names both ways: every `data-` attribute those files write has a row, and every `data-`
// attribute a row names is one they write — so a part added, renamed or dropped in the source
// fails here rather than leaving the table describing a component that no longer exists.
//
// A COMPONENT BUILT ON ANOTHER CARRIES THAT ONE'S ATTRIBUTES TOO, so its sources are every file
// its own imports reach that writes one, and an attribute among them its markup never carries is
// named in `absent` rather than dropped: a borrowed part is listed or excused, never missed.
//
// THE REVERTS: delete the `[data-tabs-panel]` rows from `STYLING` — `data-tabs-panel` is reported
// unlisted for `/behaviors/tabs`; drop `shared/disclosure.ts` from the accordion's sources — it is
// reported unlisted as a file the accordion is built on.

import { expect, test } from 'bun:test'
import { dirname, relative, resolve } from 'node:path' // bun exposes no path helpers of its own

import { SITE } from '../src/lib/SITE.ts'
import { STYLING } from '../src/lib/STYLING.ts'

const SOURCE = resolve(import.meta.dir, '../../abide/src')
const DATA_LITERAL = /['"`](data-[a-z-]+)['"`]/g
// A name built from a template, `data-pagination-${part}`: every name it can make is written, so
// it stands as a pattern with each substitution any run of a name's letters.
const DATA_TEMPLATE = /`(data-[a-z-]*\$\{[^`]*)`/g
const DATA_IN_SELECTOR = /data-[a-z-]+/g
const RELATIVE_IMPORT = /^import[^'"]*from\s+['"](\.[^'"]+)['"]/gm

/** The source without its comments, which name attributes they explain rather than write. */
function code(text: string): string {
    return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

function templatePattern(template: string): RegExp {
    return new RegExp(`^${template.split(/\$\{[^}]*\}/).join('[a-z-]+')}$`)
}

// Each source is walked once, however many tables name it.
const walked = new Map<string, Promise<string[]>>()
function builtOn(start: string): Promise<string[]> {
    let writers = walked.get(start)
    if (writers === undefined) {
        writers = writersFrom(start)
        walked.set(start, writers)
    }
    return writers
}

/** Every file under `shared` that `start`'s imports reach, and it, that writes a `data-` attribute. */
async function writersFrom(start: string): Promise<string[]> {
    const seen = new Set<string>()
    const pending = [resolve(SOURCE, start)]
    const writers: string[] = []
    while (pending.length > 0) {
        const path = pending.pop() as string
        if (seen.has(path)) continue
        seen.add(path)
        const file = Bun.file(path)
        if (!(await file.exists())) continue
        const text = await file.text()
        if (DATA_LITERAL.test(code(text))) writers.push(relative(SOURCE, path))
        DATA_LITERAL.lastIndex = 0
        for (const match of text.matchAll(RELATIVE_IMPORT)) {
            const imported = resolve(dirname(path), match[1] as string)
            if (imported.startsWith(`${SOURCE}/shared/`)) pending.push(imported)
        }
    }
    return writers
}

const pages: string[] = []
for (const group of SITE)
    if (group.form === 'anatomy')
        for (const page of group.pages) if (!page.guide) pages.push(page.route)

test('every behavior and element behavior page has a Styling table — 40.57', () => {
    const missing: string[] = []
    for (const route of pages)
        if (STYLING[route] === undefined) missing.push(route)
    expect(missing).toEqual([])
})

test('a Styling table lists every file its component is built on — 40.57', async () => {
    const offenders: string[] = []
    for (const [route, { sources }] of Object.entries(STYLING))
        for (const source of sources)
            for (const file of await builtOn(source))
                if (!sources.includes(file))
                    offenders.push(
                        `${route}: built on ${file}, which it does not list`,
                    )
    expect([...new Set(offenders)]).toEqual([])
})

test('a Styling table names every data- attribute its sources write, save what it excuses, and no other — 40.57', async () => {
    const offenders: string[] = []
    for (const [route, { sources, absent, rows }] of Object.entries(STYLING)) {
        const written = new Set<string>()
        const built: RegExp[] = []
        for (const source of sources) {
            const file = Bun.file(resolve(SOURCE, source))
            if (!(await file.exists())) {
                offenders.push(`${route}: ${source} does not exist`)
                continue
            }
            const text = code(await file.text())
            for (const match of text.matchAll(DATA_LITERAL))
                written.add(match[1] as string)
            for (const match of text.matchAll(DATA_TEMPLATE))
                built.push(templatePattern(match[1] as string))
        }
        const isWritten = (attribute: string): boolean =>
            written.has(attribute) || built.some((one) => one.test(attribute))
        const named = new Set<string>()
        for (const row of rows)
            for (const match of row.selector.matchAll(DATA_IN_SELECTOR))
                named.add(match[0])
        for (const attribute of written)
            if (!named.has(attribute) && !absent.includes(attribute))
                offenders.push(`${route}: ${attribute} has no row`)
        for (const attribute of named)
            if (!isWritten(attribute))
                offenders.push(
                    `${route}: ${attribute} is not written by ${sources.join(', ')}`,
                )
        for (const attribute of absent)
            if (named.has(attribute) || !isWritten(attribute))
                offenders.push(
                    `${route}: ${attribute} is excused, but ${named.has(attribute) ? 'has a row' : 'is not written'}`,
                )
    }
    expect(offenders).toEqual([])
})
