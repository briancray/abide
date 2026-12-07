// 40.44 — A DIRECTORY OF THE DOCS APP AS ITS ADDRESSES, painted where the page renders: the listing answers
// at once, so a lone request's document holds it, a handler at its address and called by its verb.

import { expect, test } from 'bun:test'

import { servedDocs } from './docsPages.ts'

// THE REVERT: make `filesUnder` wait on its links again (the HEAD per page it answered after); a lone
// request renders no table, `false` where `true` is due.
test('a lone request renders the directory, each handler at its address by its verb — 40.44', async () => {
    const { base } = await servedDocs()
    const html = await (await fetch(`${base}/middleware`)).text()
    expect(html.includes('class="site-tree"')).toBe(true)
    // A handler is listed by its verb, at an address with no `.rpc.ts` in it.
    expect(html).toMatch(/load\.rpc\.ts<\/code><\/td>\s*<td>GET<\/td>/)
    expect(html).not.toMatch(/<code>\/[\w/]+\.rpc\.ts<\/code>/)
}, 60_000)
