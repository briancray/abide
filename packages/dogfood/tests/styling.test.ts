// 40.57 — A HEADLESS COMPONENT'S STYLING TABLE NAMES WHAT ITS SOURCE WRITES. Every page of the two
// groups has a table, save a behavior that writes no attribute, and each table is held to the
// files it names both ways: every `data-` attribute those files write has a row, and every `data-`
// attribute a row names is one they write — so a part added, renamed or dropped in the source
// fails here rather than leaving the table describing a component that no longer exists.
//
// THE REVERT: delete the `[data-tabs-panel]` rows from `STYLING`; `data-tabs-panel` is reported
// unlisted for `/headless/tabs`.

import { expect, test } from 'bun:test'

import { SITE } from '../src/lib/SITE.ts'
import { STYLING } from '../src/lib/STYLING.ts'

const SOURCE = new URL('../../abide/src/', import.meta.url)
const GROUPS = new Set(['Headless components', 'Element behaviors'])
// The behaviors that write no attribute: a key binding and a predicate.
const WRITES_NONE = new Set([
    '/behaviors/hotkeys',
    '/behaviors/is-editable-target',
])
const DATA_LITERAL = /['"`](data-[a-z-]+)['"`]/g
// A name built from a template, `data-pagination-${part}`: every name it can make is written, so
// it stands as a pattern with each substitution any run of a name's letters.
const DATA_TEMPLATE = /`(data-[a-z-]*\$\{[^`]*)`/g
const DATA_IN_SELECTOR = /data-[a-z-]+/g

/** The source without its comments, which name attributes they explain rather than write. */
function code(text: string): string {
    return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

function templatePattern(template: string): RegExp {
    return new RegExp(`^${template.split(/\$\{[^}]*\}/).join('[a-z-]+')}$`)
}

const pages: string[] = []
for (const group of SITE)
    if (GROUPS.has(group.group))
        for (const page of group.pages)
            if (!page.guide && !WRITES_NONE.has(page.route))
                pages.push(page.route)

test('every headless component and behavior page has a Styling table — 40.57', () => {
    const missing: string[] = []
    for (const route of pages)
        if (STYLING[route] === undefined) missing.push(route)
    expect(missing).toEqual([])
})

test('a Styling table names every data- attribute its source writes, and no other — 40.57', async () => {
    const offenders: string[] = []
    for (const [route, { sources, rows }] of Object.entries(STYLING)) {
        const written = new Set<string>()
        const built: RegExp[] = []
        for (const source of sources) {
            const file = Bun.file(new URL(source, SOURCE))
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
        const named = new Set<string>()
        for (const row of rows)
            for (const match of row.selector.matchAll(DATA_IN_SELECTOR))
                named.add(match[0])
        for (const attribute of written)
            if (!named.has(attribute))
                offenders.push(`${route}: ${attribute} has no row`)
        for (const attribute of named)
            if (!written.has(attribute) && !built.some((one) => one.test(attribute)))
                offenders.push(
                    `${route}: ${attribute} is not written by ${sources.join(', ')}`,
                )
    }
    expect(offenders).toEqual([])
})
