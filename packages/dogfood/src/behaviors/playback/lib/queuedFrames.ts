import { afterAll, beforeEach } from 'bun:test'

import { flushSync } from '@abide/abide'

/**
 * The animation frames a test's clock asks for, held by id and run when the test says, each handed
 * the time it names — so a test reads where a playing clock is without waiting on a real frame.
 */
export function queuedFrames(): {
    frame: (time: number) => void
    waiting: () => number
} {
    let queued = new Map<number, FrameRequestCallback>()
    let ids = 0
    const native = {
        request: globalThis.requestAnimationFrame,
        cancel: globalThis.cancelAnimationFrame,
    }
    beforeEach(() => {
        queued = new Map()
        globalThis.requestAnimationFrame = (callback) => {
            ids += 1
            queued.set(ids, callback)
            return ids
        }
        globalThis.cancelAnimationFrame = (id) => {
            queued.delete(id)
        }
    })
    afterAll(() => {
        globalThis.requestAnimationFrame = native.request
        globalThis.cancelAnimationFrame = native.cancel
    })
    return {
        frame: (time) => {
            const due = [...queued.values()]
            queued.clear()
            for (const callback of due) callback(time)
            flushSync()
        },
        waiting: () => queued.size,
    }
}
