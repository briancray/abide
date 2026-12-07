import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import PlayFromTheKeys from './PlayFromTheKeys.abide'
import { queuedFrames } from './queuedFrames.ts'

const { frame, waiting } = queuedFrames()
const at = () => document.querySelector('p')?.textContent
const key = (name: string) => {
    document
        .querySelector('[data-playback-root]')
        ?.dispatchEvent(
            new KeyboardEvent('keydown', { key: name, bubbles: true }),
        )
    flushSync()
}

// 51.130 — THE KEYS ON THE ROOT MOVE THE CLOCK: an arrow steps `at`, Space plays it. THE REVERT:
// drop the root's `keydown` — At stays at 0.0 s and no frame is asked for.
test('the arrow keys step the clock five seconds, and Space plays it — 51.130', async () => {
    using _player = await mount(PlayFromTheKeys({}))
    expect(at()).toBe('At: 0.0 s')
    key('ArrowRight')
    key('ArrowRight')
    expect(at()).toBe('At: 10.0 s')
    key('ArrowLeft')
    expect(at()).toBe('At: 5.0 s')
    key(' ')
    frame(0)
    frame(1000)
    expect(at()).toBe('At: 6.0 s')
    key(' ')
    expect(waiting()).toBe(0)
})
