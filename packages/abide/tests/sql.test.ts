// 47.26, 47.29-47.35 — SQL AS A TAG, A TABLE CALLED AND WRITTEN BY KEY: every interpolation a bound
// parameter, one statement per call site, a match as JSON — and a table's `rpc` refreshed by its
// changes, at once for a write through the table and on the watch's next look for any other, while
// what reads it through `sql` is refreshed by its own tags alone.

import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'

import { database, rpc, type Table, table } from '#server'
import { flushSync, memo, reactive, watch } from '#shared'

import { HANG_MILLISECONDS } from './HANG_MILLISECONDS.ts'

type Deal = { id: string; stage: string; amount: number }

let opened = 0

/** A fresh database file with deals and contacts. */
function crm() {
    opened += 1
    const db = database(`sql-${opened}`, {
        migrations: [
            'CREATE TABLE deals (id TEXT PRIMARY KEY, stage TEXT NOT NULL, amount INTEGER NOT NULL)',
            'CREATE TABLE contacts (id TEXT PRIMARY KEY, name TEXT NOT NULL)',
            "INSERT INTO deals VALUES ('d1', 'won', 100), ('d2', 'lead', 40)",
            "INSERT INTO contacts VALUES ('c1', 'Ada')",
        ],
    })
    return db
}

/** Waits for `done`, with a deadline, rather than sleeping a fixed time. */
async function until(done: () => boolean): Promise<void> {
    const deadline = Date.now() + HANG_MILLISECONDS
    while (!done() && Date.now() < deadline) await Bun.sleep(10)
}

/**
 * The won deals totalled, followed by a watch: read through the `GET` of an `rpc` over the table, or
 * by a global memo reading `sql` and tagged with the table's name. `runs` counts the values handed on.
 */
function wonTotal(db: ReturnType<typeof crm>, deals?: Table<Deal>) {
    let runs = 0
    const served = deals === undefined ? undefined : rpc(deals)
    const total = memo(
        () =>
            db.sql<{
                total: number
            }>`SELECT SUM(amount) AS total FROM deals WHERE stage = 'won'`[0]
                ?.total ?? 0,
        { global: true, tags: ['deals'] },
    )
    const read = reactive(() =>
        served === undefined ? total() : served({ stage: 'won' }),
    )
    let seen: unknown
    const stop = watch(() => {
        try {
            const value = read.get()
            runs += 1
            if (!Array.isArray(value)) seen = value
            else {
                let sum = 0
                for (const deal of value as Deal[]) sum += deal.amount
                seen = sum
            }
        } catch {}
    })
    flushSync()
    return { runs: () => runs, seen: () => seen, stop }
}

// 47.29 — A VALUE IS NEVER TEXT. THE REVERT: splice each value into the text in `sqlOver`; the quote
// ends the literal and the statement fails, `refused` where the value itself is due.
test('sql binds every interpolated value as a parameter — 47.29', () => {
    const db = crm()
    const sneaky = "x' OR '1'='1"
    let answered: string
    try {
        const rows = db.sql<{
            id: string
        }>`SELECT id FROM deals WHERE id = ${sneaky}`
        answered = `rows: ${rows.length}`
    } catch {
        answered = 'refused'
    }
    expect(answered).toBe('rows: 0')
    const echoed = db.sql<{ v: string }>`SELECT ${sneaky} AS v`
    expect(echoed[0]?.v).toBe(sneaky)
})

// 47.29 — ONE STATEMENT PER CALL SITE. THE REVERT: drop the `PREPARED` lookup in `sqlOver`; the loop
// prepares 3 where 1 is due.
test('sql prepares one statement per call site — 47.29', () => {
    const db = crm()
    const connection = db()
    const prepare = connection.prepare.bind(connection)
    let prepared = 0
    connection.prepare = ((text: string) => {
        prepared += 1
        return prepare(text)
    }) as typeof connection.prepare
    const amounts: number[] = []
    for (const id of ['d1', 'd2', 'd1'])
        amounts.push(
            db.sql<{
                amount: number
            }>`SELECT amount FROM deals WHERE id = ${id}`[0]?.amount as number,
        )
    expect(`${amounts.join()} prepared: ${prepared}`).toBe(
        '100,40,100 prepared: 1',
    )
})

