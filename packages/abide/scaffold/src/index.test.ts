import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { measure, mount, settled } from '@abide/harness/abide'

import Index from './index.abide'

/** Types `text` into the note field and measures the click on Add, until the list has loaded again. */
async function add(text: string) {
    const input = document.querySelector('input') as HTMLInputElement
    input.value = text
    input.dispatchEvent(new Event('input'))
    flushSync()
    return await measure(async () => {
        document.querySelector('button')?.click()
        await settled()
        flushSync()
    })
}

test('adding a note builds its row alone, and none of the rows already listed', async () => {
    using _page = await mount(Index({}))
    const first = await add('Call Ada')
    const second = await add('Send Grace the contract')
    const listed = [...document.querySelectorAll('li')].map(
        (row) => row.textContent,
    )
    expect(listed).toEqual(['Send Grace the contract', 'Call Ada'])
    // The list was not built again: the second click made one row, as the first did.
    expect(second.nodesCreated).toBe(first.nodesCreated)
})
