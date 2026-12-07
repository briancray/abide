import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'

// THE REVERT: have the recorded model call a tool name the app does not list, and the result is
// the refusal's text rather than the items.
test("a tool call the model makes runs the app's own handler — 44.7", async () => {
    await using app = await createApp()
    const answer = await app.fetch(
        new Request('http://docs.invalid/ai/ask', {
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
    const result = events.find((event) => event.type === 'tool_result')
    expect(JSON.parse(result.content[0].text)).toEqual(['Item 1'])
})
