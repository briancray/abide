// 44 — THE PROVIDERS ABIDE SHIPS, the `Provider` an `assistant` call is handed: the Messages API
// (`claudeApi.ts`) and the visitor's own agent with the pairing that reaches it (`bridge.ts`).

import { bridge } from './bridge.ts'
import { claudeApi } from './claudeApi.ts'

/** The providers abide ships. */
export const provider: {
    bridge: typeof bridge
    claudeApi: typeof claudeApi
} = { bridge, claudeApi }
