import { expect, test } from 'bun:test'

import { response, rpc } from '#server'
import { inScope } from '#server/requestScope.ts'
import {
    busy,
    type Failed,
    flushSync,
    type Middleware,
    type Reactive,
    reactive,
    ready,
    refuse,
    watch,
} from '#shared'
import { answered } from '#shared/answerOf.ts'
import type { CALL_ENTRY } from '#shared/reactive/callAnswer.ts'
import { keyedValue } from '#shared/reactive/index.ts'
import { reachOf, type RpcContext } from '#shared/rpc.ts'

// 16.6 — GET OVER A PLAIN FUNCTION IS GET OVER THE `reactive` OF IT, so a parameter makes it keyed
// and a second call with the same args joins the first (1.8). The work is what is asserted: a
// call that reran the body still answers the same invoice. THE REVERT: have each call wrap
// `handler(args)` in a fresh `reactive` instead of reaching one — the second call hands back a
// different value, and the body runs again for an invoice that was already held.
test('a plain handler is the reactive of itself, and a repeated call joins it — 16.6', async () => {
    let ran = 0
    const getInvoice = rpc(async ({ id }: { id: string }) => {
        ran += 1
        return { id, total: 1240 }
    })

    const first = reachOf(getInvoice, { id: '42' })
    expect(await first).toEqual({ id: '42', total: 1240 })
    expect(reachOf(getInvoice, { id: '42' })).toBe(first)
    expect(await getInvoice({ id: '42' })).toEqual({ id: '42', total: 1240 })
    expect(ran).toBe(1)

    await getInvoice({ id: '7' })
    expect(ran).toBe(2)
})

// 16.3 — THE CALL HANDS BACK THE HANDLER'S OWN `Reactive`, and 16.5 — which arm the handler takes
// is read off a brand. A `Keyed` and a one-parameter plain function have one shape between them.
// THE REVERT: drop `isKeyed(handler)` from the arm test in `rpc.ts`; the `Keyed` is then wrapped
// as a plain function whose body returns an entry, and the call hands back a second value
// adopting the first rather than the entry — the identity check fails with the same totals on
// screen, which is why it is identity that is asserted.
test('a reactive handler is reached, not wrapped — 16.3, 16.5', () => {
    const totals = keyedValue(({ region }: { region: string }) => region.length)
    const getTotals = rpc(totals as never)
    expect(reachOf(getTotals, { region: 'north' })).toBe(
        totals({ region: 'north' }),
    )
})

// 16.7 — A MUTATION IS A WRITE EACH TIME. A `GET` serves what it holds to the next caller; a `POST`
// over the same function runs again, because its `ttl` defaults to 0. THE REVERT: build the
// mutation's `reactive` without `{ ttl: 0 }`; the second payment is served the first one's answer
// and the body runs 1 time where 2 are due.
test('a mutation runs again on a later call, where a read serves what it holds — 16.7', async () => {
    let reads = 0
    let payments = 0
    const readInvoice = rpc(({ id }: { id: string }) => {
        reads += 1
        return id
    })
    const payInvoice = rpc.POST(({ id }: { id: string }) => {
        payments += 1
        return id
    })

    await readInvoice({ id: '42' })
    await payInvoice({ id: '42' })
    await Bun.sleep(0)
    await readInvoice({ id: '42' })
    await payInvoice({ id: '42' })

    expect(reads).toBe(1)
    expect(payments).toBe(2)
})

// 59.1, 16.7 — A `ttl` GIVEN `undefined` IS NO `ttl` DECLARED, and the mutation's 0 stands. THE REVERT:
// spread the handler's options over `{ ttl: 0 }` with `undefined` kept; the second payment is served
// the first one's answer and the body runs 1 time where 2 are due.
test('a mutation given a ttl of undefined still runs again on a later call — 59.1, 16.7', async () => {
    let payments = 0
    const payInvoice = rpc.POST(
        ({ id }: { id: string }) => {
            payments += 1
            return id
        },
        { ttl: undefined },
    )

    await payInvoice({ id: '42' })
    await Bun.sleep(0)
    await payInvoice({ id: '42' })

    expect(payments).toBe(2)
})

