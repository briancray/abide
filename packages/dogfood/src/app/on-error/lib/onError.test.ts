import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'

// THE REVERT: drop the `tracked` layout's `onError` and the tracker reads `[]`.
test('the caller gets a bare 500, and onError gets the reason — 37.5', async () => {
    await using app = await createApp()
    const failed = await app.fetch(
        new Request('http://docs.invalid/app/on-error/tracked/save', {
            method: 'POST',
        }),
    )
    expect(failed.status).toBe(500)
    expect(await failed.text()).not.toContain('worker')
    const reported = await app.fetch(
        new Request('http://docs.invalid/app/on-error/tracked/errors'),
    )
    expect(await reported.json()).toEqual(['the worker reset the connection'])
})
