// 46.10 — A QUEUED CALL IS SENT AGAIN UNDER THE KEY IT WAS FIRST SENT WITH: `save` answers 503 to a key
// it has not seen and takes one it has, so the call leaves the outbox only where the second send
// carried the first one's `idempotency-key`.
//
// THE REVERT: mint a new `idempotency-key` per send — every send is a first, and Waiting stays 1.
import { expect, test } from '@playwright/test'

import { underMount } from './underMount.ts'

test('a queued call is sent again under the key it was first sent with — 46.10', async ({
    page,
}) => {
    await page.goto(underMount('/browser/outbox'), { waitUntil: 'networkidle' })
    const keys: string[] = []
    page.on('request', (request) => {
        if (
            request.method() === 'POST' &&
            request.url().endsWith('/browser/outbox/save')
        )
            keys.push(request.headers()['idempotency-key'] ?? '')
    })
    const waiting = page.getByText(/^Waiting: \d$/)
    await expect(waiting).toHaveText('Waiting: 0')
    await page.getByRole('button', { name: 'save', exact: true }).click()
    await expect(waiting).toHaveText('Waiting: 1')
    await expect(waiting).toHaveText('Waiting: 0', { timeout: 10_000 })
    expect(keys.length).toBeGreaterThanOrEqual(2)
    expect(new Set(keys).size).toBe(1)
    expect(keys[0]).not.toBe('')
})