// 16.7 IN ONE TURN — the `ttl` of 0 is dropped by a timer, and a second call awaited straight after
// the first reached the answer before the timer did. THE REVERT: drop the `outlived` check in the
// keyed reach and the `dropExpired` in `rpc.ts`; each body runs 1 time where 2 are due.
test('a mutation called again in the same turn runs again — 16.7', async () => {
    let payments = 0
    const payInvoice = rpc.POST(({ id }: { id: string }) => {
        payments += 1
        return id
    })
    let pings = 0
    const ping = rpc.POST(() => {
        pings += 1
        return pings
    })

    await payInvoice({ id: '42' })
    await payInvoice({ id: '42' })
    await ping()
    await ping()

    expect(payments).toBe(2)
    expect(pings).toBe(2)
})

// 16.6 — A PLAIN HANDLER TAKES THE VALUE'S OPTIONS BESIDE THE ADDRESS'S, in one object: the gate
// refuses before the body runs, and a mutation that declares a `ttl` is held for it rather than
// 16.7's 0. The type half is `isError` narrowing to the `ValidationError` the `args` gate added,
// and the `@ts-expect-error`s keep a value's option unspellable over a `Reactive` or a `Keyed`
// that has decided its own. THE REVERT: build the plain
// handler's value with `cacheOptions` alone in `rpc.ts`; the body runs for the negative id —
// `body runs: 1` — and the payment runs 2 times where 1 is due.
test("a plain handler's options build its value too — 16.6", async () => {
    let runs = 0
    const getInvoice = rpc(
        ({ id }: { id: number }) => {
            runs += 1
            return id * 2
        },
        {
            args: (value: unknown) => {
                if ((value as { id: number }).id < 0)
                    throw new Error('id must not be negative')
                return value as { id: number }
            },
            description: 'An invoice, by id.',
        },
    )
    const refused: unknown = await getInvoice({ id: -1 }).catch(
        (failure: unknown) => failure,
    )
    expect(`body runs: ${runs}`).toBe('body runs: 0')
    expect(getInvoice.isError(refused, 'ValidationError')).toBe(true)
    expect(getInvoice.description).toBe('An invoice, by id.')
    expect(await getInvoice({ id: 4 })).toBe(8)

    let payments = 0
    const payInvoice = rpc.POST(
        ({ id }: { id: string }) => {
            payments += 1
            return id
        },
        { ttl: 60_000 },
    )
    await payInvoice({ id: '42' })
    await Bun.sleep(0)
    await payInvoice({ id: '42' })
    expect(`payments: ${payments}`).toBe('payments: 1')

    const byId = keyedValue(({ id }: { id: string }) => id)
    // A keyed value handed in has decided its own options.
    rpc(byId as never, { ttl: 0 })
})

// 16.1, 16.6 — A VALUE IS A HANDLER, `reactive`'s value overload given an address: it answers what
// it holds, a promise adopted, and takes a value's options beside the address's. The type half is
// the annotations: `string` and `number` only compile where the value arm typed the `Rpc`, and the
// `@ts-expect-error` keeps a plain function whose options are wrong from falling through to it.
// THE REVERT: drop the value arm from `Declare` — the three declarations fail typecheck, and the
// `@ts-expect-error` still holds.
test('a value is a handler, answering what it holds — 16.1, 16.6', async () => {
    const greeting = rpc('hello')
    const answer = rpc(Promise.resolve(42), { description: 'The answer.' })
    const limit = rpc(10, {
        methods: ['GET', 'PUT'],
        schema: (value: unknown) => value as number,
    })
    const text: string = await greeting()
    const number: number = await answer()
    expect([text, number, await limit()]).toEqual(['hello', 42, 10])
    expect(answer.description).toBe('The answer.')
    // @ts-expect-error a body's options are checked against the body, not read as a value's
    rpc(() => 1, { ttl: 'soon' })
})

