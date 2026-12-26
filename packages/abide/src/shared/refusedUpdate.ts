// 38.352 — WHY THE NATIVE APP REFUSED ITS LAST UPDATE, read by name beside `pendingUpdate`: an app
// opened from a disk image, whose `.app` nothing can be written beside, refuses every one, and the
// person at it is the one who can move it. Told over the channel `pendingUpdate` is told over.
//
// PURE, as `pendingUpdate` is, so an app that never names it does not ship it.

import type { Reactive } from './reactive/Reactive.ts'
import { heardUpdate } from './updateChannel.ts'

/** Why the native app refused the last update it read, as a `Reactive`; `undefined` where it did not. */
export const refusedUpdate: Reactive<string | undefined> =
    /* @__PURE__ */ heardUpdate<string, string | null>(
        'refusedUpdate',
        'abide:update-refused',
        (reason) => reason ?? undefined,
    )
