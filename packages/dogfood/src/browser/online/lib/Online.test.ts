import { afterEach, expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import Online from './Online.abide'

afterEach(() => {
    window.dispatchEvent(new Event('online'))
    flushSync()
})

const readout = () => document.querySelector('p')?.textContent

// 23.7 — `online` IS THE BROWSER'S, AND ITS EVENTS: Online reads no while the browser is offline, and
// yes once it is back. THE REVERT: read `navigator.onLine` once, with no listener — Online stays yes.
test('Online follows the browser going offline, and back — 23.7', async () => {
    using _online = await mount(Online({}))
    expect(readout()).toBe('Online: yes')
    window.dispatchEvent(new Event('offline'))
    flushSync()
    expect(readout()).toBe('Online: no')
    expect(document.querySelector('button')?.textContent).toBe('Go online')
    window.dispatchEvent(new Event('online'))
    flushSync()
    expect(readout()).toBe('Online: yes')
})
