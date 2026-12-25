// 16.134-16.136 — `handler.at(url)`: the handler as ANOTHER app answers it. The other app is booted in
// this process and reached through the transport `RPC_SERVER.sendTo` names, which records what it was
// sent; the seal's own test swaps `fetch` instead, so the transport the server fills is the one run.

import { afterEach, expect, test } from 'bun:test'

import { installServer } from '#server/installServer.ts'
import { trace } from '#server/trace.ts'
import { refuse } from '#shared/refuse.ts'
import { rpc } from '#shared/rpc.ts'
import { RPC_SERVER } from '#shared/RPC_SERVER.ts'

import { inMemoryApp } from './inMemoryApp.ts'
import { keptSeals } from './keptSeals.ts'

installServer()
const filled = RPC_SERVER.sendTo
afterEach(() => {
    RPC_SERVER.sendTo = filled
})

// The handler as this app declares it: its body answers what THIS process holds.
const here = rpc(({ id }: { id: number }) =>
    id < 0 ? refuse(404, 'none here') : `here ${id}`,
)
here.address = '/notes/getNote'

// The other app's handler at the same address, answering what that app holds.
let reached = 0
const remoteApp = () =>
    inMemoryApp({
        'notes/getNote.rpc.ts': {
            default: rpc(({ id }: { id: number }) => {
                reached += 1
                return id < 0 ? refuse(404, 'none there') : `there ${id}`
            }),
        },
    })

// The transport, sending to `app` and recording the URL each call was sent to.
async function reaching(): Promise<string[]> {
    const app = await remoteApp()
    const sent: string[] = []
    RPC_SERVER.sendTo = (base) => (address, init) => {
        sent.push(`${base}${address}`)
        return app.fetch(new Request(`http://in-process${address}`, init))
    }
    return sent
}

// 16.134 — SENT TO THE OTHER APP, ON A SERVER TOO, and answered and refused as a browser's call is.
// THE REVERT: have `at` hand back the handler itself; the call is answered here, `here 4`, and nothing
// is sent.
test('handler.at answers and refuses as the app at the URL does — 16.134', async () => {
    const sent = await reaching()
    const there = here.at('https://notes.test/sub/')
    expect(await there({ id: 4 })).toBe('there 4')
    const refused = await there({ id: -1 }).then(
        () => undefined,
        (refusal: unknown) => refusal,
    )
    expect(there.isError(refused, 'HttpError')).toBe(true)
    expect((refused as Error).message).toBe('none there')
    expect(there.url({ id: 4 })).toBe(
        'https://notes.test/sub/notes/getNote?id=4',
    )
    expect((await there.raw({ id: 5 })).status).toBe(200)
    expect(sent).toEqual([
        'https://notes.test/sub/notes/getNote?id=4',
        'https://notes.test/sub/notes/getNote?id=-1',
        'https://notes.test/sub/notes/getNote?id=5',
    ])
    // One copy per app reached.
    expect(here.at('https://notes.test/sub')).toBe(there)
    expect(() => here.at('notes.test')).toThrow('RULEBOOK 16.134')
})

// 16.136 — A `GET` THROUGH `at` IS SENT AT EACH CALL: nothing here hears the other app change. THE
// REVERT: drop the `ttl: 0` from `remoteCopy`; the second call answers from the first, `reached` 1.
test('a GET through handler.at is sent at each call — 16.136', async () => {
    await reaching()
    reached = 0
    const there = here.at('https://notes.test')
    await there({ id: 7 })
    await there({ id: 7 })
    expect(reached).toBe(2)
})

// 16.135 — A BROWSER HOLDS NO SEAL FOR ANOTHER APP, so `at` is refused naming the clause. THE REVERT:
// drop the `sendTo === null` check; `at` throws calling `null` rather than naming the clause.
test('handler.at is refused where no server filled its transport — 16.135', () => {
    RPC_SERVER.sendTo = null
    expect(() => here.at('https://notes.test')).toThrow('RULEBOOK 16.135')
})

// 38.287 — THE SEAL KEPT FOR THE APP IS THE BEARER OF A CALL THROUGH `at`, and one the answer refreshes
// replaces it. The keychain is a map and `fetch` answers here. THE REVERT: fill `RPC_SERVER.sendTo` with
// a bare `fetch` in `installServer`; no `authorization` is sent.
test('a call through handler.at carries the seal kept for its app — 38.287', async () => {
    const { kept, restore } = keptSeals()
    kept.set('https://sealed.test', 'sealed')
    const realFetch = globalThis.fetch
    let bearer = null as string | null
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
        bearer = new Headers(init.headers).get('authorization')
        return new Response('"sealed answer"', {
            headers: {
                'content-type': 'application/json',
                'abide-seal': 'refreshed',
            },
        })
    }) as typeof fetch
    try {
        expect(await here.at('https://sealed.test')({ id: 1 })).toBe(
            'sealed answer',
        )
    } finally {
        globalThis.fetch = realFetch
        restore()
    }
    expect(bearer).toBe('Bearer sealed')
    expect(kept.get('https://sealed.test')).toBe('refreshed')
})

// 16.141 — A CALL THAT REACHES NO SERVER SAYS WHERE AND WHY, still a 503 a caller narrows on. THE
// REVERT: hand `noAnswer` no reason in `remoteCopy`; the refusal reads `Service Unavailable` alone.
test('a call through handler.at that reaches no server names the URL and why — 16.141', async () => {
    RPC_SERVER.sendTo = () => () =>
        Promise.reject(new Error('Unable to connect'))
    const refused = (await here
        .at('http://127.0.0.1:9')({ id: 4 })
        .then(
            () => undefined,
            (refusal: unknown) => refusal,
        )) as Error & { status: number }
    expect(here.isError(refused, 'HttpError')).toBe(true)
    expect(refused.status).toBe(503)
    expect(refused.message).toBe(
        'http://127.0.0.1:9/notes/getNote?id=4 could not be reached: Unable to connect',
    )
})

// 16.143 — ONE TRACE OVER BOTH APPS: the call names the span it was made in. THE REVERT: hand `remoteCopy`'s
// transport the request as it is, and the other app starts a trace of its own.
test('handler.at carries the trace it was called in — 16.143', async () => {
    const carried: (string | null)[] = []
    RPC_SERVER.sendTo = () => async (_address, init) => {
        carried.push(new Headers(init.headers).get('traceparent'))
        return Response.json('there')
    }
    const there = here.at('https://traced.test')
    await using app = await inMemoryApp({
        'probe/across.rpc.ts': {
            default: rpc(async () => {
                await there({ id: 4 })
                await there.raw({ id: 4 }, { headers: { traceparent: 'own' } })
                return trace.headers().traceparent
            }),
        },
    })
    const answer = await app.fetch(new Request('http://app.test/probe/across'))
    expect(carried).toEqual([await answer.json(), 'own'])
    await there({ id: 4 })
    expect(carried.at(-1)).toBe(null)
})
