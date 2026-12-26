// 16.9 TO 16.24, 16.42 AND 19.7 — WHAT A HANDLER'S OPTIONS DO, over a served app (spawned, for
// `serve.test.ts`'s reason).

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { rpcRequest } from '#shared/rpcRequest.ts'

import { filledSegments } from '../src/shared/filledSegments.ts'
import { queryText } from '../src/shared/queryText.ts'
import { parseRoutePattern } from '../src/shared/routePattern.ts'
import { rpcFiles, serveApp } from './builtApp.ts'
import { HANG_MILLISECONDS } from './HANG_MILLISECONDS.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const HANDLERS = `import { jsonSchema, memo, refuse, rpc } from '@abide/abide/server'

const order: string[] = []
let innerRuns = 0

export const guarded = rpc(async ({ id, flags }: { id: number; flags?: boolean[] }) => ({ id, type: typeof id, flags }), {
    args: jsonSchema({
        type: 'object',
        properties: { id: { type: 'integer' }, flags: { type: 'array', items: { type: 'boolean' } } },
        required: ['id'],
    }),
    middleware: [
        async (next, ctx) => {
            order.length = 0
            order.push(\`outer:\${typeof (ctx.args() as { id: unknown }).id}\`)
            return next()
        },
        async (next, ctx) => {
            order.push('inner')
            if ((ctx.args() as { id: number }).id === 13) return refuse(451, 'unlucky')
            return next()
        },
    ],
})

export const seenOrder = rpc(() => order)

export const tagged = rpc(async ({ tags }: { tags: string[] }) => tags, { args: jsonSchema({
            type: 'object',
            properties: { tags: { type: 'array', items: { type: 'string' } } },
            required: ['tags'],
        }) })

export const searched = rpc(async ({ q }: { q: string }) => q, { args: jsonSchema({ type: 'object', properties: { q: { type: 'string' } }, required: ['q'] }) })

const PARSED = { type: 'object', properties: { season: { type: 'number' } }, additionalProperties: false }

export const rematched = rpc(async (args: { mediaId: number; tmdbId: number; parsed?: { season?: number } } | { fileIds: number[]; tmdbId: number; parsed?: { season?: number } }) => args, { args: jsonSchema({
            anyOf: [
                { type: 'object', properties: { mediaId: { type: 'number' }, tmdbId: { type: 'number' }, parsed: PARSED }, required: ['mediaId', 'tmdbId'], additionalProperties: false },
                { type: 'object', properties: { fileIds: { type: 'array', items: { type: 'number' }, minItems: 1 }, tmdbId: { type: 'number' }, parsed: PARSED }, required: ['fileIds', 'tmdbId'], additionalProperties: false },
            ],
        }) })

const inner = rpc(() => 'inner value', {
    middleware: [
        async (next) => {
            innerRuns += 1
            return next()
        },
    ],
})

export const callsInner = rpc(async () => [await inner(), innerRuns])

export const pay = rpc.POST(({ amount }: { amount: number }) => ({ paid: amount }), { maxBodySize: 32 })

export const shared = rpc.POST(() => 'shared', { crossOrigin: ['https://partner.example'] })

export const sharedRead = rpc(({ text }: { text: string }) => text.length, { crossOrigin: ['https://partner.example'] })

export const untimed = rpc(() => 1)

export const slow = rpc(() => 1, { timeout: 40_000 })

export const endless = rpc(() => 1, { timeout: Infinity })

export const stalls = rpc(() => new Promise<string>(() => {}), { timeout: 100 })

export const addressOfLookup = rpc(() => guarded.url({ id: 5 }))

let release: () => void = () => {}

async function* lines(n: number) {
    yield 'first ' + n
    await new Promise<void>((resolve) => {
        release = resolve
    })
    yield 'second'
}

const unlucky = {
    middleware: [
        // No args schema, so the annotation types the URL's text (19.9).
        async (next: () => unknown, ctx: { args(): unknown }) =>
            (ctx.args() as { n: number }).n === 13 ? refuse(451, 'unlucky') : next(),
    ],
}

export const streamed = rpc(async function* ({ n }: { n: number }) {
    yield* lines(n)
}, unlucky)

const arrowRuns: Record<number, number> = {}

export const arrowStreamed = rpc(({ n }: { n: number }) => {
    arrowRuns[n] = (arrowRuns[n] ?? 0) + 1
    return lines(n)
}, unlucky)

export const joinedStream = rpc(async () => {
    const first = arrowStreamed({ n: 2 })
    const second = arrowStreamed({ n: 2 })
    setTimeout(() => release(), 10)
    const chunks = [await first, await second]
    return [arrowRuns[2] === 1, ...chunks]
})

export const annotated = rpc(({ id, kind, tags, page = 1 }: { id: number; kind: 'movie' | 'series'; tags?: string[]; page: number }) => ({
            id,
            type: typeof id,
            kind,
            tags,
            page,
        }))

export const mixed = rpc.POST((args: { [key: string]: string | number; [at: number]: number }) => Object.keys(args))

type Branded = string & { readonly __brand: 'Id' }

export const widened = rpc.POST(
    (args: {
        id: Branded
        prices?: Record<number, number>
        data?: { [key: \`data-\${string}\`]: string }
        nothing?: void
    }) => Object.keys(args).sort(),
)

export const dated = rpc.POST(
    (args: { at: Date; until?: Date | null; days?: Date[]; text?: string | Date; range?: [Date, Date]; due?: Date & { readonly __brand: 'Due' }; when?: 'now' | Date; event?: { kind: 'call'; on: Date } | { kind: 'mail'; on: Date; to: string } }) => ({
        at: args.at instanceof Date ? args.at.getTime() : 'text',
        until: args.until instanceof Date ? args.until.getTime() : String(args.until),
        days: (args.days ?? []).every((day) => day instanceof Date),
        text: typeof args.text,
        ...(args.due === undefined ? {} : { due: args.due instanceof Date, when: typeof args.when }),
        range: args.range?.every((day) => day instanceof Date) ?? 'none',
        event: args.event === undefined ? 'none' : args.event.on instanceof Date,
    }),
)

export const onDay = rpc(({ at }: { at?: Date }) => (at instanceof Date ? at.getTime() : String(at)))

export const untilDay = rpc(({ until }: { until?: Date | null }) => (until instanceof Date ? until.getTime() : String(until)))

export const brandedAlone = rpc.POST((id: Branded) => typeof id)

export const optionallyAnnotated = rpc(
    async (args?: { kind?: 'movie' | 'series'; page?: number }) => args ?? 'none',
)

let tallied = 0

export const tally = rpc.POST(({ id, n }: { id: number; n: number }) => {
    tallied += 1
    return id + n
})

export const tallyInProcess = rpc(async () => {
    let refused = { name: '', status: 0, data: undefined as unknown }
    try {
        await tally({ id: 1, n: 'x' as never })
    } catch (thrown) {
        refused = thrown as typeof refused
    }
    const runsAfterRefused = tallied
    const accepted = await tally({ id: 1, n: 2 })
    return { refused: [refused.name, refused.status, refused.data], runsAfterRefused, accepted, runs: tallied }
})

export const researched = rpc(
    ({ home, topic }: { home: string; topic?: string }) => \`\${home}:\${topic ?? '-'}\`,
)

export const featured = rpc(
    ({ category, q }: { category: string | undefined; q: string }) => \`\${category ?? '-'}:\${q}\`,
)

export const filed = rpc.POST(
    ({ deal, tags }: { deal: { name: string; note?: string }; tags: { label: string; hint?: string }[] }) =>
        \`\${deal.name}:\${deal.note ?? '-'}:\${tags[0]?.label}:\${tags[0]?.hint ?? '-'}\`,)

export const undefinedInProcess = rpc(async () => {
    const answered = async (call: () => Promise<unknown>) => {
        try {
            return await call()
        } catch (thrown) {
            const refused = thrown as { name: string; status: number; data: unknown }
            return [refused.name, refused.status, refused.data]
        }
    }
    return [
        await answered(() => researched({ home: 'h', topic: undefined })),
        await answered(() => featured({ category: undefined, q: 'x' })),
        await answered(() =>
            filed({ deal: { name: 'a', note: undefined }, tags: [{ label: 'l', hint: undefined }] }),
        ),
        await answered(() => featured({ category: 'c', q: undefined as never })),
    ]
})

export const releaseStream = rpc(() => {
    release()
    return 'released'
})

export const rawLookup = rpc(async () => {
    const answer = await guarded.raw({ id: 7 })
    return [answer.status, await answer.json()]
})
`

let base = ''
let stop = (): void => {}
const RPC = '/options'

beforeAll(async () => {
    ;({ base, stop } = await serveApp({
        'index.abide': '<main>home</main>',
        ...rpcFiles('options', HANDLERS),
        // 16.55 — the environment's ceiling, for a handler that names none of its own.
        'layout.abide': `<script server>
import { onConfig } from '@abide/abide/server'

onConfig(() => ({ ABIDE_MAX_REQUEST_BODY_SIZE: 1024 }))
</script>
`,
    }))
})

afterAll(() => {
    stop()
    removeTemporaryModules()
})

// 19.7, 19.8 — A URL's TEXT IS COERCED BY THE DECLARED JSON SCHEMA before anything sees it, the
// first rung included. THE REVERT: pass `raw` to the handler rather than `coerceArgs(raw, …)`; the
// rung sees a string and the gate refuses the call 422.
test('a GET arg is coerced from the type its JSON Schema declares — 19.7, 19.8', async () => {
    const answer = await Bun.fetch(
        `${base}${RPC}/guarded?id=42&flags=true&flags=false`,
    )
    expect(answer.status).toBe(200)
    expect(await answer.json()).toEqual({
        id: 42,
        type: 'number',
        flags: [true, false],
    })
    expect(await (await Bun.fetch(`${base}${RPC}/seenOrder`)).json()).toEqual([
        'outer:number',
        'inner',
    ])
})

// 19.7, 19.27 — A GET WHOSE ARGS ARE A UNION is coerced by its arms: numbers read as numbers and a
// nested record from its JSON text. THE REVERT: return the args uncoerced where the document holds no
// `properties`; every arm refuses the text, and the call is 422.
test('a GET whose args are a union is coerced as its arms declare them — 19.7, 19.27', async () => {
    const answer = await Bun.fetch(
        `${base}${RPC}/rematched?mediaId=7&tmdbId=12&parsed=${encodeURIComponent('{"season":2}')}`,
    )
    expect(answer.status).toBe(200)
    expect(await answer.json()).toEqual({
        mediaId: 7,
        tmdbId: 12,
        parsed: { season: 2 },
    })
    const listed = await Bun.fetch(
        `${base}${RPC}/rematched?fileIds=1&fileIds=2&tmdbId=3`,
    )
    expect(listed.status).toBe(200)
    expect(await listed.json()).toEqual({ fileIds: [1, 2], tmdbId: 3 })
})

// 19.9 — THE ANNOTATION IS THE SCHEMA where none is declared: the URL's text arrives as the types
// it names, and what the types refuse is refused before the handler runs. 19.10 — a member the
// handler defaults is not required, whatever the annotation says. THE REVERT: drop `args` from the
// mount row in `handlersUnder`; `id` arrives the string `'42'`, and `id=abc` and `kind=film` both
// reach the handler and answer 200. Drop `defaulted` from `argsSchemaOf` and the first call is 422.
// 19.18 — and a member the annotation does not declare is refused: drop `additionalProperties`
// from `objectOf` and `extra=1` reaches the handler and answers 200.
test('a GET typed only by its annotation is coerced and held to it — 19.9, 19.10, 19.18', async () => {
    const answer = await Bun.fetch(
        `${base}${RPC}/annotated?id=42&kind=movie&tags=a`,
    )
    expect(answer.status).toBe(200)
    expect(await answer.json()).toEqual({
        id: 42,
        type: 'number',
        kind: 'movie',
        tags: ['a'],
        page: 1,
    })
    expect(
        await (
            await Bun.fetch(`${base}${RPC}/annotated?id=1&kind=series&page=3`)
        ).json(),
    ).toEqual({ id: 1, type: 'number', kind: 'series', page: 3 })
    for (const query of [
        'id=abc&kind=movie',
        'id=1&kind=film',
        'kind=movie',
        'id=1&kind=movie&extra=1',
    ]) {
        const refused = await Bun.fetch(`${base}${RPC}/annotated?${query}`)
        expect(`${query} ${refused.status}`).toBe(`${query} 422`)
        expect(((await refused.json()) as { type: string }).type).toBe(
            'tag:abide.dev,2026:ValidationError',
        )
    }
})

// 19.11, 19.18 — A TYPE THE WALK CANNOT SAY WIDENS, and what it can is still held. THE REVERTS, in
// `argsSchemaOf`: drop `primitiveIn`, and `id` is refused as no object; read a number's index as a
// pattern's, and a price of text is let through; drop the pattern's, and `data` is refused.
test('a branded id, and an index of numbers or a pattern, are args a call can make — 19.11, 19.18', async () => {
    const post = async (body: unknown): Promise<number> =>
        (
            await Bun.fetch(`${base}${RPC}/widened`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(body),
            })
        ).status
    const calls: [unknown, number][] = [
        [{ id: 'a' }, 200],
        [{ id: 'a', prices: { 1: 2 } }, 200],
        [{ id: 'a', data: { 'data-x': 'y' } }, 200],
        // `a?: void` holds nothing to check: an empty `type` list is what no value is.
        [{ id: 'a', nothing: 1 }, 200],
        // What the types do say is refused as it was.
        [{ id: 5 }, 422],
        [{ id: 'a', prices: { 1: 'two' } }, 422],
        [{ id: 'a', extra: 1 }, 422],
    ]
    for (const [body, due] of calls)
        expect(`${JSON.stringify(body)} ${await post(body)}`).toBe(
            `${JSON.stringify(body)} ${due}`,
        )
})

// 19.32 — A `Date` CROSSES AS ITS ISO TEXT AND IS HANDED AS A `Date`. THE REVERTS: drop `isDate` in
// `argsSchemaOf`, and the text is refused as no object, 422; drop `DATED_ARGS` in `acceptedArgs`, and the
// handler reads `text`.
test('a Date arg is handed as a Date, from a body and from a query — 19.32', async () => {
    const post = async (body: unknown): Promise<string> => {
        const answer = await Bun.fetch(`${base}${RPC}/dated`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
        })
        return `${answer.status} ${answer.ok ? await answer.text() : ''}`
    }
    const at = new Date('2026-12-01T10:00:00Z')
    expect(await post({ at, until: null, days: [at], text: at })).toBe(
        `200 {"at":${at.getTime()},"until":"null","days":true,"text":"string","range":"none","event":"none"}`,
    )
    expect(await post({ at: '2026-12-01', until: at })).toBe(
        `200 {"at":${Date.parse('2026-12-01')},"until":${at.getTime()},"days":true,"text":"undefined","range":"none","event":"none"}`,
    )
    // Each in a list of two and in a union of records, wherever the arms agree.
    const deep = await post({
        at,
        range: [at, at],
        event: { kind: 'mail', on: at, to: 'ada' },
    })
    expect(deep).toContain('"range":true,"event":true')
    expect(await post({ at, range: ['soon', at] })).toBe('422 ')
    expect(await post({ at, due: at, when: at })).toContain(
        '"due":true,"when":"object"',
    )
    expect(await post({ at, due: at, when: 'now' })).toContain(
        '"due":true,"when":"string"',
    )
    for (const refused of ['soon', '', '2026-13-40', '2026-02-30', 5])
        expect(`${refused} ${await post({ at: refused })}`).toBe(
            `${refused} 422 `,
        )
    const asked = async (query: string, of = 'onDay'): Promise<string> => {
        const answer = await Bun.fetch(`${base}${RPC}/${of}${query}`)
        return `${answer.status} ${answer.ok ? await answer.text() : ''}`
    }
    // As `rpcRequest` writes it: a browser's call is what has to be read back.
    const written = (args: Record<string, unknown>): string =>
        `?${queryText(args)}`
    expect(await asked(written({ until: at }), 'untilDay')).toBe(
        `200 ${at.getTime()}`,
    )
    expect(await asked(written({ until: null }), 'untilDay')).toBe('200 "null"')
    expect(await asked('?until=', 'untilDay')).toBe('200 "null"')
    expect(await asked('?until=soon', 'untilDay')).toBe('422 ')
    // A path carries no period, and a whole second's ISO text needs none.
    const days = parseRoutePattern('/day/[at]')
    expect(filledSegments(days, { at }, 'day')).toBe(
        `/day/${encodeURIComponent('2026-12-01T10:00:00Z')}`,
    )
    expect(await asked(written({ at }))).toBe(`200 ${at.getTime()}`)
    // A form posts a date left unset as blank.
    expect(await asked('?at=')).toBe('200 "undefined"')
    expect(await asked('?at=soon')).toBe('422 ')
})

// 19.11 — TEXT KEYS HOLD A NUMBER'S. THE REVERT: let the last index win; `a` is refused as no number, 422.
test('a record indexed by text and by number takes what the text index does — 19.11', async () => {
    const answer = await Bun.fetch(`${base}${RPC}/mixed`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ a: 'x', 1: 2 }),
    })
    expect(answer.status).toBe(200)
})

