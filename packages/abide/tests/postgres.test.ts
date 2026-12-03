// 47.58-47.77 — THE SAME DATABASE, OVER POSTGRES: `database` with `adapter: 'postgres'` opens, migrates,
// reads and writes as it does over SQLite, every call answering a promise. Run against the server
// `ABIDE_TEST_POSTGRES_URL` names, and skipped where it names none. Each test opens a database of its
// own on that server, dropped once the file has run: an opener's poll opens what it watches again
// after a close (47.11), and would make one test's scratch schema in another's.

import { afterAll, afterEach, expect, test } from 'bun:test'

import { SQL } from 'bun'

import { type Change, database, rpc, store, table } from '#server'
import { flushSync, ledger, reactive, watch } from '#shared'

const SERVER = process.env.ABIDE_TEST_POSTGRES_URL

const pg = test.skipIf(SERVER === undefined)

const DEALS =
    'CREATE TABLE deals (id SERIAL PRIMARY KEY, name TEXT NOT NULL, amount INTEGER NOT NULL, stage TEXT, meta JSONB, won BOOLEAN)'

const plain = SERVER === undefined ? undefined : new SQL(SERVER)
const made: string[] = []
const openers: { close: () => Promise<void> }[] = []

afterEach(async () => {
    for (const opener of openers.splice(0)) await opener.close()
})

afterAll(async () => {
    for (const name of made)
        await plain?.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
    await plain?.close()
})

/** A database of this test's own on the server, as a URL. */
async function fresh(): Promise<string> {
    const name = `abide_pgtest_${process.pid}_${made.length}`
    await plain?.unsafe(`CREATE DATABASE ${name}`)
    made.push(name)
    const url = new URL(SERVER as string)
    url.pathname = `/${name}`
    return url.href
}

/** `opener`, closed once the test has run. */
function kept<Opener extends { close: () => Promise<void> }>(
    opener: Opener,
): Opener {
    openers.push(opener)
    return opener
}

async function until(done: () => boolean): Promise<void> {
    const deadline = Date.now() + 3_000
    while (!done() && Date.now() < deadline) await Bun.sleep(10)
}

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

// 47.6, 47.66 — MIGRATIONS RUN ONCE, counted in `abide_migrations`: a second opener of the same
// database at the same count runs none, and one with a migration more runs that one alone.
pg(
    'migrations run once each, counted in the database — 47.6, 47.66',
    async () => {
        const url = await fresh()
        const first = database(url, {
            adapter: 'postgres',
            migrations: [DEALS],
        })
        await first()
        await first.close()
        let ran = 0
        const second = kept(
            database(url, {
                adapter: 'postgres',
                migrations: [
                    DEALS,
                    'ALTER TABLE deals ADD COLUMN owner TEXT',
                    async () => {
                        ran += 1
                    },
                ],
            }),
        )
        const [{ version }] =
            await (await second())`SELECT version FROM abide_migrations`
        expect({ version, ran }).toEqual({ version: 3, ran: 1 })
    },
)

// 47.9, 47.13 — A DATABASE A NEWER BUILD MIGRATED is refused, unless the opener says it reads one.
pg(
    'a database past the migrations declared is refused, save with openNewer — 47.9, 47.13',
    async () => {
        const url = await fresh()
        const newer = database(url, {
            adapter: 'postgres',
            migrations: [DEALS, 'SELECT 1'],
        })
        await newer()
        await newer.close()
        const refused = await database(url, {
            adapter: 'postgres',
            migrations: [DEALS],
        })().then(
            () => 'opened',
            (thrown: Error) =>
                thrown.message.includes('47.9') ? 'refused' : thrown.message,
        )
        const reading = kept(
            database(url, {
                adapter: 'postgres',
                migrations: [DEALS],
                openNewer: true,
            }),
        )
        const read = await reading().then(() => 'opened')
        expect({ refused, read }).toEqual({
            refused: 'refused',
            read: 'opened',
        })
    },
)

// 47.7 — A MIGRATION THAT THROWS leaves the database as it was opened, and names itself.
pg('a migration that throws rolls every migration back — 47.7', async () => {
    const url = await fresh()
    const said = await database(url, {
        adapter: 'postgres',
        migrations: [DEALS, 'INSERT INTO nowhere VALUES (1)'],
    })().then(
        () => 'opened',
        (thrown: Error) => thrown.message,
    )
    const fine = kept(database(url, { adapter: 'postgres' }))
    const [{ found }] =
        await (await fine())`SELECT to_regclass('deals') IS NOT NULL AS found`
    expect({ named: said.includes('migration 2 threw'), found }).toEqual({
        named: true,
        found: false,
    })
})

// 47.20 — THE OPENER CALLED FROM A MIGRATION answers the transaction it runs in, so a seed can write
// through the app's own tables.
pg(
    'a migration reaches the database through the opener it migrates — 47.20',
    async () => {
        const url = await fresh()
        const db = kept(
            database(url, {
                adapter: 'postgres',
                migrations: [
                    DEALS,
                    async () => {
                        await table(db, 'deals').insert({
                            name: 'Seed',
                            amount: 1,
                        })
                    },
                ],
            }),
        )
        const rows = await table(db, 'deals')()
        expect(rows.map((row) => row.name)).toEqual(['Seed'])
    },
)