// 16.8 — A REFUSAL IS THE HANDLER'S OWN, carried on the value and narrowed by name on the `Rpc`.
// The type half is the assignment inside the guard: `e.data.path` only compiles where the guard
// narrowed `e` to `NotFound`.
test('a refusal lands on the value and narrows by name — 16.8', async () => {
    const getInvoice = rpc(async ({ id }: { id: string }) =>
        id === '42'
            ? { number: 'INV-0042' }
            : refuse.notFound({ path: `/invoices/${id}`, method: 'GET' }),
    )
    const error: unknown = await getInvoice({ id: 'nope' }).catch(
        (failure: unknown) => failure,
    )
    expect(getInvoice.isError(error, 'NotFound')).toBe(true)
    if (getInvoice.isError(error, 'NotFound')) {
        const path: string = error.data.path
        expect(path).toBe('/invoices/nope')
    }
    expect(getInvoice.isError(error, 'ValidationError')).toBe(false)
})

// 16.8, 16.86 — A REFUSAL A RUNG NAMES IS THE `Rpc`'s, beside the handler's own: a rung declared once as a
// `Middleware` naming what it refuses with, and one written inline at the declaration, each carry
// theirs, and a rung naming none (`Middleware`'s default) widens nothing. The type half is the
// annotations: `Names` only compiles as the exact union, and `error.data.owner` only where `isError`
// narrowed to the rung's refusal. THE REVERT: drop `| RungRefusals<Answers>` from the keyed
// plain-function arm in `rpc.ts` — `Names` is `"HttpError" | "Stale" | "ValidationError"` and the
// `.data.owner` read fails typecheck on `never`.
test("a rung's named refusal is on the Rpc's failures, and narrows by name — 16.8, 16.86", async () => {
    const stale = refuse.named('Stale', {
        status: 409,
        message: 'Changed since read.',
    })
    const notYours = refuse.named('NotYours', {
        status: 403,
        message: 'Not yours.',
        schema: (data: unknown) => data as { owner: string },
    })
    const owned: Middleware<
        never,
        { args: () => unknown },
        Failed<'NotYours', { owner: string }>
    > = async (next, ctx) =>
        (ctx.args() as { home: string }).home === 'mine'
            ? next()
            : notYours({ owner: 'someone' })
    const open: Middleware = async (next) => next()
    const save = rpc.POST(
        async ({ home }: { home: string; fresh: boolean }) =>
            home === 'stale' ? stale() : home,
        {
            middleware: [
                open,
                owned,
                async (next, ctx) =>
                    ctx.args().fresh
                        ? next()
                        : refuse.named('Late', { status: 410 })(),
            ],
        },
    )
    type Names = NonNullable<
        ReturnType<typeof save>[typeof CALL_ENTRY]
    >['failures'] extends { name: infer Name }
        ? Name
        : never
    const names: [Names] extends [
        'HttpError' | 'Late' | 'NotYours' | 'Stale' | 'ValidationError',
    ]
        ? [
              'HttpError' | 'Late' | 'NotYours' | 'Stale' | 'ValidationError',
          ] extends [Names]
            ? true
            : false
        : false = true

    // A rung reads the request, so the call is made inside one.
    const error: unknown = await inScope(new Request('http://app/'), () =>
        save({ home: 'theirs', fresh: true }).catch(
            (failure: unknown) => failure,
        ),
    )
    const owners: string[] = []
    if (save.isError(error, 'NotYours')) owners.push(error.data.owner)
    expect([names, owners]).toEqual([true, ['someone']])
})

