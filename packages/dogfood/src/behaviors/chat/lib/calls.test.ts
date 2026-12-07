import { expect, test } from 'bun:test'

import { chat } from '@abide/abide'
import { createApp } from '@abide/abide/server'

import search from '../search.rpc.ts'

// The events the recorded assistant answers a question with, through the app.
async function answered(question: string) {
    await using app = await createApp()
    const answer = await app.fetch(
        new Request('http://docs.invalid/behaviors/chat/ask', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                accept: 'application/jsonl',
            },
            body: JSON.stringify({
                messages: [{ role: 'user', content: question }],
            }),
        }),
    )
    return (await answer.text())
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
}

// WHAT A TOOL ANSWERED, read off the conversation by its handler: `talk.calls(search)`, the call
// found by the tool the handler is listed under. THE REVERT: have `chat` hand `callsOf` the
// handler's address in place of its tool, and it finds no call — `[undefined, undefined]`.
test('calls reads what a handler answered off the conversation — 53.109', async () => {
    const events = await answered('Which item comes first?')
    const talk = chat({
        async *ask() {
            yield* events
        },
    })
    talk.draft.set({ role: 'user', content: 'Which item comes first?' })
    talk.submit()
    while (talk.messages.get().length < 2 || talk.streaming) await Bun.sleep(1)
    const [found] = talk.calls(search)
    expect([found?.value, found?.failed]).toEqual([['Item 1'], false])
})
