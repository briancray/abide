// 38.352 — WHY THE NATIVE APP REFUSED AN UPDATE, AS A PAGE READS IT. The window is played by what it does
// to a page: an `abide:update-refused` event.

import { expect, test } from 'bun:test'

import { inReleasedScope } from '#server/requestScope.ts'
import { flushSync, refusedUpdate } from '#shared'

const told = (detail: string | null): void => {
    dispatchEvent(new CustomEvent('abide:update-refused', { detail }))
    flushSync()
}

// THE REVERT is the listener dropped: the page reads `undefined` after the window tells it why.
test('refusedUpdate holds why the last update was refused, and nothing on a server — 38.352', async () => {
    expect(refusedUpdate.get()).toBeUndefined()
    told('read-only')
    try {
        expect(refusedUpdate.get()).toBe('read-only')
        const inRequest = await inReleasedScope(
            new Request('http://app/'),
            async () => refusedUpdate.get(),
        )
        expect(`in a request ${inRequest}`).toBe('in a request undefined')
    } finally {
        told(null)
    }
    expect(refusedUpdate.get()).toBeUndefined()
})