// 16.86 — A RUNG LISTED BY A HELPER IS READ AS ONE LISTED INLINE: a list a function builds is not
// typed in context, so each `Middleware` in it is read at its erased signature, and its `Refused`
// must survive that read. And a generic helper's rung takes its `Args` from the handler it is listed
// on, and a keyed handler's `Args` are its own whatever a rung's `Extra` asks of them. Types only:
// each line compiles where the list carried what it should. THE REVERTS: drop
// `Result`'s bound in `Middleware.ts` — `Result` erases to `unknown`, which absorbs `Refused`, and
// `failure.name` fails typecheck on `never` (as does the inline list's above); drop the plain array
// arm of `RpcOptions['middleware']` — `guarded`'s helper takes `Args` as `unknown`, and no overload
// matches; drop that arm's `NoInfer` — the keyed handlers' `Args` are inferred off `owned`'s
// `args: () => unknown` as well as off `realms`, and no overload matches either.
test("a helper's rungs carry their refusals, and take the handler's args — 16.86", () => {
    const owned: Middleware<
        never,
        { args: () => unknown },
        Failed<'NotYours', undefined>
    > = async (next) => next()
    const listed = (): (typeof owned)[] => [owned]
    const tupled = () => [owned] as const
    const forArgs = <Args>(): ((
        next: (ctx?: RpcContext<Args>) => Promise<unknown>,
        ctx: RpcContext<Args>,
    ) => unknown)[] => []
    const realms = keyedValue((args: { home: string }) => args.home)
    const names: string[] = []
    const failure: unknown = refuse.named('NotYours', { status: 403 })()
    for (const handler of [
        rpc.POST(({ home }: { home: string }) => home, {
            middleware: listed(),
        }),
        rpc.POST(({ home }: { home: string }) => home, {
            middleware: tupled(),
        }),
        rpc.POST(({ home }: { home: string }) => home, {
            middleware: [...listed()],
        }),
        rpc(realms as never, { middleware: [owned] }),
        rpc(realms as never, { middleware: listed() }),
    ])
        if (handler.isError(failure, 'NotYours')) names.push(failure.name)
    const guarded = rpc.POST(({ home }: { home: string }) => home, {
        middleware: forArgs(),
    })
    expect([names, guarded.method]).toEqual([
        ['NotYours', 'NotYours', 'NotYours', 'NotYours', 'NotYours'],
        'POST',
    ])
})

// 16.87 — A DECLARED `args` TYPES THE HANDLER'S PARAMETER, so the body is not annotated a second
// time. The type half is `Typed`, which is `never` for `any`: each read only compiles where the
// member took the schema's type rather than the `any` an unannotated destructuring falls back to.
// THE REVERT: write `Schema<NoInfer<Args>>` in `Shaping`'s `args` — `n` and `name` are `any`, and
// both reads fail typecheck, `any` assigned to `never`.
test("a declared args types the handler's parameter — 16.87", async () => {
    type Typed<Value> = 0 extends 1 & Value ? never : Value
    const double = rpc.POST(
        ({ n }) => {
            const read: Typed<typeof n> = n
            return read * 2
        },
        { args: (value: unknown) => value as { n: number } },
    )
    const greet = rpc(
        ({ name }) => {
            const read: Typed<typeof name> = name
            return `hi ${read}`
        },
        { args: (value: unknown) => value as { name: string } },
    )
    expect([await double({ n: 2 }), await greet({ name: 'ada' })]).toEqual([
        4,
        'hi ada',
    ])
})

// 16.8, 19.9 — A HANDLER WHOSE ARGS THE ANNOTATION CHECKS CARRIES THE `ValidationError` THE WIRE
// REFUSES THEM WITH, no `args` gate declared: the schema 19.9 derives is an object's wherever `Args` is
// one record, and a call outside the process that does not hold to it is answered 422 before the body
// runs. No args, a scalar, a list or a union of records derive none, and carry none. The type half is
// the reads: `refused.data.n` only compiles where `isError` narrowed to the annotation's refusal, and
// each `@ts-expect-error` keeps one unchecked handler's narrowing `never`. THE REVERT: drop
// `| Annotated<Args>` from both of `Rpc`'s failure unions in `rpc.ts` — the three reads fail
// typecheck, `.data` on `never`.
test("a handler the annotation checks carries the wire's ValidationError — 16.8, 19.9", () => {
    const double = rpc.POST(async ({ n }: { n: number }) => n * 2)
    const page = rpc(({ size = 10 }: { size?: number } = {}) => size)
    const keyed = rpc.POST(({ id }: { id: string }) => id)
    const refused: unknown = refuse.validation<{ n: number }>({
        n: ['must be number'],
    })
    const read: (string[] | undefined)[] = []
    if (double.isError(refused, 'ValidationError')) read.push(refused.data.n)
    if (page.isError(refused, 'ValidationError')) read.push(refused.data.size)
    if (keyed.isError(refused, 'ValidationError')) read.push(refused.data.id)
    expect(read).toEqual([['must be number'], undefined, undefined])

    const bare = rpc.POST(async () => 1)
    const scalar = rpc.POST(async (count: number) => count)
    const either = rpc.POST(async (_pick: { a: number } | { b: string }) => 1)
    const loose = rpc.POST(async (_anything: unknown) => 1)
    if (bare.isError(refused, 'ValidationError'))
        // @ts-expect-error no args, no schema derived, no refusal carried
        read.push(refused.data)
    if (scalar.isError(refused, 'ValidationError'))
        // @ts-expect-error a scalar's schema is no object's, and the wire holds nothing to it
        read.push(refused.data)
    if (either.isError(refused, 'ValidationError'))
        // @ts-expect-error a union of records derives `anyOf`, which the wire holds nothing to
        read.push(refused.data)
    if (loose.isError(refused, 'ValidationError'))
        // @ts-expect-error `unknown` derives no constraint
        read.push(refused.data)
})

