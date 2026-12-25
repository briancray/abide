// 24.9, 24.10 — A SPAN CARRIES ITS PLACE IN THE TRACE: its own id, the span it ran under, and how it
// went, so the lines of one trace are a tree rather than a list of names and durations.

import { afterEach, expect, test } from 'bun:test'

import { fetchAndHandle, job, log, pipe, refuse, rpc, trace } from '#server'
import type { LogRecord } from '#shared/log.ts'

import { inMemoryApp } from './inMemoryApp.ts'

const CALLER_TRACE = '4bf92f3577b34da6a3ce929d0e0e4736'
const CALLER_SPAN = '00f067aa0ba902b7'
const SERVED_TRACE = '0af7651916cd43dd8448eb211c80319c'
const saved = process.env.DEBUG

afterEach(() => {
    if (saved === undefined) delete process.env.DEBUG
    else process.env.DEBUG = saved
})

const spansOf = (traceId: string): LogRecord[] =>
    log.records
        .get()
        .filter(
            (record) => record.trace === traceId && record.span !== undefined,
        )

const respondedSpan = (answer: Response): string =>
    (answer.headers.get('traceresponse') as string).split('-')[2] as string

// THE REVERT: `trace.span` writing `parent: ''` — the inner span names no parent, and the outer
// names none either, so the request's span heads nothing.
test('a span names its own id and the span it opened under, and a throw closes it as an error — 24.9', async () => {
    await using app = await inMemoryApp({
        'probe/nested.rpc.ts': {
            default: rpc(() =>
                trace.span('outer', () =>
                    trace.span('inner', () => {
                        try {
                            trace.span('broken', () => {
                                throw new Error('broke')
                            })
                        } catch {}
                        return trace()
                    }),
                ),
            ),
        },
    })
    const answer = await app.fetch(
        new Request('http://app.test/probe/nested', {
            headers: { traceparent: `00-${CALLER_TRACE}-${CALLER_SPAN}-01` },
        }),
    )
    expect(await answer.json()).toBe(CALLER_TRACE)
    const byName = new Map(
        spansOf(CALLER_TRACE).map((record) => [record.span?.name, record.span]),
    )
    const outer = byName.get('outer')
    const inner = byName.get('inner')
    const broken = byName.get('broken')
    expect(outer?.parent).toBe(respondedSpan(answer))
    expect(inner?.parent).toBe(outer?.id)
    expect(broken?.parent).toBe(inner?.id)
    expect(new Set([outer?.id, inner?.id, broken?.id]).size).toBe(3)
    expect([outer?.status, inner?.status, broken?.status]).toEqual([
        'ok',
        'ok',
        'error',
    ])
    expect(outer?.kind).toBe('internal')
    expect(outer?.duration).toBeGreaterThanOrEqual(inner?.duration as number)
})

test('a span whose promise rejects closes as an error, and the rejection reaches the caller — 24.9', async () => {
    await using app = await inMemoryApp({
        'probe/rejected.rpc.ts': {
            default: rpc(async () => {
                await trace
                    .span('rejecting', () => Promise.reject(new Error('no')))
                    .catch(() => {})
                return trace()
            }),
        },
    })
    const answer = await app.fetch(
        new Request('http://app.test/probe/rejected'),
    )
    const id = (await answer.json()) as string
    expect(
        spansOf(id).map((record) => [record.span?.name, record.span?.status]),
    ).toContainEqual(['rejecting', 'error'])
})

// THE REVERT: `writeRequestSpan` naming a fresh id rather than `current.span` — the request's span
// is not the one `traceresponse` names, and the caller cannot find it.
test('a request is a server span under the caller’s, named by its method and route — 24.10', async () => {
    process.env.DEBUG = 'abide:request'
    await using app = await inMemoryApp({
        'probe/fine.rpc.ts': { default: rpc(() => 'fine') },
        'probe/failing.rpc.ts': {
            default: rpc(() => {
                throw refuse(503, 'down')
            }),
        },
    })
    const fine = await app.fetch(
        new Request('http://app.test/probe/fine', {
            headers: { traceparent: `00-${SERVED_TRACE}-${CALLER_SPAN}-01` },
        }),
    )
    const failing = await app.fetch(
        new Request('http://app.test/probe/failing'),
    )
    const traceOf = (answer: Response): string =>
        (answer.headers.get('traceresponse') as string).split('-')[1] as string
    const [served] = spansOf(SERVED_TRACE)
    expect(served?.span?.name).toBe('GET /probe/fine')
    expect(served?.namespace).toBe('abide:request')
    expect(served?.level).toBe('debug')
    expect(served?.span).toMatchObject({
        id: respondedSpan(fine),
        parent: CALLER_SPAN,
        kind: 'server',
        status: 'ok',
        attributes: {
            'http.request.method': 'GET',
            'url.path': '/probe/fine',
            'http.response.status_code': 200,
        },
    })
    const [refused] = spansOf(traceOf(failing))
    expect(refused?.span?.parent).toBe('')
    expect(refused?.span?.status).toBe('error')
    expect(refused?.span?.attributes['http.response.status_code']).toBe(503)
})

