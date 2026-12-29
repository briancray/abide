// 44 — THE AGENTS ABIDE SHIPS, the `Agent` an `assistant` call is handed: the Messages API
// (`claudeApi.ts`), the visitor's own agent with the pairing that reaches it (`bridge.ts`), and the model
// on the Mac the native app runs on (`onDevice.ts`).

import { bridge } from './bridge.ts'
import { claudeApi } from './claudeApi.ts'
import { onDevice } from './onDevice.ts'

/** The agents abide ships. */
export const agent: {
    bridge: typeof bridge
    claudeApi: typeof claudeApi
    onDevice: typeof onDevice
} = { bridge, claudeApi, onDevice }
