// A window call answered, apart from `windowThread` so it is read with no AppKit loaded: a test of it
// runs on every platform, where importing `windowThread` opens the Objective-C runtime.

import { reportUnexpected } from './hooks.ts'
import type { ToWindow, WindowCall, WindowCalls } from './windowThread.ts'

/**
 * Answers the window's `message` from `calls` — and where the call threw, reports it and answers
 * `undefined`, so the window never waits on a call that failed.
 */
export function answerCall(
    calls: WindowCalls,
    message: WindowCall,
    tell: (message: ToWindow) => void,
): Promise<void> {
    return calls[message.name](message)
        .catch((thrown: unknown) => reportUnexpected(thrown))
        .then((value) => tell({ kind: 'answer', call: message.call, value }))
}