// 47.26, 47.31 — A WRITE THROUGH THE TABLE REFRESHES ITS `rpc` AT ONCE, the watch's next look not
// hearing it again. THE REVERT: drop the `heard` call in the table's `wrote`; the total is still
// `100` on the turn after the write, where `105` is due, and reaches it only on the watch's next look.
test("a table's write refreshes its rpc at once — 47.26, 47.31", async () => {
    const db = crm()
    const deals = table<Deal>(db, 'deals')
    const won = wonTotal(db, deals)
    await until(() => won.seen() === 100)
    // Past the watch's first look, so the runs counted are the write's alone.
    await Bun.sleep(120)
    const before = won.runs()
    deals.upsert({ id: 'd3', stage: 'won', amount: 5 })
    await Bun.sleep(0)
    await Bun.sleep(0)
    const atOnce = won.seen()
    await Bun.sleep(150)
    won.stop()
    expect(`${atOnce} runs: ${won.runs() - before}`).toBe('105 runs: 1')
})

// 47.27, 47.30, 47.31 — A ROW WRITTEN TO THE WRITABLE IS THE TABLE'S `upsert`: refused with no key, and
// a commit refreshing the `rpc` at once. THE REVERT: commit through the raw row writes; the keyless row
// is inserted (`refused: false`) and the total is still `100` on the turn after the commit.
test("a table's writable is its upsert: a keyless row refused, a commit refreshing at once — 47.27, 47.30, 47.31", async () => {
    const db = crm()
    const deals = table<Deal>(db, 'deals')
    const won = wonTotal(db, deals)
    await until(() => won.seen() === 100)
    await Bun.sleep(120)
    const writer = deals.writable.getWriter()
    await writer.write({ id: 'd3', stage: 'won', amount: 5 })
    // The batch commits on a 0ms timer; well inside the watch's next look.
    await Bun.sleep(5)
    const atOnce = won.seen()
    void writer.write({ stage: 'won', amount: 7 } as Deal).catch(() => {})
    const refused = await writer.close().then(
        () => false,
        (thrown: Error) => thrown.message.includes('RULEBOOK 47.30'),
    )
    won.stop()
    expect(`${atOnce} refused: ${refused}`).toBe('105 refused: true')
})

// 47.26 — A COMMIT ANOTHER CONNECTION MAKES REFRESHES THE TABLE'S `rpc` on the watch's next look: the
// change log is written by the table's triggers, whoever wrote. THE REVERT: drop the followers' call
// from `changed`; the total stands at `100`.
test("a commit by another connection refreshes the table's rpc — 47.26", async () => {
    const db = crm()
    const won = wonTotal(db, table<Deal>(db, 'deals'))
    await until(() => won.seen() === 100)
    const other = new Database(db().filename)
    other.run("INSERT INTO deals VALUES ('d4', 'won', 40)")
    other.close()
    await until(() => won.seen() === 140)
    won.stop()
    expect(won.seen()).toBe(140)
})

// 47.26 — A TABLE'S NAME IS NO TAG: a value reading it through `sql` and tagged with its name is
// refreshed by neither a write through the table nor another connection's commit. THE REVERT: put
// `refresh({ tags: [watch.name] })` back in `changed`; the total moves to `145` in `2` runs.
test("a change to a table refreshes no value for carrying the table's name as a tag — 47.26", async () => {
    const db = crm()
    const deals = table<Deal>(db, 'deals')
    const won = wonTotal(db)
    await until(() => won.seen() === 100)
    await Bun.sleep(120)
    const before = won.runs()
    deals.upsert({ id: 'd3', stage: 'won', amount: 5 })
    const other = new Database(db().filename)
    other.run("INSERT INTO deals VALUES ('d4', 'won', 40)")
    other.close()
    // Past the watch's next look, which would hear the other connection's commit.
    await Bun.sleep(150)
    won.stop()
    expect(`${won.seen()} in ${won.runs() - before} runs`).toBe('100 in 0 runs')
})