// 9.6 THROUGH 16.6: a generator handler is a streaming `reactive`, so the value is every chunk.
test('a generator handler streams, and the value is its chunks', async () => {
    const salesByRegion = rpc(async function* ({ year }: { year: number }) {
        yield { region: 'north', year }
        yield { region: 'south', year }
    })
    expect(await reachOf(salesByRegion, { year: 2026 })).toEqual([
        { region: 'north', year: 2026 },
        { region: 'south', year: 2026 },
    ])
})

// 16.3 — A HANDLER THAT HANDS BACK A GENERATOR STREAMS AS ONE THAT IS ONE: called in process, a plain
// function returning an async generator — bare, or through `response.jsonl` — answers the stream of
// its chunks, as the wire and a browser's copy already did. The type half is the loop: `row.n` only
// compiles where the call is an async iterable of the chunk, which `response.jsonl` answering
// `Values<T>` made an array. THE REVERT: drop `|| isStreaming(entry)` from `answerOfCall` — both
// calls answer a promise, and `for await` throws that it is not async iterable; and give
// `response.jsonl` back `Values<T>` — `row.n` fails typecheck on `{ n: number }[]`.
test('a plain function returning a generator streams when called in process, bare or through response.jsonl — 16.3', async () => {
    async function* numbered(count: number): AsyncGenerator<{ n: number }> {
        for (let n = 0; n < count; n += 1) yield { n }
    }
    const bare = rpc(({ count }: { count: number }) => numbered(count))
    const framed = rpc(({ count }: { count: number }) =>
        response.jsonl(numbered(count)),
    )
    const seen: number[] = []
    for await (const row of bare({ count: 2 })) seen.push(row.n)
    await inScope(new Request('http://app/'), async () => {
        for await (const row of framed({ count: 3 })) seen.push(row.n)
    })
    expect(seen).toEqual([0, 1, 0, 1, 2])
})

// 2.6 AND 9.15 THROUGH A CALL — the loop an app writes over a streamed answer ends with it, and
// throws what cut it off. THE REVERT is the live cursor this replaced, which waited on the next run:
// the first loop never ends, and the test times out.
test('for await over a streamed call ends with the stream, and throws what failed it — 2.6, 9.15', async () => {
    const ask = rpc.POST(async function* ({ fail }: { fail: boolean }) {
        yield { type: 'text', text: 'a' }
        await Bun.sleep(1)
        if (fail) throw new Error('cut off')
        yield { type: 'done' }
    })
    const seen: string[] = []
    for await (const event of ask({ fail: false })) seen.push(event.type)
    expect(seen).toEqual(['text', 'done'])
    const before: string[] = []
    let caught = 'nothing'
    try {
        for await (const event of ask({ fail: true })) before.push(event.type)
    } catch (thrown) {
        caught = (thrown as Error).message
    }
    expect(`${before.join(',')} caught: ${caught}`).toBe('text caught: cut off')
})

