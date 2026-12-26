// 47.22-47.28 — A TABLE AS A STREAM PAIR: every committed change read out in order, whoever wrote it,
// none for a write rolled back; rows written in upserted a turn at a time; and a change refreshing
// the table's `rpc` alone.

import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'

import { type Change, rpc, table } from '#server'
import { inScope } from '#server/requestScope.ts'
import { flushSync, reactive, watch } from '#shared'
import {
    abortStopSignal,
    renewStopSignal,
} from '#shared/reactive/abortSignal.ts'
import { keyedValue } from '#shared/reactive/index.ts'

import { until } from './until.ts'

type Deal = { id: string; name: string; amount: number }

function deals(): Database {
    const db = new Database(':memory:')
    db.run(
        'CREATE TABLE deals (id TEXT PRIMARY KEY, name TEXT NOT NULL, amount INTEGER NOT NULL)',
    )
    return db
}

/** The first `count` changes `stream` hands on, then the stream let go. */
async function taken<Row>(
    stream: ReadableStream<Change<Row>>,
    count: number,
): Promise<Change<Row>[]> {
    const reader = stream.getReader()
    const out: Change<Row>[] = []
    while (out.length < count) {
        const { value, done } = await reader.read()
        if (done) break
        out.push(value)
    }
    await reader.cancel()
    return out
}

// 47.22 — A TABLE THE DATABASE DOES NOT HOLD IS REFUSED where it is first reached. THE REVERT: drop the
// column check in `prepare`, and the triggers are made over nothing.
test('table refuses a table the database does not hold — 47.22', () => {
    let said = 'built'
    try {
        void table(new Database(':memory:'), 'missing').writable
    } catch (thrown) {
        said = (thrown as Error).message.includes('47.22') ? 'refused' : 'other'
    }
    expect(said).toBe('refused')
})

// 47.36 — A TABLE DECLARED OPENS NOTHING, so a module declaring one at import time opens its database
// only once the app's config names where. THE REVERT: stand the table's watch up in `table` itself
// rather than at its first call or write; the opener is called at the declaration, 1 open where 0
// are due.
test('a table declared does not open its database until it is called — 47.36', () => {
    const db = deals()
    let opens = 0
    const opener = () => {
        opens += 1
        return db
    }
    const pair = table<Deal>(opener, 'deals')
    expect(`opens: ${opens}`).toBe('opens: 0')
    expect(pair()).toEqual([])
    expect(opens).toBeGreaterThan(0)
})

// 47.23, 47.24, 47.25 — EVERY COMMITTED WRITE, BY ANY STATEMENT, IS ONE CHANGE, IN ORDER; ONE ROLLED
// BACK IS NONE. The writes here are raw SQL, not the pair's: the triggers are what capture them.
// THE REVERT: capture in the pair's writable alone, and nothing raw SQL wrote is read.
test('a table reads every committed change in order, and none rolled back — 47.23, 47.24, 47.25', async () => {
    const db = deals()
    const pair = table<Deal>(db, 'deals')
    const reading = taken(pair.readable, 3)
    db.run("INSERT INTO deals VALUES ('d1', 'Acme', 100)")
    try {
        db.transaction(() => {
            db.run("INSERT INTO deals VALUES ('d2', 'Globex', 200)")
            throw new Error('rolled back')
        })()
    } catch {}
    db.run("UPDATE deals SET amount = 150 WHERE id = 'd1'")
    db.run("DELETE FROM deals WHERE id = 'd1'")
    const changes = await reading
    expect(
        changes.map(
            (change) =>
                `${change.op} ${change.row?.amount ?? '-'} was ${change.previous?.amount ?? '-'}`,
        ),
    ).toEqual(['insert 100 was -', 'update 150 was 100', 'delete - was 150'])
})

