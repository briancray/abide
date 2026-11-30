// 38.214 — A MUTATION A BODY TRACKS IS A WARNING: the call subscribes the body (16.108) to a value
// released whether or not anything reads it (16.7, 6.5), so the body runs again and sends it again.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { checkApp } from '#compiler/checkApp.ts'
import type { Diagnosis } from '#compiler/Diagnostics.ts'

import { appFixture } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const HANDLERS = `import { ledger } from '@abide/abide'
import { rpc } from '@abide/abide/server'

const posting = () => rpc.POST(({ q }: { q: string }) => q)

export const ask = rpc.POST(({ q }: { q: string }) => q)
export const lookup = rpc.GET(({ q }: { q: string }) => q)
export const drop = rpc(({ q }: { q: string }) => q, { methods: ['DELETE'] })
export const named = ask
export const made = posting()
export const notes = rpc(ledger<string>())
`

const PAGE = `<script>
import { reactive, watch } from '@abide/abide'
import { ask, drop, lookup, made, named, notes } from './lib/questions.server.ts'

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
const built = reactive(async () => await made({ q: question }))
const appended = reactive(async () => await notes.append(question))
const logged = reactive(async () => await notes())
</script>

<button onclick={() => ask({ q: question })}>{answer} {read} {each} {later} {kept} {whole} {returned} {unawaited} {built} {appended} {logged}</button>
<p>{ask({ q: question })} {lookup({ q: question })} {notes.append(question)}</p>
{#if question}
    <p>{drop({ q: question })}</p>
{/if}
{#for q of [question]}
    <p>{named({ q })}</p>
{/for}`

const FLOW = `import { reactive } from '@abide/abide'
import { ask } from './questions.server.ts'

export const asked = reactive(async () => await ask({ q: 'b' }))
export const narrowed = asked.watch(() => {
    void ask({ q: 'c' })
})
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
        diagnosis.message.includes('38.214'),
    )
}, 60_000)

afterAll(removeTemporaryModules)

// THE REVERT: drop `trackedMutationsIn` from `appLints`; nothing is found, `[]` where eleven calls
// are due. The near misses — a `GET` in a body or a template slot, a watch over named sources, a
// call past the body's first `await`, one in a function the body keeps, an answer a body that is no
// `async` function hands back whole (16.107), one in an event handler, and one in an `s.watch`
// effect, which is `watch` narrowed to `s` and tracks nothing (12.9, 14.6) — are not found;
// `handedBackWhole` answering false finds lines 20 and 22 as well. Each widening has its own: read
// the verb off the declaring `rpc` call rather than the type, and `made` (25), built by a function,
// is not found, nor the ledger's `append` (26, 31); hand `trackedMutationsIn` no `positions`, and
// nothing in the template (31, 33, 36) is; count a `watch` reached as a member, and the
// `s.watch` effect (lib/flow.ts:6) is found too.
test('a call of a mutation something tracks is a warning where it is, and no other call is — 38.214', () => {
    expect(
        found.map(
            ({ path, line, column }) =>
                `${path.slice(app.length + 1)}:${line}:${column}`,
        ),
    ).toEqual([
        'index.abide:6:43',
        'index.abide:8:51',
        'index.abide:10:10',
        'index.abide:24:40',
        'index.abide:25:42',
        'index.abide:26:45',
        'index.abide:31:5',
        'index.abide:31:54',
        'index.abide:33:9',
        'index.abide:36:9',
        'lib/flow.ts:4:49',
    ])
    expect(found[0]?.category).toBe('warning')
    expect(found[0]?.message).toContain('`ask` is sent with `POST`')
    expect(found[0]?.message).toContain('event handler')
    expect(found[0]?.message).toContain('declare it a `GET`')
    expect(found[2]?.message).toContain('`DELETE`')
    // A member of a face is no `Rpc` to declare a `GET`.
    expect(found[5]?.message).toContain('`notes.append` is sent with `POST`')
    expect(found[5]?.message).not.toContain('`GET`')
    expect(found[6]?.message).toContain('a template expression')
})
