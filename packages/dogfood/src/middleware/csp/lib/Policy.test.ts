import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'

// This page, under the policy the root layout files.
// THE REVERT: drop the root layout's `csp` and the page carries no `script-src` at all.
test("a page admits the app's own scripts, and no other origin's — 29.2", async () => {
    await using app = await createApp()
    const page = await app.fetch(
        new Request('http://docs.invalid/middleware/csp'),
    )
    const policy = page.headers.get('content-security-policy') ?? ''
    expect(policy).toContain("script-src 'self'")
    expect(policy).not.toContain('other.example')
})