// 11.86 — A BRANDED PRIMITIVE IS NO RECORD, so a call sending nothing is handed no `{}`. THE REVERT: count
// any intersection a record in `argsTakeRecord`; the handler reads `object`.
test('an absent branded primitive is not handed as a record — 11.86', async () => {
    const answer = await Bun.fetch(`${base}${RPC}/brandedAlone`, {
        method: 'POST',
    })
    expect(await answer.text()).toBe('"undefined"')
})

// 19.9 OVER AN OPTIONAL RECORD — a handler whose parameter is optional is keyed (11.2), so its
// annotation is the schema too, and no args at all is still an answer. THE REVERT: drop the
// optional-parameter arm from `Declare`; the `Rpc` is typed as taking no args, no schema is derived,
// and `kind=film` reaches the handler and answers 200.
test('an optional args record is held to its annotation — 19.9, 11.2', async () => {
    const plain = await Bun.fetch(`${base}${RPC}/optionallyAnnotated`)
    expect(await plain.json()).toBe('none')
    const coerced = await Bun.fetch(
        `${base}${RPC}/optionallyAnnotated?kind=movie&page=2`,
    )
    expect(await coerced.json()).toEqual({ kind: 'movie', page: 2 })
    const refused = await Bun.fetch(
        `${base}${RPC}/optionallyAnnotated?kind=film`,
    )
    expect(refused.status).toBe(422)
})

