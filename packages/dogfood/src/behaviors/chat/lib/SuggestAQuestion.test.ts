import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'
import { mount, settled } from '@abide/harness/abide'

import SuggestAQuestion from './SuggestAQuestion.abide'

// `submit` SENDS THE DRAFT as the composer does: a suggestion is written into the draft and
// sent. THE REVERT: have the example's `suggest` write the draft alone, and nothing is asked — `[]`
// where the question and its answer are due.
test('submit sends a suggestion as the composer sends what is typed — 53.107', async () => {
    await using app = await createApp()
    await app.run(
        async () => {
            using _thread = await mount(SuggestAQuestion({}))
            ;(document.querySelector('button') as HTMLButtonElement).click()
            await settled()
            const messages = [
                ...document.querySelectorAll('[data-chat-message]'),
            ]
            expect(
                messages.map((message) => message.getAttribute('data-speaker')),
            ).toEqual(['you', 'assistant', 'assistant'])
            expect(messages[0]?.querySelector('p')?.textContent).toBe(
                'Which item comes first?',
            )
            expect(messages[2]?.querySelector('p')?.textContent).toBe(
                'Item 1 comes first.',
            )
        },
        { request: new Request('http://docs.invalid/behaviors/chat') },
    )
})