// 47.27 — ROWS WRITTEN ARE UPSERTED BY KEY, A TURN'S WRITES ONE TRANSACTION. Counted as the
// transactions the database begins. THE REVERT: commit each write as it comes, and `commits: 3`.
test('rows written are upserted by key, a turn of writes in one transaction — 47.27', async () => {
    const db = deals()
    const writable = table<Deal>(db, 'deals').writable
    let commits = 0
    const begin = db.transaction.bind(db)
    db.transaction = ((run: (...given: never[]) => unknown) => {
        const wrapped = begin(run)
        return ((...given: never[]) => {
            commits += 1
            return wrapped(...given)
        }) as never
    }) as typeof db.transaction
    const writer = writable.getWriter()
    void writer.write({ id: 'd1', name: 'Acme', amount: 100 })
    void writer.write({ id: 'd2', name: 'Globex', amount: 200 })
    void writer.write({ id: 'd1', name: 'Acme', amount: 120 })
    await writer.close()
    const rows = db.query('SELECT id, amount FROM deals ORDER BY id').all()
    expect(rows).toEqual([
        { id: 'd1', amount: 120 },
        { id: 'd2', amount: 200 },
    ])
    expect(`commits: ${commits}`).toBe('commits: 1')
})

// 47.27 — A COLUMN IS AN SQL IDENTIFIER, a row's own shape checked even after another row prepared a
// statement its columns join to the same text as. THE REVERT: drop the count check from
// `statementFor`; `{ id, "name,amount" }` hits the statement `{ id, name, amount }` prepared and
// writes NULLs rather than being refused.
test('a column that is no SQL identifier is refused, whatever shape came before it — 47.27', async () => {
    const db = deals()
    const writer = table<Record<string, unknown>>(
        db,
        'deals',
    ).writable.getWriter()
    await writer.write({ id: 'd1', name: 'Acme', amount: 100 })
    await Bun.sleep(5)
    await writer.write({ id: 'd2', 'name,amount': 1 })
    await Bun.sleep(5)
    expect(
        await writer.close().then(
            () => 'closed',
            (thrown: Error) => thrown.message,
        ),
    ).toContain('is not an SQL identifier')
})

// 47.26 — A CHANGE REFRESHES THE TABLE'S `rpc`: a reader of its `GET` is handed the rows a statement
// the table never saw wrote. THE REVERT: drop the `follow` call from `following` in `Keyed.ts`;
// `total: 100` stands.
test('a change refreshes the GET of an rpc over the table — 47.26', async () => {
    const db = deals()
    db.run("INSERT INTO deals VALUES ('d1', 'Acme', 100)")
    const served = rpc(table<Deal>(db, 'deals'))
    const read = reactive(() => served())
    let total = 0
    const stop = watch(() => {
        total = 0
        for (const deal of read.get() ?? []) total += deal.amount
    })
    flushSync()
    await until(() => total === 100)
    db.run("INSERT INTO deals VALUES ('d2', 'Globex', 50)")
    await until(() => total === 150)
    stop()
    expect(`total: ${total}`).toBe('total: 150')
})

// 47.59 — A CALL HEARS EVERY COMMIT MADE BEFORE IT, without waiting on the watch's poll (58.18): a
// statement on the app's own connection, then another connection's commit, as a worker thread's is.
// THE REVERT: make the table adapter's `look` do nothing; the second and third calls answer the rows
// the first did, `1 -> 1 -> 1` where `1 -> 2 -> 3` is due.
test("a call of a table's rpc answers the commits made before it — 47.59", async () => {
    const file = `${(Bun.env.TMPDIR ?? '/tmp').replace(/\/$/, '')}/abide-table-look-${process.pid}.sqlite`
    const db = new Database(file)
    db.run(
        'CREATE TABLE IF NOT EXISTS deals (id TEXT PRIMARY KEY, name TEXT NOT NULL, amount INTEGER NOT NULL)',
    )
    db.run("INSERT INTO deals VALUES ('d1', 'Acme', 100)")
    const served = rpc(table<Deal>(db, 'deals'))
    const counts = [((await served()) as Deal[]).length]
    db.run("INSERT INTO deals VALUES ('d2', 'Globex', 50)")
    counts.push(((await served()) as Deal[]).length)
    const other = new Database(file)
    other.run("INSERT INTO deals VALUES ('d3', 'Initech', 30)")
    other.close()
    counts.push(((await served()) as Deal[]).length)
    db.close()
    for (const suffix of ['', '-wal', '-shm'])
        await Bun.file(file + suffix)
            .delete()
            .catch(() => {})
    expect(counts.join(' -> ')).toBe('1 -> 2 -> 3')
})