// 47.29, 47.34 — `sql` BINDS every value, and a list as one, a long one as an array (47.76); and 47.75 —
// refuses an empty list, which Postgres has no type for.
pg(
    'sql binds values and lists, and refuses an empty list — 47.29, 47.34, 47.75, 47.76',
    async () => {
        const db = kept(
            database(await fresh(), {
                adapter: 'postgres',
                migrations: [DEALS],
            }),
        )
        await table(db, 'deals').insert([
            { name: 'Acme', amount: 100 },
            { name: 'Globex', amount: 50 },
        ])
        const named = await db.sql<{
            name: string
        }>`SELECT name FROM deals WHERE amount > ${60}`
        const listed = await db.sql<{
            id: number
        }>`SELECT id FROM deals WHERE id IN ${[1, 2]} ORDER BY id`
        const long = await db.sql<{
            id: number
        }>`SELECT id FROM deals WHERE id IN ${Array.from({ length: 3000 }, (_, at) => at)}`
        const empty = await Promise.resolve()
            .then(() => db.sql`SELECT id FROM deals WHERE id IN ${[]}`)
            .then(
                () => 'answered',
                (thrown: Error) =>
                    thrown.message.includes('47.34')
                        ? 'refused'
                        : thrown.message,
            )
        expect({
            named: named.map((row) => row.name),
            listed: listed.map((row) => row.id),
            long: long.length,
            empty,
        }).toEqual({
            named: ['Acme'],
            listed: [1, 2],
            long: 2,
            empty: 'refused',
        })
    },
)

// 47.30, 47.32, 47.33, 47.49 — A TABLE OVER POSTGRES reads, matches and writes as it does over
// SQLite: a SERIAL key assigned and answered, a JSONB value kept as itself, a boolean as one.
pg(
    'a table reads, matches and writes over Postgres — 47.30, 47.32, 47.33, 47.49',
    async () => {
        const db = kept(
            database(await fresh(), {
                adapter: 'postgres',
                migrations: [DEALS],
            }),
        )
        const deal = table(db, 'deals')
        const stored = await deal.insert([
            {
                name: 'Acme',
                amount: 100,
                stage: 'won',
                meta: { tags: ['a'] },
                won: true,
            },
            { name: 'Globex', amount: 50, stage: 'lead', meta: 7, won: false },
            { name: 'Initech', amount: 20, won: null },
        ])
        await deal.update({ id: 2, amount: 55 })
        await deal.upsert({ id: 3, name: 'Initech', amount: 25 })
        const removed = await deal.delete({ stage: 'lead' })
        const remaining = await deal({ id: { gte: 1 } })
        expect({
            ids: stored.map((row) => row.id),
            removed,
            won: (await deal({ won: [true, null] }))
                .map((row) => row.name)
                .sort(),
            ne: (await deal({ stage: { ne: 'won' } })).map((row) => row.name),
            meta: remaining.find((row) => row.id === 1)?.meta,
            amounts: remaining
                .map((row) => row.amount)
                .sort((one, other) => one - other),
        }).toEqual({
            ids: [1, 2, 3],
            removed: 1,
            won: ['Acme', 'Initech'],
            ne: ['Initech'],
            meta: { tags: ['a'] },
            amounts: [25, 100],
        })
    },
)

// 47.23-47.25, 47.53, 47.77 — EVERY COMMITTED CHANGE, IN ORDER, whoever made it: none for an update that
// changes nothing, none for a write rolled back.
pg(
    'a readable hands on each committed change in order — 47.23-47.25, 47.53, 47.77',
    async () => {
        const db = kept(
            database(await fresh(), {
                adapter: 'postgres',
                migrations: [DEALS],
            }),
        )
        const deal = table(db, 'deals')
        await deal()
        const reading = taken(deal.readable, 3)
        const [acme] = await deal.insert({ name: 'Acme', amount: 100 })
        const id = acme?.id as number
        await deal.upsert({ id, name: 'Acme', amount: 100 })
        await db
            .transaction(async () => {
                await deal.update({ id, amount: 999 })
                throw new Error('rolled back')
            })
            .catch(() => {})
        await (await db())`UPDATE deals SET amount = 150 WHERE id = ${id}`
        await deal.delete({ id })
        const changes = await reading
        expect(
            changes.map(
                (change) =>
                    `${change.op} ${change.row?.amount ?? '-'} was ${change.previous?.amount ?? '-'}`,
            ),
        ).toEqual([
            'insert 100 was -',
            'update 150 was 100',
            'delete - was 150',
        ])
    },
)