// 19.9 ON A BODY: JSON carries its own types, and the annotation still holds them. THE REVERT, as
// above: the string reaches `pay` and is echoed back 200.
test('a mutation body is held to its annotation — 19.9', async () => {
    const refused = await Bun.fetch(`${base}${RPC}/pay`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"amount":"five"}',
    })
    expect(refused.status).toBe(422)
})

// 15.8, 19.9 — THE ANNOTATION HOLDS A CALL MADE IN PROCESS AS IT HOLDS ONE OVER THE WIRE: refused 422
// before the body runs, with the wire's `Issues`, and good args still answered. THE REVERT: `normalized`
// for `acceptedArgs` in the `Rpc`'s call in `rpc.ts`; the wire still answers 422, but the call in
// process runs the body with `n = 'x'` — `runsAfterRefused` 1 rather than 0, `runs` 2 rather than 1,
// and no refusal caught.
test('a call in process is held to the annotation as the wire holds it — 15.8, 19.9', async () => {
    const wire = await Bun.fetch(`${base}${RPC}/tally`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"id":1,"n":"x"}',
    })
    expect(wire.status).toBe(422)
    const wired = (await wire.json()) as { type: string; data: unknown }
    expect(wired.type).toBe('tag:abide.dev,2026:ValidationError')
    expect(
        await (await Bun.fetch(`${base}${RPC}/tallyInProcess`)).json(),
    ).toEqual({
        refused: ['ValidationError', 422, wired.data],
        runsAfterRefused: 0,
        accepted: 3,
        runs: 1,
    })
})

