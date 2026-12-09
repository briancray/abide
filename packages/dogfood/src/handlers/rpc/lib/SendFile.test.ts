import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount, settled } from '@abide/harness/abide'

import SendFile from './SendFile.abide'

// THE REVERT: send `countBytes({ file: new File([], '') })` whatever was picked, and Bytes reads 0.
test('a picked file reaches the handler, which counts its bytes — 16.126', async () => {
    using _sendFile = await mount(SendFile({}))
    const input = document.querySelector('input') as HTMLInputElement
    Object.defineProperty(input, 'files', {
        value: [new File(['hello'], 'hello.txt')],
    })
    input.dispatchEvent(new Event('change'))
    flushSync()
    await settled()
    expect(document.querySelector('p')?.textContent).toBe('Bytes: 5')
})
