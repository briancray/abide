import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { measure, mount, settled } from '@abide/harness/abide'

import Index from './index.abide'

/** Types `text` into the new todo's field and measures the press on Add, until the list has loaded again. */
async function add(text: string) {
    const input = document.querySelector(
        'input[aria-label="New todo"]',
    ) as HTMLInputElement
    input.value = text
    input.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
    return await measure(async () => {
        ;(
            document.querySelector(
                'form button[type="submit"]',
            ) as HTMLButtonElement
        ).click()
        await settled()
        flushSync()
    })
}

test('adding a todo builds its row alone, and none of the rows already listed', async () => {
    using _page = await mount(Index({}))
    const first = await add('Call Ada')
    const second = await add('Send Grace the contract')
    const listed = [
        ...document.querySelectorAll('ul[aria-label="Todos"] li'),
    ].map((row) => row.querySelector('button')?.textContent)
    expect(listed).toEqual(['Call Ada', 'Send Grace the contract'])
    // The list was not built again: the second press made one row, as the first did.
    expect(second.nodesCreated).toBe(first.nodesCreated)
})