// 15.8, 19.25 — AN `undefined` MEMBER IS AN ABSENT ONE, in process as on the wire: a URL omits it
// (30.28) and JSON drops it, so a `?:` member and a `| undefined` one, at the top of the args or inside
// a record a body carries, are answered as the wire answers them, and a required member left
// `undefined` is refused as the wire refuses it. THE REVERT: `holds` in `validateJson` answering
// `Object.hasOwn(value, key)` alone; the wire still answers, and each of the first three calls in
// process is refused 422 `must be string, was undefined`.
test('an undefined member is held as the wire holds it, absent — 15.8, 19.25, 30.28', async () => {
    const wired = async (
        method: 'GET' | 'POST',
        name: string,
        args: Record<string, unknown>,
    ): Promise<unknown> => {
        const request = rpcRequest(method, `${RPC}/${name}`, args)
        const answer = await Bun.fetch(`${base}${request.url}`, request.init)
        return [answer.status, await answer.json()]
    }
    expect(
        await wired('GET', 'researched', { home: 'h', topic: undefined }),
    ).toEqual([200, 'h:-'])
    expect(
        await wired('GET', 'featured', { category: undefined, q: 'x' }),
    ).toEqual([200, '-:x'])
    expect(
        await wired('POST', 'filed', {
            deal: { name: 'a', note: undefined },
            tags: [{ label: 'l', hint: undefined }],
        }),
    ).toEqual([200, 'a:-:l:-'])
    const missing = (await wired('GET', 'featured', {
        category: 'c',
        q: undefined,
    })) as [number, { data: unknown }]
    expect(missing[0]).toBe(422)
    expect(
        await (await Bun.fetch(`${base}${RPC}/undefinedInProcess`)).json(),
    ).toEqual([
        'h:-',
        '-:x',
        'a:-:l:-',
        ['ValidationError', 422, missing[1].data],
    ])
})

