// 40.33 — EVERY MEMBER OF AN OPTION TABLE SAYS WHAT IT IS FOR, read off the JSDoc on it in the source
// of the package the page documents. A member with no comment renders an empty Description, which
// reads as a member nobody could explain; so the comment is owed where the member is declared.
//
// THE REVERT: delete the JSDoc above `modal` in `DialogOptions`; `/behaviors/dialog: DialogOptions.modal`
// is reported.

import { expect, test } from 'bun:test'

import REGISTRY from '../../../docs/REGISTRY.md' with { type: 'text' }
import { memberDocsOf } from '../src/lib/memberDocsOf.server.ts'
import { optionsOf, syntaxSections } from '../src/lib/pageSyntax.ts'
import { registryRows } from '../src/lib/registryRows.ts'
import { PAGES } from '../src/lib/sitePages.ts'

const ROWS = registryRows(REGISTRY)

test('every member of a page’s option tables has a description — 40.33', async () => {
    const undescribed: string[] = []
    for (const page of PAGES) {
        if (page.registry === '') continue
        const options = [
            ...optionsOf(
                ROWS,
                page.registry,
                syntaxSections(ROWS, page.registry),
            ).values(),
        ].flat()
        if (options.length === 0) continue
        const docs = memberDocsOf(
            options.map((option) => option.type),
            page.route.startsWith('/harness/') ? 'harness' : 'abide',
        )
        for (const option of options)
            for (const member of option.members) {
                const name = member.name.replace(/\?$/, '')
                if (!docs[option.type]?.[name])
                    undescribed.push(`${page.route}: ${option.type}.${name}`)
            }
    }
    expect([...new Set(undescribed)]).toEqual([])
})