// 47.59 — BEHIND A RUNG TOO: the memo holding the answer per request looks as the one behind it does,
// so a second call in one request hears a statement made after the first. THE REVERT: drop the
// `[RPC_SOURCE]` handed the rungs' memo in `declare`; `1 -> 1` where `1 -> 2` is due.
test("a call of a table's rpc behind a rung answers the commits made before it — 47.59", async () => {
    const db = deals()
    db.run("INSERT INTO deals VALUES ('d1', 'Acme', 100)")
    const served = rpc(table<Deal>(db, 'deals'), {
        middleware: [async (next) => next()],
    })
    const counts = await inScope(new Request('http://app/'), async () => {
        const first = ((await served()) as Deal[]).length
        db.run("INSERT INTO deals VALUES ('d2', 'Globex', 50)")
        return [first, ((await served()) as Deal[]).length]
    })
    expect(counts.join(' -> ')).toBe('1 -> 2')
})

// 47.59, 58.18 — A CALL BEGINS AGAIN THE POLL THE APP'S STOP ENDED: after a stop long enough for the
// poll to end, a call answered from what the `GET` held, and then a statement the table never saw,
// reaches the reader of the `GET` with no call after it. THE REVERT: drop `standing.log.resume()` from
// the table adapter's `look`; the poll stays ended and `total: 100` stands.
test("a call of a table's rpc begins again the watch the app's stop ended — 47.59, 58.18", async () => {
    const db = deals()
    db.run("INSERT INTO deals VALUES ('d1', 'Acme', 100)")
    const served = rpc(table<Deal>(db, 'deals'))
    const read = reactive(() => served())
    let total = 0
    const stop = watch(() => {
        total = 0
        for (const deal of read.get() ?? []) total += deal.amount
    })
    flushSync()
    await until(() => total === 100)
    abortStopSignal()
    await Bun.sleep(120)
    renewStopSignal()
    await served()
    db.run("INSERT INTO deals VALUES ('d2', 'Globex', 50)")
    await until(() => total === 150)
    stop()
    expect(`total: ${total}`).toBe('total: 150')
})

// 47.48 — A TABLE CALLED FOLLOWS NOTHING: a value that called it runs once, whatever the table does
// after. THE REVERT: have the table's call make the run it is made in follow the table; `runs: 2`
// where 1 is due.
test('a value that called the table is not refreshed by its changes — 47.48', async () => {
    const db = deals()
    const dealRows = table<Deal>(db, 'deals')
    dealRows.upsert({ id: 'd1', name: 'Acme', amount: 10 })
    let runs = 0
    const count = keyedValue(() => {
        runs += 1
        return dealRows().length
    })()
    expect(count.get()).toBe(1)
    dealRows.upsert({ id: 'd2', name: 'Globex', amount: 20 })
    db.run("INSERT INTO deals VALUES ('d3', 'Initech', 30)")
    await Bun.sleep(150)
    expect(`count: ${count.get()}, runs: ${runs}`).toBe('count: 1, runs: 1')
})

/** A `memo` of the deals over `amount`, tagged, and how often it ran. */
function bigDeals(rows: () => Deal[], tags: string[]) {
    const counted = { runs: 0 }
    const names = keyedValue(
        () => {
            counted.runs += 1
            const names: string[] = []
            for (const deal of rows()) names.push(deal.name)
            return names.join(',')
        },
        { global: true, tags },
    )()
    return { names, counted }
}

// 47.60 — WHAT A TABLE'S CHANGE REFRESHES, named from the change: a write here at once, another
// connection's commit on the look, and a batch once. THE REVERT: drop `refreshFor` from `changed`, and
// `names` stays '' throughout.
test('a change refreshes what the table’s refreshes names for it — 47.60', async () => {
    const file = `${Bun.env.TMPDIR ?? '/tmp'}/abide-table-refreshes-${crypto.randomUUID()}.sqlite`
    const db = new Database(file)
    const other = new Database(file)
    try {
        db.run(
            'CREATE TABLE deals (id TEXT PRIMARY KEY, name TEXT NOT NULL, amount INTEGER NOT NULL)',
        )
        const asked: string[] = []
        const rows = table<Deal>(db, 'deals', {
            refreshes: (change) => {
                const id = (change.row ?? change.previous)?.id
                asked.push(`${change.op} ${id}`)
                return ['deals', `deal:${id}`]
            },
        })
        const all = bigDeals(() => rows(), ['deals'])
        const first = bigDeals(() => rows({ id: 'd1' }), ['deal:d1'])
        watch(all.names, () => {})
        watch(first.names, () => {})
        expect([all.names.get(), first.names.get()]).toEqual(['', ''])
        rows.upsert([
            { id: 'd1', name: 'Acme', amount: 10 },
            { id: 'd2', name: 'Globex', amount: 20 },
        ])
        flushSync()
        expect([all.names.get(), first.names.get()]).toEqual([
            'Acme,Globex',
            'Acme',
        ])
        // One batch of two changes is one refresh of the tag both name.
        expect(`runs: ${all.counted.runs}, ${first.counted.runs}`).toBe(
            'runs: 2, 2',
        )
        other.run("INSERT INTO deals VALUES ('d3', 'Initech', 30)")
        await until(() => all.names.get() === 'Acme,Globex,Initech')
        expect(all.names.get()).toBe('Acme,Globex,Initech')
        // `d3` is not what the first reads, so it did not run.
        expect(`runs: ${first.counted.runs}`).toBe('runs: 2')
        rows.delete({ id: 'd1' })
        flushSync()
        expect(first.names.get()).toBe('')
        expect(asked).toEqual([
            'insert d1',
            'insert d2',
            'insert d3',
            'delete d1',
        ])
    } finally {
        db.close()
        other.close()
        await Bun.file(file).delete()
    }
})