// 47.26 — A CHANGE REFRESHES THE GET of an rpc over the table, whoever wrote it.
pg('a change refreshes the GET of an rpc over the table — 47.26', async () => {
    const db = kept(
        database(await fresh(), { adapter: 'postgres', migrations: [DEALS] }),
    )
    const deal = table(db, 'deals')
    await deal.insert({ name: 'Acme', amount: 100 })
    const served = rpc(deal)
    const read = reactive(() => served())
    let total = 0
    const stop = watch(() => {
        total = 0
        for (const row of read.get() ?? []) total += row.amount
    })
    flushSync()
    await until(() => total === 100)
    await (await db())`INSERT INTO deals (name, amount) VALUES ('Globex', 50)`
    await until(() => total === 150)
    stop()
    expect(`total: ${total}`).toBe('total: 150')
})

// 47.60, 47.62, 47.63, 47.64 — A TRANSACTION IS THE CALLER'S SCOPE: the table's writes inside it commit together or not at
// all, and a transaction inside one is a savepoint.
pg(
    'writes in a transaction commit together, and a nested one rolls back alone — 47.60, 47.62, 47.63',
    async () => {
        const db = kept(
            database(await fresh(), {
                adapter: 'postgres',
                migrations: [DEALS],
            }),
        )
        const deal = table(db, 'deals')
        await db.transaction(async () => {
            await deal.insert({ name: 'Acme', amount: 1 })
            await db
                .transaction(async () => {
                    await deal.insert({ name: 'Lost', amount: 2 })
                    throw new Error('savepoint')
                })
                .catch(() => {})
            await deal.insert({ name: 'Globex', amount: 3 })
        })
        await db
            .transaction(async () => {
                await deal.insert({ name: 'Never', amount: 4 })
                throw new Error('rolled back')
            })
            .catch(() => {})
        expect((await deal()).map((row) => row.name).sort()).toEqual([
            'Acme',
            'Globex',
        ])
    },
)

// 47.74 — WRITERS AT ONCE TAKE NUMBERS IN TURN: more transactions than the pool has connections,
// committing together, each log their change under a number of its own. THE REVERT: drop the advisory
// lock from the triggers' function; two read the same last number and one fails on the log's key.
pg('concurrent writers each log a change of their own — 47.74', async () => {
    const db = kept(
        database(await fresh(), { adapter: 'postgres', migrations: [DEALS] }),
    )
    const deal = table(db, 'deals')
    const reading = taken(deal.readable, 21)
    // Outside a transaction, a write waits for where the stream begins: it is the first change heard.
    await deal.insert({ name: 'first', amount: 0 })
    await Promise.all(
        Array.from({ length: 20 }, (_, at) =>
            db.transaction(async () => {
                await deal.insert({ name: `d${at}`, amount: at })
                await Bun.sleep(5)
            }),
        ),
    )
    const changes = await reading
    expect(new Set(changes.map((change) => change.row?.name)).size).toBe(21)
})

// 47.67, 47.69 — A TEST OPENS A SCRATCH SCHEMA of its own, and `close` with `remove` drops it.
pg(
    'a test opens a scratch schema, and close with remove drops it — 47.67, 47.69',
    async () => {
        const url = await fresh()
        const db = database(url, { adapter: 'postgres' })
        const [{ schema }] =
            await (await db())`SELECT current_schema() AS schema`
        await db.close({ remove: true })
        const probe = new SQL(url)
        const [{ found }] =
            await probe`SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = ${schema}) AS found`
        await probe.close()
        expect({
            scratch: String(schema).startsWith('abide_test_'),
            found,
        }).toEqual({ scratch: true, found: false })
    },
)

// 8.25, 47.58 — `store.database` OVER POSTGRES keeps a value in a row of its table, and answers it as
// a promise.
pg(
    'store.database keeps a value in a Postgres table — 8.25, 47.58',
    async () => {
        const db = kept(database(await fresh(), { adapter: 'postgres' }))
        const shelf = store.database<{ count: number }>(db, 'shelf')
        const missed = await shelf.get()
        await shelf.set({ count: 3 }, { ttl: Number.POSITIVE_INFINITY })
        const read = await store.database<{ count: number }>(db, 'shelf').get()
        expect({ missed, read }).toEqual({
            missed: undefined,
            read: { count: 3 },
        })
    },
)

// 58.9, 58.18, 47.74 — A LEDGER IN `store.database` OVER POSTGRES keeps a row per entry, and a reader
// over one opener hears what another opener appends.
pg(
    'a ledger in store.database over Postgres hears another opener append — 58.9, 58.18',
    async () => {
        const url = await fresh()
        const here = kept(database(url, { adapter: 'postgres' }))
        const there = kept(database(url, { adapter: 'postgres' }))
        const reading = ledger<string>({ store: store.database(here, 'feed') })
        const writing = ledger<string>({ store: store.database(there, 'feed') })
        const reader = reading({ from: 0 }).getReader()
        await Promise.all([writing.append('first'), writing.append('second')])
        const heard: string[] = []
        while (heard.length < 2) {
            const { value, done } = await reader.read()
            if (done) break
            heard.push(value.entry)
        }
        await reader.cancel()
        expect(heard.sort()).toEqual(['first', 'second'])
    },
)
