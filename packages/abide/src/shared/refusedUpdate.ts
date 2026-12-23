// 38.352 — WHY THE NATIVE APP REFUSED ITS LAST UPDATE, read by name beside `pendingUpdate`: an app
// opened from a disk image, whose `.app` nothing can be written beside, refuses every one, and the
// person at it is the one who can move it. Told over the channel `pendingUpdate` is told over.
//
// PURE, as `pendingUpdate` is, so an app that never names it does not ship it.

import { hydratedValue } from './hydrating.ts'
import type { Reactive } from './reactive/Reactive.ts'
import { windowHandler } from './windowHandler.ts'

/** Why the native app refused the last update it read, as a `Reactive`; `undefined` where it did not. */
export const refusedUpdate: Reactive<string | undefined> =
    /* @__PURE__ */ (() => {
        let told: string | undefined
        const { value, write } = hydratedValue<string | undefined>(
            'refusedUpdate',
            undefined,
            () => told,
        )
        if (typeof window === 'undefined') return value
        window.addEventListener('abide:update-refused', (event) => {
            told = (event as CustomEvent<string | null>).detail ?? undefined
            write(told)
        })
        windowHandler('abideUpdate')?.postMessage('ask')
        return value
    })()
