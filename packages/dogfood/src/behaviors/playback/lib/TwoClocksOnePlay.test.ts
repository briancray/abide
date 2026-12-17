import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import { queuedFrames } from '../../../../tests/driveExamples.ts'
import TwoClocksOnePlay from './TwoClocksOnePlay.abide'

const { frame, waiting } = queuedFrames()
const reads = () =>
    [...document.querySelectorAll('p')].map((line) => line.textContent)

// 51.130, 51.131 — TWO CLOCKS, ONE `playing`: a press plays both, each moving its own `at`, and the
// looping one starts over at its end. THE REVERT: drop `playing` from Beat's options, and ▶ moves
// Long while Beat holds still.
test('two clocks given one playing play together, and the looping one starts over at its end — 51.130, 51.131', async () => {
    using _clocks = await mount(TwoClocksOnePlay({}))
    const play = document.querySelector('button') as HTMLButtonElement
    play.click()
    flushSync()
    frame(0)
    frame(250)
    expect(reads()).toEqual(['Long: 0.3 s', 'Beat: 0.3 s'])
    frame(1500)
    expect(reads()[0]).toBe('Long: 1.5 s')
    expect(reads()[1]).toBe('Beat: 0.0 s')
    play.click()
    flushSync()
    expect(waiting()).toBe(0)
})
