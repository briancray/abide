import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import { queuedFrames } from '../../../../tests/driveExamples.ts'
import PickASpeed from './PickASpeed.abide'

const { frame } = queuedFrames()

// 51.130 — A PICKED SPEED IS THE RATE: a second of frames moves At two seconds at 2×. THE REVERT:
// drop `rate` from the frame's step — At reads 1.0 s.
test('a picked rate moves the clock that many seconds a second — 51.130', async () => {
    using _player = await mount(PickASpeed({}))
    const twice = [...document.querySelectorAll('[role=radio]')].find(
        (button) => button.textContent === '2×',
    ) as HTMLButtonElement
    twice.click()
    flushSync()
    expect(twice.getAttribute('aria-checked')).toBe('true')
    ;(
        document.querySelector('[data-playback-play]') as HTMLButtonElement
    ).click()
    flushSync()
    frame(0)
    frame(1000)
    expect(document.querySelector('p')?.textContent).toBe('At: 2.0 s')
})