// 47.30 — A TABLE IS WRITTEN BY KEY: `upsert` inserts or replaces, `update` writes only the columns a row names, and
// `delete` removes what a match names, answering how many. A row without its key, and a delete naming
// no column, are refused. THE REVERT: write `update` through the upsert statement; the updated row's `amount` is
// refused NOT NULL where `d2:won:40` is due.
test('a table is upserted, updated and deleted by key — 47.30', () => {
    const db = crm()
    const deals = table<Deal>(db, 'deals')
    deals.upsert([
        { id: 'd3', stage: 'lead', amount: 7 },
        { id: 'd1', stage: 'won', amount: 110 },
    ])
    deals.update({ id: 'd2', stage: 'won' })
    const removed = deals.delete({ id: ['d3'] })
    expect(
        db.sql<Deal>`SELECT * FROM deals ORDER BY id`
            .map((row) => `${row.id}:${row.stage}:${row.amount}`)
            .join(),
    ).toBe('d1:won:110,d2:won:40')
    expect(removed).toBe(1)
    const refusals: string[] = []
    for (const write of [
        () => deals.upsert({ stage: 'won', amount: 1 } as never),
        () => deals.update({ stage: 'won' } as never),
        () => deals.delete({}),
        // THE REVERT: refusing on the keys given alone, these three delete every row instead.
        () => deals.delete({ id: undefined } as never),
        () => deals.delete({ id: { lt: undefined } }),
        () => deals.delete({ id: {} } as never),
    ])
        try {
            write()
        } catch (thrown) {
            refusals.push(
                (thrown as Error).message.includes('RULEBOOK 47.30')
                    ? 'refused'
                    : String(thrown),
            )
        }
    expect(refusals).toEqual(Array(6).fill('refused'))
})

/** The ids `rows` holds, in id order. */
const idsOf = (rows: { id: string }[]): string =>
    rows
        .map((row) => row.id)
        .sort()
        .join()

/** A database whose deals cover a NULL stage, for the JSON match. */
function pipeline() {
    opened += 1
    return database(`sql-${opened}`, {
        migrations: [
            'CREATE TABLE deals (id TEXT PRIMARY KEY, stage TEXT, amount INTEGER NOT NULL)',
            "INSERT INTO deals VALUES ('d1', 'won', 100), ('d2', 'lead', 40), ('d3', NULL, 70), ('d4', 'lost', 10)",
        ],
    })
}

// 47.33 — A MATCH IS JSON: a list is one of its values, an object comparisons met together, and both
// as JSON reads them about `null` — a list holding it matches a NULL, and `ne` refuses no NULL it was
// not given. THE REVERT: have `conditionOf` treat every value as `= ?`; the first list throws
// `expected 1 values, received 2` where `d1,d2` is due.
test('a table called matches a list, comparisons and null as JSON reads them — 47.33', () => {
    const deals = table<{ id: string; stage: string | null; amount: number }>(
        pipeline(),
        'deals',
    )
    const answers = [
        idsOf(deals({ stage: ['won', 'lead'] })),
        idsOf(deals({ stage: ['won', null] })),
        idsOf(deals({ stage: [] })),
        idsOf(deals({ amount: { gte: 40, lt: 100 } })),
        idsOf(deals({ stage: { ne: 'won' } })),
        idsOf(deals({ stage: { ne: null } })),
        idsOf(deals({ amount: {} })),
        idsOf(deals({ stage: { like: 'w%' } })),
    ]
    expect(answers).toEqual([
        'd1,d2',
        'd1,d3',
        '',
        'd2,d3',
        'd2,d3,d4',
        'd1,d2,d4',
        'd1,d2,d3,d4',
        'd1',
    ])
    const refusals: string[] = []
    for (const match of [
        { amount: { between: 4 } },
        { amount: { gt: null } },
        { amount: [[40]] },
        // THE REVERT: `COMPARISONS` a plain object; both read `other`, SQLite's own syntax error.
        { amount: { constructor: 4 } },
        { amount: JSON.parse('{"__proto__":4}') },
    ])
        try {
            deals(match as never)
        } catch (thrown) {
            refusals.push(
                (thrown as Error).message.includes('RULEBOOK 47.33')
                    ? 'refused'
                    : 'other',
            )
        }
    expect(refusals).toEqual(Array(5).fill('refused'))
})

