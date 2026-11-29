// 38.238 — A MUTATION A BODY TRACKS IS A WARNING: the call subscribes the body (16.108) to a value
// released whether or not anything reads it (16.7, 6.5), so the body runs again and sends it again.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { checkApp } from '#compiler/checkApp.ts'
import type { Diagnosis } from '#compiler/Diagnostics.ts'

import { appFixture } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const HANDLERS = `import { rpc } from '@abide/abide/server'

export const ask = rpc.POST(({ q }: { q: string }) => q)
export const lookup = rpc.GET(({ q }: { q: string }) => q)
export const drop = rpc(({ q }: { q: string }) => q, { methods: ['DELETE'] })
export const named = ask
`

const PAGE = `<script>
import { reactive, watch } from '@abide/abide'
import { ask, drop, lookup, named } from './lib/questions.server.ts'

const question = reactive('a')
const answer = reactive(async () => await ask({ q: question }))
const read = reactive(async () => await lookup({ q: question }))
const each = reactive(() => [question].map((q) => named({ q })))
watch(() => {
    void drop({ q: question })
})
watch(question, () => {
    void ask({ q: question })
})
const later = reactive(async () => {
    await lookup({ q: question })
    return ask({ q: question })
})
const kept = reactive(() => () => ask({ q: question }))
const whole = reactive(() => (question ? ask({ q: question }) : []))
const returned = reactive(() => {
    return ask({ q: question })
})
const unawaited = reactive(async () => ask({ q: question }))
</script>

<button onclick={() => ask({ q: question })}>{answer} {read} {each} {later} {kept} {whole} {returned} {unawaited}</button>`

const FLOW = `import { reactive } from '@abide/abide'
import { ask } from './questions.server.ts'

export const asked = reactive(async () => await ask({ q: 'b' }))
`

let app = ''
let found: Diagnosis[] = []

beforeAll(async () => {
    app = appFixture({
        'package.json': JSON.stringify({
            name: 'tracked-mutations-fixture',
            type: 'module',
        }),
        'index.abide': PAGE,
        'lib/questions.server.ts': HANDLERS,
        'lib/flow.ts': FLOW,
    })
    found = (await checkApp(app)).filter((diagnosis) =>
        diagnosis.message.includes('38.238'),
    )
}, 60_000)

afterAll(removeTemporaryModules)

// THE REVERT: drop `trackedMutationsIn` from `appLints`; nothing is found, `[]` where five lines are
// due. The near misses — a `GET` in a body, a watch over named sources, a call past the body's
// first `await`, one in a function the body keeps, an answer a body that is no `async` function
// hands back whole (16.107), and one in an event handler — are not found; `handedBackWhole`
// answering false finds lines 20 and 22 as well.
test('a call of a mutation a body tracks is a warning at its line, and no other call is — 38.238', () => {
    expect(
        found.map(({ path, line }) => `${path.slice(app.length + 1)}:${line}`),
    ).toEqual([
        'index.abide:6',
        'index.abide:8',
        'index.abide:10',
        'index.abide:24',
        'lib/flow.ts:4',
    ])
    expect(found[0]?.category).toBe('warning')
    expect(found[0]?.message).toContain('`ask` is sent with `POST`')
    expect(found[0]?.message).toContain('event handler')
    expect(found[2]?.message).toContain('`DELETE`')
})
