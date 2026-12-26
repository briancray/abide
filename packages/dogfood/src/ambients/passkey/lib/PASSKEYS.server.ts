import type { Passkey } from '@abide/abide/server'

/** Each passkey kept, by its id, beside whose it is. A table, in an app that outlives a restart. */
export const PASSKEYS = new Map<string, Passkey & { user: string }>()
