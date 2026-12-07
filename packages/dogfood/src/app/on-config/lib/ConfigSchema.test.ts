import { expect, test } from 'bun:test'

import { config, createApp } from '@abide/abide/server'

// The schema this page's own `<script server>` files.
// THE REVERT: drop that `onConfig(null, { schema })` and the app starts on RETRIES=50.
test('a setting the schema refuses keeps the app from starting — 27.7', async () => {
    const deployed = process.env.RETRIES
    process.env.RETRIES = '50'
    config.invalidate()
    try {
        await expect(createApp()).rejects.toMatchObject({ status: 422 })
    } finally {
        process.env.RETRIES = deployed
        config.invalidate()
    }
})
