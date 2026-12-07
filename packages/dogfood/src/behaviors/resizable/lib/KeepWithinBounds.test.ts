import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import KeepWithinBounds from './KeepWithinBounds.abide'

const handle = () => document.querySelector('[role=separator]') as HTMLElement
const panel = () => document.querySelector('aside') as HTMLElement
const key = (name: string) => {
    handle().dispatchEvent(
        new KeyboardEvent('keydown', { key: name, cancelable: true }),
    )
    flushSync()
}

// THE REVERT: drop `max: 320` and End runs the panel to the whole row — `inline-size:640px`.
test('the panel sizes from its handle, within its bounds', async () => {
    using _bounds = await mount(KeepWithinBounds({}))
    // The emulator lays nothing out: the panel stands 200px wide in a row 640px wide.
    Object.defineProperty(panel().parentElement, 'clientWidth', { value: 640 })
    panel().getBoundingClientRect = () => ({ width: 200 }) as DOMRect
    expect(handle().getAttribute('aria-controls')).toBe(panel().id)
    key('ArrowRight')
    expect(panel().getAttribute('style')).toBe('inline-size:210px')
    key('End')
    expect(panel().getAttribute('style')).toBe('inline-size:320px')
    key('Home')
    expect(handle().getAttribute('aria-valuenow')).toBe('120')
    handle().dispatchEvent(new MouseEvent('dblclick'))
    flushSync()
    expect(panel().hasAttribute('style')).toBe(false)
})
