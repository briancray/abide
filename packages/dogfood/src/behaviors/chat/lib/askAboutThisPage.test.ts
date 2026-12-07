// The `ask` every answer goes through: the model is sent the page the question was asked on and
// earlier tool results cut short, and the conversation keeps them whole.

import { expect, test } from 'bun:test'

import { type AssistantMessage, chat, reactive } from '@abide/abide'
import { createApp } from '@abide/abide/server'

import { askAboutThisPage, sentFor } from './askAboutThisPage.ts'

const EARLIER: AssistantMessage[] = [
    { role: 'user', content: 'Which item comes first?' },
    {
        role: 'assistant',
        content: [
            {
                type: 'tool_use',
                id: 'toolu_1',
                name: 'search',
                input: { text: '1' },
            },
        ],
    },
    {
        role: 'user',
        content: [
            {
                type: 'tool_result',
                tool_use_id: 'toolu_1',
                content: 'Item 1',
            },
        ],
    },
    { role: 'assistant', content: 'Item 1 comes first.' },
    { role: 'user', content: 'And after it?' },
]

// THE REVERT: hand `ask` the messages as they came, and the earlier result goes whole.
test('ask sends the model the page asked on, with earlier tool results cut short — 53.31', () => {
    const held = structuredClone(EARLIER)
    const sent = sentFor(held, '/items')
    expect(sent[2]?.content).toEqual([
        {
            type: 'tool_result',
            tool_use_id: 'toolu_1',
            content: 'An earlier result, left out.',
        },
    ])
    expect(sent.at(-1)).toEqual({
        role: 'user',
        content: [
            { type: 'text', text: 'Asked on /items.' },
            { type: 'text', text: 'And after it?' },
        ],
    })
    // What it was handed is left as it was.
    expect(held).toEqual(EARLIER)
})

/** Asks `question` and waits for its answer to end. */
async function asked(talk: ReturnType<typeof chat>, question: string) {
    const before = talk.messages.get().length
    talk.draft.set({ role: 'user', content: question })
    talk.submit()
    while (talk.messages.get().length < before + 3 || talk.streaming)
        await Bun.sleep(1)
}

// EVERY ANSWER IS ASKED THROUGH `ask`, and what `ask` sends is its own: the conversation
// `chat` keeps holds the search's result whole. THE REVERT: cut the results short in place in
// `sentFor`, and the conversation keeps the cut — 'An earlier result, left out.' for the first.
test('the conversation keeps every tool result whole, whatever ask sends — 53.31', async () => {
    await using app = await createApp()
    await app.run(
        async () => {
            const thread = reactive<AssistantMessage[]>([])
            const talk = chat({ ask: askAboutThisPage, messages: thread })
            await asked(talk, 'Which item comes first?')
            await asked(talk, 'And after it?')
            const results = []
            for (const message of thread.peek() ?? [])
                if (typeof message.content !== 'string')
                    for (const block of message.content)
                        if (block.type === 'tool_result') results.push(block)
            expect(results).toHaveLength(2)
            expect(results[0]?.content).toEqual(results[1]?.content)
            expect(JSON.stringify(results[0]?.content)).toContain('Item 1')
        },
        { request: new Request('http://docs.invalid/behaviors/chat') },
    )
})
