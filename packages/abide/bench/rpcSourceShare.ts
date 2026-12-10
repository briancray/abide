// 47.59 — WHAT A HELD CALL OF A SOURCE'S `rpc` COSTS: a server-side call answering from the entry its
// `GET` holds, for a table — with its look before the answer, and with that look made inert — at 10
// rows and at 100,000, and for a plain value and a function, the arms that carry no look at all. Each
// case is one `batch()` (43.7, 43.11), its first arm its own A/A control. Beside them, the look's one
// layer alone: the log's last number read, `PRAGMA data_version`, and that with `total_changes()`.
//
// `bun run bench:rpc-source`

import { Database } from 'bun:sqlite'

import { table } from '#server/table.ts'
import { rpc } from '#shared/rpc.ts'

import { formatArms, runArms } from './armsRun.ts'

process.env.NODE_ENV = 'bench'

const RPC_SOURCE = Symbol.for('abide.rpcSource')

const directory = `${(Bun.env.TMPDIR ?? '/tmp').replace(/\/$/, '')}/abide-rpc-source-${process.pid}`
const file = `${directory}.sqlite`
const db = new Database(file)
db.run('PRAGMA journal_mode = WAL')

/** A table of `size` rows, and its `rpc` called once so its `GET` holds an answer. */
async function heldTable(name: string, size: number) {
    db.run(`CREATE TABLE ${name} (id INTEGER PRIMARY KEY, label TEXT NOT NULL)`)
    const insert = db.prepare(`INSERT INTO ${name} (id, label) VALUES (?, ?)`)
    db.transaction(() => {
        for (let index = 0; index < size; index++)
            insert.run(index, `row ${index}`)
    })()
    const rows = table(db, name)
    const looked = rpc(rows) as unknown as (match?: unknown) => unknown
    // The same table, its adapter's look made inert, where the adapter has one.
    const sourced = (rows as unknown as Record<symbol, unknown>)[RPC_SOURCE]
    const inert =
        typeof sourced === 'function'
            ? Object.defineProperty(
                  (match?: unknown) => rows(match as never),
                  RPC_SOURCE,
                  {
                      value: (heard: () => void) => ({
                          ...(sourced as (heard: () => void) => object)(heard),
                          look: () => {},
                      }),
                  },
              )
            : undefined
    const unlooked = (inert === undefined
        ? undefined
        : rpc(inert as never)) as unknown as
        ((match?: unknown) => unknown) | undefined
    await looked()
    if (unlooked !== undefined) await unlooked()
    return { looked, unlooked }
}

const small = await heldTable('small', 10)
const large = await heldTable('large', 100_000)

const value = rpc({ label: 'configuration' }) as unknown as () => unknown
const called = rpc(() => 1) as unknown as () => unknown
await value()
await called()

const lastOfLog = db.prepare(
    'SELECT MAX(COALESCE((SELECT MAX(seq) FROM abide_table_log WHERE log = ?1), 0), COALESCE((SELECT through FROM abide_table_trimmed WHERE log = ?1), 0)) AS last',
)
const dataVersion = db.prepare('PRAGMA data_version')
// What a `data_version` check owes to hear the app's own connection too: its own commits move no
// `data_version`, so the count of rows it changed is read beside it.
const versionAndChanges = db.prepare(
    'SELECT data_version AS version, total_changes() AS changes FROM pragma_data_version',
)

const tableCase = (
    name: string,
    held: { looked: () => unknown; unlooked: (() => unknown) | undefined },
) => ({
    name,
    arms:
        held.unlooked === undefined
            ? { looked: () => void held.looked() }
            : {
                  'look inert': () => void (held.unlooked as () => unknown)(),
                  looked: () => void held.looked(),
              },
})

console.log(
    formatArms(
        runArms([
            tableCase('held table call, 10 rows', small),
            tableCase('held table call, 100k rows', large),
            {
                name: 'held value and function calls',
                arms: {
                    value: () => void value(),
                    function: () => void called(),
                },
            },
            {
                name: 'the look layer alone',
                arms: {
                    'log last number': () => void lastOfLog.get('small'),
                    'PRAGMA data_version': () => void dataVersion.get(),
                    'data_version + total_changes()': () =>
                        void versionAndChanges.get(),
                },
            },
        ]),
    ),
)

db.close()
for (const suffix of ['', '-wal', '-shm'])
    await Bun.file(file + suffix)
        .delete()
        .catch(() => {})
process.exit(0)