// 30.28 — AN EMPTY LIST CROSSES THE URL AS ONE, spelled by the browser's own `rpcRequest` and read
// back by the server: alone, where the query would otherwise be empty and the args `undefined`, and
// beside other members, where it would otherwise be missing. `['']` stays the one-member list it is.
// THE REVERT: skip an empty list in `queryText` as before; the lone one is refused 422 and the
// other arrives without its member.
test('an empty list arg reaches the handler as an empty list — 30.28, 19.7', async () => {
    const called = async (
        name: string,
        args: Record<string, unknown>,
    ): Promise<[number, unknown]> => {
        const answer = await Bun.fetch(
            `${base}${rpcRequest('GET', `${RPC}/${name}`, args).url}`,
        )
        return [answer.status, await answer.json()]
    }
    expect(await called('tagged', { tags: [] })).toEqual([200, []])
    expect(await called('tagged', { tags: [''] })).toEqual([200, ['']])
    expect(await called('guarded', { id: 42, flags: [] })).toEqual([
        200,
        { id: 42, type: 'number', flags: [] },
    ])
})

// 16.18, 19.7 — A BARE NAME IS AN EMPTY LIST ONLY WHERE THE SCHEMA DECLARES AN ARRAY: a text member
// given `?q` keeps the `''` `URLSearchParams` reads it as. THE REVERT: turn every bare name into `[]`
// ahead of the schema, as `answerRpc` once did; `?q` is refused 422, a list where a string is due.
test('a bare name for a text arg stays text — 16.18, 19.7', async () => {
    const answer = await Bun.fetch(`${base}${RPC}/searched?q`)
    expect([answer.status, await answer.json()]).toEqual([200, ''])
})

