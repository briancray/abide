import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'

// 35.21 — THE SERVER WRITES WHAT IS FILLED INTO A HOST WHERE THE PAGE WROTE IT, HIDDEN: the move into
// the host is the browser's, so the host the server writes holds no button, and the buttons it does
// write show nothing before then. THE REVERT: drop `hidden` from `outlet.into`'s part; Button 1 is
// written bare, below Host.
test('the server writes what fills a host hidden where the page wrote it — 35.21', async () => {
    await using app = await createApp()
    const answer = await app.fetch(
        new Request('http://docs.invalid/behaviors/outlet'),
    )
    const html = await answer.text()
    expect(html).toMatch(/<p[^>]*>Host:<\/p>/)
    expect(html).toMatch(/<button[^>]*\bhidden\b[^>]*>Button 1<\/button>/)
    expect(html).toMatch(/<button[^>]*\bhidden\b[^>]*>Button 2<\/button>/)
})
