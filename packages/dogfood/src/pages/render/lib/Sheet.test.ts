import { expect, test } from 'bun:test'

import { render } from '@abide/abide/server'

import Sheet from './Sheet.abide'

// 35.5 — THE SHEET IS A DOCUMENT OF ITS OWN: rendered with no request and no running app, its bytes a
// whole document with the name escaped, and no bundle, since nothing in it runs in a browser. THE
// REVERT: write the name with `raw` — the `<h1>` reads `A & B`, unescaped.
test('the sheet is a document of its own, its name escaped — 35.5', async () => {
    const page = await render(Sheet({ name: 'A & B' }))
    const html = new TextDecoder().decode(page)
    expect(html).toStartWith('<!doctype html>')
    expect(html).toContain('<h1>A &amp; B</h1>')
    expect(html).not.toContain('<script')
})