// 16.8 — EVERY `Rpc` CARRIES THE TRANSPORT'S `HttpError`, declared or not: a stream handler that
// declares nothing still times out 504, and the wire rebuilds a 500 whose body was no `Failed` as one.
// The runtime half pins the shape the type names — name, status, data `undefined`. The type half is
// the reads: `events.error()?.message` and `error.data` only compile where the `Rpc`'s failures carry
// it, and the `@ts-expect-error` keeps a name no failure carries refusing. THE REVERT: drop
// `| Failed<'HttpError', undefined>` from the call's `CallAnswer` in `rpc.ts` — four reads fail
// typecheck, `.message`, `.status` and `.data` on `never`.
test('every rpc carries the transport refusal in its failures — 16.8', async () => {
    const ask = rpc.POST(
        async function* (_args: { question: string }) {
            await new Promise(() => {})
            yield { type: 'text', text: '' }
        },
        { timeout: 20 },
    )
    const events = reachOf(ask, { question: 'why' }) as Reactive<
        unknown,
        unknown,
        NonNullable<ReturnType<typeof ask>[typeof CALL_ENTRY]>['failures']
    >
    await events.catch(() => {})
    const message: string | undefined = events.error()?.message
    expect(message).toBe('Gateway Timeout')
    const error = events.error()
    expect(error).toMatchObject({ name: 'HttpError', status: 504 })
    if (ask.isError(error, 'HttpError')) {
        const status: number = error.status
        const data: undefined = error.data
        expect([status, data]).toEqual([504, undefined])
    }
    // No failure of this name is carried, declared or the transport's: the guard narrows to nothing.
    const notFound: never[] = ask.isError(error, 'NotFound') ? [error] : []
    expect(notFound).toEqual([])

    const rebuilt = answered(
        {
            status: 500,
            statusText: 'Internal Server Error',
            ok: false,
            framing: null,
            followable: false,
            version: undefined,
            log: undefined,
            life: undefined,
            kept: false,
            text: 'the handler threw',
            bytes: undefined,
            body: undefined,
            trace: undefined,
            retryAt: undefined,
        },
        { method: 'GET', url: '/ask' },
    )
    expect(rebuilt).toMatchObject({
        name: 'HttpError',
        status: 500,
        message: 'Internal Server Error',
    })
    expect((rebuilt as { data: unknown }).data).toBeUndefined()
})

// 11.60 — A VALUE ADOPTS A CALL CARRYING THE FAILURES IT CARRIES: a contact read through a `GET` and
// written through a `POST` both hold the transport's refusal. THE REVERT: type `set`'s `Reactive` arm
// back to `Reactive<Accepted>` in `Reactive.ts` — the `set` below fails typecheck, failures `never`.
test('a value adopts an rpc call whose failures it carries — 11.60, 16.8', async () => {
    const getContact = rpc(async (_args: { id: string }) => ({ phone: '1' }))
    const updatePhone = rpc.POST(async ({ phone }: { phone: string }) => ({
        phone,
    }))
    const contact = reactive(() => getContact({ id: '4021' }))
    await contact
    contact.set(updatePhone({ phone: '2' }))
    await contact
    expect(contact.get().phone).toBe('2')
})

test('an rpc carries its method and description', () => {
    const read = rpc(() => 1, { description: 'One.' })
    const write = rpc.POST(() => 1)
    expect(read.method).toBe('GET')
    expect(read.description).toBe('One.')
    expect(write.method).toBe('POST')
    expect(write.description).toBeUndefined()
})