// 47.60, 47.62 — AN ASYNC `refreshes` IS ONE REFRESH TOO, for the rows whose answers settle together, and
// one that never settles holds none of them. THE REVERT: `refreshEach` each promise as it settles; a
// thousand rows are `runs: 1001`.
test('a batch whose refreshes answer promises refreshes a tag once — 47.60, 47.62', async () => {
    const db = deals()
    const rows = table<Deal>(db, 'deals', {
        refreshes: async (change) => {
            if (change.row?.id === 'd0') await new Promise<never>(() => {})
            return ['late-deals']
        },
    })
    const all = bigDeals(() => rows(), ['late-deals'])
    watch(all.names, () => {})
    all.names.get()
    const batch: Deal[] = []
    for (let at = 0; at <= 1_000; at += 1)
        batch.push({ id: `d${at}`, name: `n${at}`, amount: at })
    rows.upsert(batch)
    await until(() => all.names.get() !== '')
    await Bun.sleep(0)
    flushSync()
    all.names.get()
    expect(`runs: ${all.counted.runs}`).toBe('runs: 2')
})

// 47.60, 47.41 — A LIST REFRESHES WHATEVER CHANGED, and nothing where the write rolled back. THE REVERT:
// have `wrote` tell the change inside the transaction, and `runs: 2` before the commit.
test('a refreshes list is refreshed once the write commits, and not where it rolls back — 47.60, 47.41', async () => {
    const db = deals()
    const rows = table<Deal>(db, 'deals', { refreshes: ['listed-deals'] })
    const all = bigDeals(() => rows(), ['listed-deals'])
    watch(all.names, () => {})
    all.names.get()
    try {
        db.transaction(() => {
            rows.upsert({ id: 'd1', name: 'Acme', amount: 10 })
            throw new Error('rolled back')
        })()
    } catch {}
    await Bun.sleep(150)
    expect(`runs: ${all.counted.runs}`).toBe('runs: 1')
    db.transaction(() => {
        rows.upsert({ id: 'd1', name: 'Acme', amount: 10 })
        flushSync()
        expect(`runs: ${all.counted.runs}`).toBe('runs: 1')
    })()
    await until(() => all.names.get() === 'Acme')
    expect(`names: ${all.names.get()}, runs: ${all.counted.runs}`).toBe(
        'names: Acme, runs: 2',
    )
})

// 47.62 — THE WRITE IS KEPT, and another change's refresh with it. THE REVERT: drop the `try` around
// `ask`; the upsert throws `no d1`.
test('a refreshes that fails leaves the write and the other changes — 47.62', () => {
    const db = deals()
    const rows = table<Deal>(db, 'deals', {
        refreshes: (change) => {
            if (change.row?.id === 'd1') throw new Error('no d1')
            return ['failing-deals']
        },
    })
    const all = bigDeals(() => rows(), ['failing-deals'])
    watch(all.names, () => {})
    all.names.get()
    rows.upsert([
        { id: 'd1', name: 'Acme', amount: 10 },
        { id: 'd2', name: 'Globex', amount: 20 },
    ])
    flushSync()
    expect(all.names.get()).toBe('Acme,Globex')
})