// 47.34 — A LIST INTERPOLATED IS A LIST BOUND: two lists of two share a statement, and a list of three
// rounds to another. An empty list is no row, so `IN` matches nothing and `NOT IN` everything. THE
// REVERT: drop the slots from the cache key in `sqlOver`; the list of three meets the two-slot
// statement and throws `expected 2 values, received 4` where `d1,d2,d3` is due.
test('sql binds a list interpolated as one, a statement per shape — 47.34', () => {
    const db = pipeline()
    const connection = db()
    const prepare = connection.prepare.bind(connection)
    let prepared = 0
    connection.prepare = ((text: string) => {
        prepared += 1
        return prepare(text)
    }) as typeof connection.prepare
    const among = (ids: string[]) =>
        db.sql<{ id: string }>`SELECT id FROM deals WHERE id IN ${ids}`
    const outside = (ids: string[]) =>
        db.sql<{ id: string }>`SELECT id FROM deals WHERE id NOT IN ${ids}`
    const answers = [
        idsOf(among(['d1', 'd2'])),
        idsOf(among(['d3', 'd4'])),
        idsOf(among(['d1', 'd2', 'd3'])),
        idsOf(among([])),
        idsOf(outside([])),
    ]
    expect(`${answers.join(' | ')} prepared: ${prepared}`).toBe(
        'd1,d2 | d3,d4 | d1,d2,d3 |  | d1,d2,d3,d4 prepared: 4',
    )
})

// 47.35 — A DATABASE THAT REFUSES THE CHANGE LOG IS STILL READ: opened read-only, a table called and
// a statement through `sql` both answer, and its stopped watch is said once for the database rather
// than once per table. THE REVERT: read a called table on the connection that makes the change log
// (`selects<Row>(connection, name)`); the call throws `attempt to write a readonly database`. AND
// drop `WARNED`; the two tables say it `said: 2`.
test('a read-only database is read, its stopped watch said once — 47.35', async () => {
    opened += 1
    const name = `sql-${opened}`
    const migrations = [
        'CREATE TABLE deals (id TEXT PRIMARY KEY, stage TEXT)',
        'CREATE TABLE contacts (id TEXT PRIMARY KEY)',
        "INSERT INTO deals VALUES ('d1', 'won')",
    ]
    database(name, { migrations })()
    const readOnly = database(name, { readonly: true, migrations })
    const warn = console.warn
    let said = 0
    console.warn = (...args: unknown[]) => {
        if (String(args[0]).includes('RULEBOOK 47.35')) said += 1
    }
    try {
        const deals = table<{ id: string; stage: string }>(readOnly, 'deals')
        table<{ id: string }>(readOnly, 'contacts')
        const answered = idsOf(deals({ stage: 'won' }))
        const n = readOnly.sql<{
            n: number
        }>`SELECT (SELECT COUNT(*) FROM deals) + (SELECT COUNT(*) FROM contacts) AS n`[0]
            ?.n
        await until(() => said > 0)
        await Bun.sleep(120)
        expect(`${answered} n: ${n} said: ${said}`).toBe('d1 n: 1 said: 1')
    } finally {
        console.warn = warn
    }
})