// 16.18, 16.21 — `ctx.args()` VALIDATES, and its refusal leaves the whole onion at its own status.
test('an arg that fails the schema is refused by ctx.args() — 16.18', async () => {
    const answer = await Bun.fetch(`${base}${RPC}/guarded?id=forty`)
    expect(answer.status).toBe(422)
    expect(((await answer.json()) as { type: string }).type).toBe(
        'tag:abide.dev,2026:ValidationError',
    )
})

// 16.16 — A RUNG ANSWERS IN THE HANDLER'S PLACE by returning, a refusal included.
test('a rung short-circuits with a refusal — 16.16', async () => {
    const answer = await Bun.fetch(`${base}${RPC}/guarded?id=13`)
    expect(answer.status).toBe(451)
})

// 16.11 — THE RUNGS RUN IN PROCESS as they do over the wire. THE REVERT: have `call` reach the handler
// directly, as before; the in-process call answers with the rung never having run, 0 where 1 is due.
test('a handler called in process runs its rungs — 16.11', async () => {
    const answer = await Bun.fetch(`${base}${RPC}/callsInner`)
    expect(await answer.json()).toEqual(['inner value', 1])
})

// 16.13 — the body ceiling, from the declared length.
test('a mutation over maxBodySize is refused 413 — 16.13', async () => {
    const small = await Bun.fetch(`${base}${RPC}/pay`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ amount: 5 }),
    })
    expect(await small.json()).toEqual({ paid: 5 })
    const large = await Bun.fetch(`${base}${RPC}/pay`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ amount: 5, note: 'x'.repeat(64) }),
    })
    expect(large.status).toBe(413)
})