// 13.4, 13.12 — AN `Rpc`'S TRIGGERS TAKE A PATTERN, which narrows them to the entries it matches. Each
// is asserted by which shelves RELOADED, because a refresh that reloaded every shelf still shows
// every shelf the right stock. THE REVERT: have the `Rpc`'s `refresh` call `face.refresh()` without
// the pattern; the first reloads `west` as well — `east,west` where `east` is due.
test('a pattern narrows an rpc to the entries it matches — 13.12', async () => {
    const loads: string[] = []
    const getStock = rpc(({ warehouse }: { warehouse: string }) => {
        loads.push(warehouse)
        return 3
    })
    // 13.7: a refresh reloads what something subscribes to, so both shelves are watched.
    for (const warehouse of ['east', 'west'])
        watch(() => {
            getStock({ warehouse })
        })
    loads.length = 0

    getStock.refresh({ warehouse: 'east' })
    flushSync()
    expect(loads.join()).toBe('east')

    loads.length = 0
    getStock.invalidate({ warehouse: 'west' })
    getStock.refresh({ warehouse: 'west' })
    flushSync()
    expect(loads.join()).toBe('west')

    // And unnarrowed, the whole handler.
    loads.length = 0
    getStock.refresh()
    flushSync()
    expect(loads.sort().join()).toBe('east,west')
})

// 13.12 — A PATTERN IS HELD, NOT COMPARED: an array in it names items the args' array holds, in any
// order beside others, and a nested object names some of its members. THE REVERT: compare each
// member with `!==` one level down; no two arrays are the same object, so nothing reloads — `` where
// `won-lost` is due.
test('a pattern matches args holding its arrays and nested members — 13.12', async () => {
    const loads: string[] = []
    const getDeals = rpc(
        ({
            stages,
        }: {
            stages: string[]
            owner: { team: string; region?: string }
        }) => {
            loads.push(stages.join('-'))
            return stages.length
        },
    )
    for (const stages of [['won', 'lost'], ['open']])
        watch(() => {
            getDeals({ stages, owner: { team: 'sales', region: 'emea' } })
        })
    loads.length = 0

    getDeals.refresh({ stages: ['lost'], owner: { team: 'sales' } })
    flushSync()
    expect(loads.join()).toBe('won-lost')
})

// 13.1, 13.12 — AN `Rpc` IS NO SELECTION: whether one is loading is asked of the derived `reactive` that reads
// it, and its triggers' pattern is checked against `Args`. The `@ts-expect-error` lines are the
// assertion: typecheck fails if a probe starts taking an `Rpc`, or a trigger a pattern outside
// `Args`. THE REVERT: put `busy` back on `Rpc`; the first directive is unused, a typecheck error.
test('a probe takes no rpc, and a trigger checks its pattern against Args — 13.1, 13.12', () => {
    const getStock = rpc(({ warehouse }: { warehouse: string }) => warehouse)
    // Typed, never run: a probe handed an `Rpc` has no member to ask.
    const typed = (): void => {
        getStock.refresh({ warehouse: 'east' })
        getStock.invalidate({ warehouse: 'east' })
        // @ts-expect-error a probe is asked of the computed reading the rpc
        busy(getStock)
        // @ts-expect-error
        ready(getStock)
        // @ts-expect-error a pattern outside Args
        getStock.refresh({ nope: 1 })
        // @ts-expect-error
        getStock.invalidate({ nope: 1 })
    }
    expect(`${typeof typed}, ${'busy' in getStock}`).toBe('function, false')
})

// 15.19 — A REFUSAL FOR NOW IS RUN AGAIN BY THE NEXT CALL, NOT BY THE CALL IT ANSWERS. An unkeyed
// handler's instance is built by the first read of the value a call reaches, and a body refusing
// synchronously has refused by then: asking that call whether its value failed transiently ran the
// body a second time before the call had been answered once — a rate limit hit twice per request.
// THE REVERT: test `failedTransiently` alone in `callLoad`, without `LEFT_AT`; `runs` reads 2 after
// the first call, where 1 is due.
test('a handler refusing for now runs once per call, and again on the next — 15.19', async () => {
    let runs = 0
    const limited = rpc(() => {
        runs += 1
        return refuse(429)
    })
    const call = (): Promise<unknown> =>
        Promise.resolve(limited()).catch(
            (failure: { status: number }) => failure.status,
        )
    await inScope(new Request('http://app/'), async () => {
        expect(await call()).toBe(429)
        expect(`runs: ${runs}`).toBe('runs: 1')
        expect(await call()).toBe(429)
        expect(`runs: ${runs}`).toBe('runs: 2')
    })
})
