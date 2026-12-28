import { afterEach, beforeEach, expect, test } from 'bun:test'

import { oncePerFrame } from '#shared/oncePerFrame.ts'

const NATIVE = {
    request: globalThis.requestAnimationFrame,
    cancel: globalThis.cancelAnimationFrame,
}
const queued = new Map<number, () => void>()
let handles = 0

beforeEach(() => {
    queued.clear()
    globalThis.requestAnimationFrame = (callback) => {
        handles += 1
        queued.set(handles, () => callback(0))
        return handles
    }
    globalThis.cancelAnimationFrame = (handle) => void queued.delete(handle)
})
afterEach(() => {
    globalThis.requestAnimationFrame = NATIVE.request
    globalThis.cancelAnimationFrame = NATIVE.cancel
})

function nextFrame(): void {
    const due = [...queued.values()]
    queued.clear()
    for (const run of due) run()
}

test('however often it is asked for, it runs once in the next frame', () => {
    let runs = 0
    const frame = oncePerFrame(() => (runs += 1))
    for (let asked = 0; asked < 5; asked += 1) frame.ask()
    nextFrame()
    nextFrame()
    expect(runs).toBe(1)
})

// THE REVERT: clear the frame after `run`; the second frame runs nothing — 1 where 2 is due.
test('asked for from inside its own run, it runs again the frame after', () => {
    let runs = 0
    const frame = oncePerFrame(() => {
        runs += 1
        if (runs === 1) frame.ask()
    })
    frame.ask()
    nextFrame()
    nextFrame()
    expect(runs).toBe(2)
})

test('cancelled, it does not run, and can be asked for again', () => {
    let runs = 0
    const frame = oncePerFrame(() => (runs += 1))
    frame.ask()
    frame.cancel()
    nextFrame()
    expect(runs).toBe(0)
    frame.ask()
    nextFrame()
    expect(runs).toBe(1)
})
