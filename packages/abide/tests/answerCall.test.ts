import { expect, test } from 'bun:test'

import { answerCall } from '#server/answerCall.ts'
import type { ToWindow, WindowCall, WindowCalls } from '#server/windowThread.ts'

// THE REVERT: drop `answerCall`'s catch — the call rejects, nothing is told, and the window waits
// on its answer for good (0 answers, not 1). `abide dev`'s window answered that way until both
// hosts shared this.
test('a window call that throws is still answered, with undefined', async () => {
    const thrower = async (): Promise<unknown> => {
        throw new Error('the call failed')
    }
    const calls = new Proxy({} as WindowCalls, { get: () => thrower })
    const told: ToWindow[] = []
    const message = { kind: 'call', name: 'check', call: 7 } as WindowCall
    await answerCall(calls, message, (sent) => told.push(sent)).catch(
        () => undefined,
    )
    expect(told).toEqual([{ kind: 'answer', call: 7, value: undefined }])
})
