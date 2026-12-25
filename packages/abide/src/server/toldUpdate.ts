import type { HostUpdate } from '#shared/updateChannel.ts'

import type { Staged } from './NativeUpdater.ts'

/** 38.148 — what a page's `pendingUpdate` holds of `staged`: the update as a page is told it, or nothing. */
export function toldUpdate(staged: Staged | undefined): HostUpdate['staged'] {
    return staged === undefined
        ? null
        : {
              version: staged.version,
              required: staged.required,
              notes: staged.notes,
          }
}