// 16.55 — A BODY THAT NEVER SAID HOW LONG IT WAS IS BOUNDED AS IT STREAMS, at the handler's ceiling
// and at the environment's. THE REVERT: read the body with `request.text()` in `argsOf` rather than
// through `bodyUnder`; both are paid 200.
test('a streamed body over the ceiling is refused 413 — 16.55', async () => {
    const streamed = (text: string) =>
        new ReadableStream<Uint8Array>({
            start(controller) {
                controller.enqueue(new TextEncoder().encode(text))
                controller.close()
            },
        })
    const overHandler = await Bun.fetch(`${base}${RPC}/pay`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: streamed(JSON.stringify({ amount: 5, note: 'x'.repeat(64) })),
    })
    expect(overHandler.status).toBe(413)
    const overEnvironment = await Bun.fetch(`${base}${RPC}/shared`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: streamed(JSON.stringify({ note: 'x'.repeat(2048) })),
    })
    expect(overEnvironment.status).toBe(413)
    // AND UNDER IT, the streamed body is still the args.
    const under = await Bun.fetch(`${base}${RPC}/pay`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: streamed('{"amount":5}'),
    })
    expect(await under.json()).toEqual({ paid: 5 })
})

// 16.59 OVER THE WIRE — a call that timed out is answered at the refusal's own status. THE REVERT:
// drop the `timeLoad` call in `#shared/reactive/callLoad.ts`; the request hangs until the test's own
// timeout.
test('a call that goes its timeout without settling is answered 504 — 16.59', async () => {
    const answer = await Bun.fetch(`${base}${RPC}/stalls`)
    expect(answer.status).toBe(504)
    expect(await answer.json()).toMatchObject({
        type: 'about:blank',
        title: 'Gateway Timeout',
        status: 504,
    })
})

// 16.13, 16.24 — A MUTATION FROM ANOTHER ORIGIN IS REFUSED, unless the handler named that origin, and
// then abide answers its preflight. THE REVERT: skip the origin gate; the stranger's POST is paid 200.
test('a cross-origin mutation is refused unless declared, and its preflight answered — 16.13, 16.24', async () => {
    const stranger = await Bun.fetch(`${base}${RPC}/pay`, {
        method: 'POST',
        headers: {
            origin: 'https://stranger.example',
            'content-type': 'application/json',
        },
        body: '{"amount":1}',
    })
    expect(stranger.status).toBe(403)

    const preflight = await Bun.fetch(`${base}${RPC}/shared`, {
        method: 'OPTIONS',
        headers: {
            origin: 'https://partner.example',
            'access-control-request-method': 'POST',
            'access-control-request-headers': 'content-type',
        },
    })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-origin')).toBe(
        'https://partner.example',
    )
    expect(preflight.headers.get('access-control-allow-methods')).toBe('POST')

    // 16.24 — an `OPTIONS` naming no method is no preflight, so 15.17 answers it. THE REVERT: hand it
    // the route's first handler; this one is preflighted 204.
    const methodless = await Bun.fetch(`${base}${RPC}/shared`, {
        method: 'OPTIONS',
        headers: { origin: 'https://partner.example' },
    })
    expect(methodless.status).toBe(405)
    expect(methodless.headers.get('allow')).toBe('POST')

    const partner = await Bun.fetch(`${base}${RPC}/shared`, {
        method: 'POST',
        headers: { origin: 'https://partner.example' },
    })
    expect(partner.status).toBe(200)
    expect(partner.headers.get('access-control-allow-origin')).toBe(
        'https://partner.example',
    )
    expect(partner.headers.get('vary')).toContain('origin')

    // The page's own origin is not crossing anything.
    const own = await Bun.fetch(`${base}${RPC}/pay`, {
        method: 'POST',
        headers: { origin: base, 'content-type': 'application/json' },
        body: '{"amount":2}',
    })
    expect(own.status).toBe(200)
})

// 16.24, 16.114 — A LONG READ FROM ANOTHER ORIGIN IS A `QUERY`, which a browser preflights. THE REVERT: hand
// `routed` the method as asked; the preflight is a 405.
test("a cross-origin GET's preflight admits the QUERY a long one is sent as — 16.24, 16.114", async () => {
    const preflight = await Bun.fetch(`${base}${RPC}/sharedRead`, {
        method: 'OPTIONS',
        headers: {
            origin: 'https://partner.example',
            'access-control-request-method': 'QUERY',
            'access-control-request-headers': 'content-type',
        },
    })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-methods')).toBe(
        'GET, QUERY',
    )
})

