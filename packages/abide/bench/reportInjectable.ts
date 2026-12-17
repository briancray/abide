// THE BATCHER, BUILT INTO ONE FILE A PAGE CAN BE INJECTED WITH, for the browser specs whose arms
// arrive as a compiled page's script rather than as a bundled case list. `listInjectable.ts`
// bundles its cases WITH the batcher; these specs build their pages with `buildCompiledPage` and
// hand the arms over as source, so the page needs the batcher on its own. `harness/report` is the
// leaf with no abide in its graph, and `armsRun` imports it alone, so this bundles nothing a compiled
// page could collide with.

import { batch, claimOf, emulatedDom, ratio } from '@abide/harness/report'

import { runArms } from './armsRun.ts'
import type { Report } from './buildBench.ts'
import { walkArms } from './walkArms.ts'

;(globalThis as unknown as { __REPORT__: Report }).__REPORT__ = {
    batch,
    claimOf,
    emulatedDom,
    ratio,
    runArms,
    walkArms,
}
