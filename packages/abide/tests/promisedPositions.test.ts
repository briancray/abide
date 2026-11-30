// 38.217 — A PROMISE WHERE A TEMPLATE WRITES A VALUE IS A WARNING: a template expression is never
// awaited (32.57), so the slot reads `[object Promise]` and the condition takes its first arm.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { checkApp } from '#compiler/checkApp.ts'
import type { Diagnosis } from '#compiler/Diagnostics.ts'

import { appFixture } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const HANDLERS = `import { rpc } from '@abide/abide/server'

export const lookup = rpc.GET(async () => false)
`

const PAGE = `<script>
import { reactive } from '@abide/abide'
import { lookup } from './lib/lookup.server.ts'

const held = reactive(() => lookup())
const maybe = (): Promise<string> | undefined => undefined
const plain = 'plain'
</script>

<p title={lookup()}>{lookup()} {held} {plain} {maybe()}</p>
{#if lookup()}<p>yes</p>{/if}
{#if held}<p>held</p>{/if}
{#for row of [plain]}<p>{row}</p>{/for}
<button onclick={() => lookup()}>look</button>`

let app = ''
let found: Diagnosis[] = []

beforeAll(async () => {
    app = appFixture({
        'package.json': JSON.stringify({
            name: 'promised-positions-fixture',
            type: 'module',
        }),
        'index.abide': PAGE,
        'lib/lookup.server.ts': HANDLERS,
    })
    found = (await checkApp(app)).filter((diagnosis) =>
        diagnosis.message.includes('38.217'),
    )
}, 60_000)

afterAll(removeTemporaryModules)

// THE REVERT: drop `promisedPositionsIn` from `appLints`; nothing is found, `[]` where four positions
// are due. The near misses — a `Reactive` over the call in a slot and a condition, a plain value, a
// `{#for}` row and the call in a listener — are not found; drop the `isReactiveType` skip and `held`
// is found twice more (10:33, 12:6).
test('a template position that may be a promise is a warning, and no other is — 38.217', () => {
    expect(
        found.map(
            ({ path, line, column }) =>
                `${path.slice(app.length + 1)}:${line}:${column}`,
        ),
    ).toEqual([
        'index.abide:10:11',
        'index.abide:10:22',
        'index.abide:10:48',
        'index.abide:11:6',
    ])
    expect(found[0]?.category).toBe('warning')
    expect(found[0]?.message).toContain('reactive(() => …)')
})
