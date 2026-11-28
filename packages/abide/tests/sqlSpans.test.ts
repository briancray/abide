// 47.54-47.57 — A STATEMENT ON `abide:sql`: a span per `sql` call and per `table` read, delete or
// write batch, carrying the statement's text and its row count and never a value bound — and nothing
// at all while the namespace is closed.

import { afterEach, expect, test } from 'bun:test'

import { database, log, rpc, table, trace } from '#server'
import type { LogRecord } from '#shared/log.ts'

import { inMemoryApp } from './inMemoryApp.ts'

const saved = process.env.DEBUG

afterEach(() => {
    if (saved === undefined) delete process.env.DEBUG
    else process.env.DEBUG = saved
})

let opened = 0

function deals() {
    opened += 1
    return database(`sql-spans-${opened}`, {
        migrations: [
            'CREATE TABLE deals (id TEXT PRIMARY KEY, stage TEXT NOT NULL, amount INTEGER NOT NULL)',
            "INSERT INTO deals VALUES ('d1', 'won', 100), ('d2', 'lead', 40)",
        ],
    })
}

/** The `abide:sql` lines written since `from` lines were kept. */
function sqlSpansSince(from: number): LogRecord[] {
    const lines: LogRecord[] = []
    for (const record of log.records.get().slice(from))
        if (record.namespace === 'abide:sql') lines.push(record)
    return lines
}

// THE REVERT: `ranAsSpan` writing whatever `DEBUG` says — the closed namespace writes 2 lines here.
test('a closed abide:sql writes nothing — 28.7, 47.54', () => {
    delete process.env.DEBUG
    const db = deals()
    const from = log.records.get().length
    db.sql`SELECT * FROM deals`
    table(db, 'deals')()
    expect(sqlSpansSince(from)).toEqual([])
    db.close({ remove: true })
})

test('a sql call is a span carrying its text and rows, never a value bound — 47.54, 47.56', () => {
    process.env.DEBUG = 'abide:sql'
    const db = deals()
    const from = log.records.get().length
    const secret = 'won-secret-stage'
    db.sql`SELECT * FROM deals WHERE stage = ${secret} OR amount > ${10}`
    const [line] = sqlSpansSince(from)
    expect(line?.level).toBe('debug')
    expect(line?.span).toMatchObject({
        name: 'SELECT',
        kind: 'internal',
        status: 'ok',
        attributes: {
            'db.system.name': 'sqlite',
            'db.query.text':
                'SELECT * FROM deals WHERE stage = ? OR amount > ?',
            'db.response.returned_rows': 2,
        },
    })
    expect(JSON.stringify(line)).not.toContain(secret)
    db.close({ remove: true })
})

test('a statement that throws closes its span as an error — 47.54', () => {
    process.env.DEBUG = 'abide:sql'
    const db = deals()
    const from = log.records.get().length
    expect(
        () => db.sql`INSERT INTO deals VALUES (${'d1'}, ${'won'}, ${1})`,
    ).toThrow()
    expect(sqlSpansSince(from).map((line) => line.span?.status)).toEqual([
        'error',
    ])
    db.close({ remove: true })
})

// THE REVERT: a span per row in `rowWrites`' loop — the three-row `upsert` writes 3 lines, not 1.
test("a table's read, delete and write batch are one span each, and its change log none — 47.55, 47.57", () => {
    process.env.DEBUG = 'abide:sql'
    const db = deals()
    const deal = table<{ id: string; stage: string; amount: number }>(
        db,
        'deals',
    )
    deal()
    const from = log.records.get().length
    deal.upsert([
        { id: 'd3', stage: 'lead', amount: 1 },
        { id: 'd4', stage: 'lead', amount: 2 },
        { id: 'd5', stage: 'won', amount: 3 },
    ])
    deal({ stage: 'lead' })
    deal.delete({ id: 'd5' })
    const spans = sqlSpansSince(from).map((line) => line.span)
    expect(
        spans.map((span) => [
            span?.name,
            span?.attributes['db.response.returned_rows'],
        ]),
    ).toEqual([
        ['INSERT', 3],
        ['SELECT', 3],
        ['DELETE', 1],
    ])
    for (const span of spans)
        expect(String(span?.attributes['db.query.text'])).not.toContain(
            'abide_changes',
        )
    db.close({ remove: true })
})

test('a statement inside a request is a span under the span it ran in — 47.54', async () => {
    process.env.DEBUG = 'abide:sql'
    const db = deals()
    await using app = await inMemoryApp({
        'probe/count.server.ts': {
            default: rpc(() =>
                trace.span('counting', () => {
                    db.sql`SELECT COUNT(*) AS n FROM deals`
                    return trace()
                }),
            ),
        },
    })
    const answer = await app.fetch(new Request('http://app.test/probe/count'))
    const traceId = (await answer.json()) as string
    const inTrace = log.records
        .get()
        .filter(
            (record) => record.trace === traceId && record.span !== undefined,
        )
    const counting = inTrace.find((record) => record.span?.name === 'counting')
    const statement = inTrace.find((record) => record.namespace === 'abide:sql')
    expect(statement?.span?.parent).toBe(counting?.span?.id as string)
    db.close({ remove: true })
})