// 21.19 — A HANDLER THAT DID NOT DECLARE `crossOrigin` IS NOT ANOTHER ORIGIN'S TO READ: its `GET` is
// answered, and the browser is not told it may hand the body over. 21.7 — whether it is depends on
// `Origin`, so the same-origin answer says so too. THE REVERT: stamp `access-control-allow-origin`
// on every crossing answer in `stamped`; the stranger's reads its own origin back.
test('a GET from an origin the handler did not admit carries no allow-origin — 21.19, 21.7', async () => {
    const stranger = await Bun.fetch(`${base}${RPC}/seenOrder`, {
        headers: { origin: 'https://stranger.example' },
    })
    expect(stranger.status).toBe(200)
    expect(stranger.headers.get('access-control-allow-origin')).toBeNull()
    const own = await Bun.fetch(`${base}${RPC}/seenOrder`)
    expect(own.headers.get('vary')).toContain('origin')
})

// 16.9, 16.42 — `url` is the address a call makes, and `raw` the same call as its response.
test('rpc.url builds the address and rpc.raw answers the call as a response — 16.9, 16.42', async () => {
    expect(
        await (await Bun.fetch(`${base}${RPC}/addressOfLookup`)).json(),
    ).toBe(`${RPC}/guarded?id=5`)
    expect(await (await Bun.fetch(`${base}${RPC}/rawLookup`)).json()).toEqual([
        200,
        { id: 7, type: 'number' },
    ])
})

// 16.32 BEHIND A RUNG — A STREAMING HANDLER'S CHUNKS LEAVE AS THEY LAND. The onion's center is async
// and a `Reactive` is thenable, so a rung between the call and a generator used to settle the stream
// and answer its accumulation when it closed. The generator here does not close until the test asks
// it to, AFTER the first chunk has arrived — so a collecting onion never sends that chunk, and the
// race below reports it. No clock is read: the order is the claim.
//
// AND A HANDLER HANDING ONE BACK (9.6) as much as one declared `async function*`.
//
// THE REVERT: await `reach` in `rpc.ts`'s center in place of `streamingOrSettled`; the first read
// loses the race, and the answer is `application/json` rather than jsonl.
test.each(['streamed', 'arrowStreamed'])(
    'a streaming handler behind a rung sends each chunk as it lands — %s, 16.32, 16.11',
    async (name) => {
        const answer = await Bun.fetch(`${base}${RPC}/${name}?n=1`)
        expect(answer.headers.get('content-type')).toStartWith(
            'application/jsonl',
        )
        const reader = (answer.body as ReadableStream<Uint8Array>).getReader()
        const decoder = new TextDecoder()
        const first = await Promise.race([
            reader.read().then((step) => decoder.decode(step.value)),
            Bun.sleep(HANG_MILLISECONDS).then(
                () => 'nothing before the stream closed',
            ),
        ])
        expect(first).toContain('"first 1"')
        await Bun.fetch(`${base}${RPC}/releaseStream`)
        let rest = ''
        for (;;) {
            const step = await reader.read()
            if (step.done) break
            rest += decoder.decode(step.value)
        }
        expect(rest).toContain('"second"')

        // And the rung still answers in the handler's place (16.16), at its own status.
        expect((await Bun.fetch(`${base}${RPC}/${name}?n=13`)).status).toBe(451)
    },
)

// 1.8 BEHIND A RUNG — A SECOND CALL WITH THE SAME ARGS JOINS THE STREAM, and both read every chunk:
// the value the call reaches is a stream of its own (9.6), not the one-shot generator the center
// hands it. Joined is the body run once for those args — counted rather than compared, since each
// call answers a promise of its own (16.3), and the handler awaiting them reruns as their value
// moves (11.74). THE REVERT: drop the `isAsyncIterable` arm of `absorb`'s settle; the value holds
// the generator, and neither await is the chunks.
test('two calls with the same args behind a rung join one stream and read all of it — 1.8, 9.6', async () => {
    expect(
        await (await Bun.fetch(`${base}${RPC}/joinedStream`)).json(),
    ).toEqual([true, ['first 2', 'second'], ['first 2', 'second']])
})
