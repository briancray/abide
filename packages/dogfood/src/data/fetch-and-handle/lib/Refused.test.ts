import { expect, test } from 'bun:test'

import { mount, settled } from '@abide/harness/abide'

import Refused from './Refused.abide'

// THE REVERT: read `failed.status` in place of `failed.data.status`, and Refused reads 502, the refusal's own status.
test('a refused fetch is caught as its FetchFailed, with the status — 54.9, 54.37', async () => {
    // No server answers under `bun test`: the one this file asks answers 404, as the site does.
    const fetched = globalThis.fetch
    globalThis.fetch = (async () =>
        new Response('Not Found', { status: 404 })) as unknown as typeof fetch
    try {
        using _refused = await mount(Refused({}))
        expect(document.querySelector('p')?.textContent).toBe('Refused: none')
        document.querySelector('button')?.click()
        await settled()
        expect(document.querySelector('p')?.textContent).toBe(
            'Refused: 404 status',
        )
    } finally {
        globalThis.fetch = fetched
    }
})
