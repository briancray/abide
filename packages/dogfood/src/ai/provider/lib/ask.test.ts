import { expect, spyOn, test } from 'bun:test'

import { createApp } from '@abide/abide/server'

// THE REVERT: have the provider build its own body from `model` and `messages` alone, and
// `system` is missing from what the stand-in was sent.
test('provider.claudeApi sends the body as written, with the transcript', async () => {
    await using app = await createApp()
    // The stand-in answers in process, where the API answers over a network.
    const routed = (input: RequestInfo | URL, init?: RequestInit) =>
        app.fetch(new Request(input, init))
    using _routed = spyOn(globalThis, 'fetch').mockImplementation(
        routed as typeof fetch,
    )
    const answer = await app.fetch(
        new Request('http://docs.invalid/ai/provider/ask', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                accept: 'application/jsonl',
            },
            body: JSON.stringify({
                messages: [{ role: 'user', content: 'Which items match 1?' }],
            }),
        }),
    )
    const events = (await answer.text())
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
    const written = events.find((event) => event.type === 'content_block_delta')
    const sent = JSON.parse(written.delta.text)
    expect(sent).toMatchObject({
        model: 'claude-opus-5',
        max_tokens: 1024,
        system: 'Answer in one sentence.',
        stream: true,
        messages: [
            {
                role: 'user',
                content: [{ type: 'text', text: 'Which items match 1?' }],
            },
        ],
    })
})
