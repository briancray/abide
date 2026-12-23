import { jest } from 'bun:test'

const STEP_MILLISECONDS = 50

/**
 * Moves the clock `jest.useFakeTimers()` stopped on by `milliseconds`, a step at a time, each step
 * waiting out the microtasks and reads the timers it fired began — so a chain of timers, each armed
 * by the answer to the one before, runs as it would over that long. The caller restores the clock.
 */
export async function elapse(milliseconds: number): Promise<void> {
    for (let left = milliseconds; left > 0; left -= STEP_MILLISECONDS) {
        jest.advanceTimersByTime(Math.min(STEP_MILLISECONDS, left))
        // Which fake timers leave alone, unlike `setTimeout`.
        await new Promise<void>((done) => setImmediate(done))
    }
}
