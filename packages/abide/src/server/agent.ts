// 44 — THE AGENTS ABIDE SHIPS, the `Agent` an `assistant` call is handed: the Messages API
// (`claudeApi.ts`) and the visitor's own agent with the pairing that reaches it (`bridge.ts`).

import { bridge } from './bridge.ts'
import { claudeApi } from './claudeApi.ts'

/** The agents abide ships. */
export const agent: {
    bridge: typeof bridge
    claudeApi: typeof claudeApi
} = { bridge, claudeApi }
