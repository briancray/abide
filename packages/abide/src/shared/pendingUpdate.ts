// 38.148 — THE UPDATE THE NATIVE APP'S WINDOW HAS STAGED, read by name: what a page shows an
// update ready with, and what a required one is installed through. The window tells the page over
// the channel it opens for it, `abideUpdate`, once the page asks and again whenever one is staged.
//
// 38.369 — A HEADLESS HOST HAS NO WINDOW, so its page asks the host itself (`updateChannel`).
//
// `undefined` ON A SERVER AND IN THE WEB BUILD, which stage none: the same name, inert where it
// cannot apply, the way `media` is false on a server (23.31).
//
// PURE, SO AN APP THAT NEVER NAMES `pendingUpdate` DOES NOT SHIP IT, for `online`'s reason.

import { hydratedValue } from './hydrating.ts'
import type { Reactive } from './reactive/Reactive.ts'
import { askUpdate, installUpdate } from './updateChannel.ts'

/** An update the window has read, checked and unpacked, waiting for the app to restart. */
export class StagedUpdate {
    version: string
    /** Whether the feed `abide build --required` wrote marks it as one to install now. */
    required: boolean
    /** The text of the file `abide build --notes` named, or `undefined`. */
    notes: string | undefined

    constructor(update: {
        version: string
        required: boolean
        notes: string | undefined
    }) {
        this.version = update.version
        this.required = update.required
        this.notes = update.notes
    }

    /** Quits the app, puts this update in its place and opens it. 38.145. */
    install(): void {
        void installUpdate()
    }
}

/** The update the native app's window has staged, as a `Reactive`; `undefined` where none is. */
export const pendingUpdate: Reactive<StagedUpdate | undefined> =
    /* @__PURE__ */ (() => {
        let told: StagedUpdate | undefined
        // 41.32, 38.148 — `undefined` on a server and while a page hydrates.
        const { value, write } = hydratedValue<StagedUpdate | undefined>(
            'pendingUpdate',
            undefined,
            () => told,
        )
        if (typeof window === 'undefined') return value
        window.addEventListener('abide:update', (event) => {
            const detail = (event as CustomEvent).detail
            told = detail === null ? undefined : new StagedUpdate(detail)
            write(told)
        })
        askUpdate()
        return value
    })()