test('a request writes no span where abide:request is closed — 24.10, 28.7', async () => {
    delete process.env.DEBUG
    await using app = await inMemoryApp({
        'probe/quiet.rpc.ts': { default: rpc(() => 'q') },
    })
    const answer = await app.fetch(new Request('http://app.test/probe/quiet'))
    expect(
        spansOf(
            (answer.headers.get('traceresponse') as string).split(
                '-',
            )[1] as string,
        ),
    ).toEqual([])
})

/** The spans written since `from` lines were kept, with the trace each is in. */
const spansSince = (
    from: number,
): (LogRecord['span'] & { trace: string })[] => {
    const spans: (LogRecord['span'] & { trace: string })[] = []
    for (const record of log.records.get().slice(from))
        if (record.span !== undefined)
            spans.push({ ...record.span, trace: record.trace })
    return spans as (LogRecord['span'] & { trace: string })[]
}

// 24.11 — A RUN IS NO REQUEST'S, whichever asked for it: a trace of its own over all it logs and
// opens. THE REVERT: run the work without `rooted`, and `trace()` answers '' and no span is written.
test('a job’s run is a trace of its own, headed by its span — 24.11, 24.9', async () => {
    process.env.DEBUG = 'abide:job'
    let ran = ''
    let carried: Record<string, string> = {}
    const nightly = job(
        () =>
            trace.span('step', () => {
                ran = trace()
                carried = trace.headers()
            }),
        { every: 60_000, name: 'nightly' },
    )
    const failing = job(() => refuse(503, 'down'), { every: 60_000 })
    await using app = await inMemoryApp({
        'probe/run.rpc.ts': {
            default: rpc(() =>
                trace.span('asking', async () => {
                    await nightly.run()
                    return trace()
                }),
            ),
        },
    })
    const from = log.records.get().length
    const answer = await app.fetch(new Request('http://app.test/probe/run'))
    const asked = await answer.json()
    await failing.run().catch(() => undefined)
    const spans = spansSince(from)
    const heading = spans.find((span) => span.name === 'job nightly')
    const step = spans.find((span) => span.name === 'step')
    expect(ran).toMatch(/^[0-9a-f]{32}$/)
    expect(ran).not.toBe(asked)
    expect(heading).toMatchObject({ trace: ran, parent: '', status: 'ok' })
    expect(step).toMatchObject({ trace: ran, parent: heading?.id })
    expect(carried.traceparent).toBe(`00-${ran}-${step?.id}-00`)
    const failed = spans.find((span) => span.name === 'job')
    expect(failed?.status).toBe('error')
    // Its failure is logged in its own trace.
    const logged = log.records
        .get()
        .find(
            (record) =>
                record.trace === failed?.trace && record.level === 'error',
        )
    expect(logged?.message).toContain('run failed')
    await nightly.stop()
    await failing.stop()
})

// 24.12, 24.13 — THE FETCH UNDER THE ITEM UNDER THE REQUEST'S SPAN, and none of it while the namespaces
// are closed. THE REVERT: hand `run` the walk itself; the fetch is under `asking` and no `pipe` is written.
test('a pipe’s item and its fetch are spans where they are enabled — 24.12, 24.13, 28.7', async () => {
    using service = Bun.serve({
        port: 0,
        hostname: '127.0.0.1',
        fetch: () => new Response('no', { status: 404 }),
    })
    const url = `${service.url.origin}/item`
    const asking = pipe([(id: number) => fetchAndHandle(`${url}?key=${id}`)])
    await using app = await inMemoryApp({
        'probe/pipe.rpc.ts': {
            default: rpc(() =>
                trace.span('asking', async () => {
                    await asking(7).catch(() => undefined)
                    return 'done'
                }),
            ),
        },
    })
    const ask = async () => {
        const from = log.records.get().length
        await app.fetch(new Request('http://app.test/probe/pipe'))
        return spansSince(from)
    }
    delete process.env.DEBUG
    expect((await ask()).map((span) => span.name)).toEqual(['asking'])
    process.env.DEBUG = 'abide:pipe,abide:fetch'
    const [fetched, item, asked] = await ask()
    expect(item).toMatchObject({
        name: 'pipe',
        parent: asked?.id,
        status: 'error',
    })
    expect(fetched).toMatchObject({
        name: `GET ${url}`,
        parent: item?.id,
        kind: 'client',
        status: 'error',
        attributes: {
            'http.request.method': 'GET',
            'url.full': url,
            'http.response.status_code': 404,
        },
    })
    // Outside every request an item heads a trace, and its fetch is in it.
    const from = log.records.get().length
    await asking(8).catch(() => undefined)
    const [alone, heading] = spansSince(from)
    expect(heading).toMatchObject({ name: 'pipe', parent: '' })
    expect(alone).toMatchObject({ parent: heading?.id, trace: heading?.trace })
})
