import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'
import { mount, settled } from '@abide/harness/abide'

import ShowToolCall from './ShowToolCall.abide'

function ask(question: string) {
    const field = document.querySelector('textarea') as HTMLTextAreaElement
    field.value = question
    field.dispatchEvent(new Event('input', { bubbles: true }))
    field.dispatchEvent(
        new KeyboardEvent('keydown', {
            key: 'Enter',
            bubbles: true,
            cancelable: true,
        }),
    )
}

// A CALL IS A BLOCK OF THE ANSWER, shown through its `tool` part between the question and
// the words that follow it. THE REVERT: drop the `tool_use` arm from the example, and the line
// reading the call is gone — `undefined` where its name is due.
test('Enter asks, and the answer shows the tool it called — 53.24', async () => {
    await using app = await createApp()
    await app.run(
        async () => {
            using _thread = await mount(ShowToolCall({}))
            ask('Which item comes first?')
            await settled()
            const messages = [
                ...document.querySelectorAll('[data-chat-message]'),
            ]
            expect(
                messages.map((message) => message.getAttribute('data-speaker')),
            ).toEqual(['you', 'assistant', 'assistant'])
            expect(
                document.querySelector('[data-chat-tool]')?.textContent?.trim(),
            ).toBe('used get_behaviors_chat_search')
            expect(messages[2]?.querySelector('p')?.textContent).toBe(
                'Item 1 comes first.',
            )
        },
        { request: new Request('http://docs.invalid/behaviors/chat') },
    )
})
