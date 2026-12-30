// 47.63 — A WRITE MADE WHILE ANOTHER CONNECTION HOLDS THE LOCK WAITS FOR IT. A transaction that reads
// before it writes is refused its lock at once, whatever the busy timeout, so the lock is held here by
// another process, since a wait blocks this one.

import { Database } from 'bun:sqlite'
import { afterAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs' // bun makes and removes no directory of its own
import { tmpdir } from 'node:os' // bun names no temporary directory of its own
import { join } from 'node:path' // bun joins no path of its own

import { spawned } from '@abide/harness/gate'

import { table } from '#server'
import { sqlLog } from '#server/stores/sqlLog.ts'

import { until } from './until.ts'

const DIRECTORY = mkdtempSync(join(tmpdir(), 'abide-locked-'))
afterAll(() => rmSync(DIRECTORY, { recursive: true, force: true }))

const HOLD = `
const { Database } = require('bun:sqlite')
const db = new Database(process.argv[1])
db.run('BEGIN IMMEDIATE')
db.run('INSERT INTO other VALUES (1)')
Bun.sleepSync(500)
db.run('COMMIT')
`

/** A connection to `file`, waiting for a lock as `database` has one wait (47.5). */
function connected(file: string): Database {
    const db = new Database(file, { create: true })
    db.run('PRAGMA journal_mode = WAL')
    db.run('PRAGMA busy_timeout = 5000')
    return db
}

function deals(): { file: string; db: Database } {
    const file = join(DIRECTORY, `${crypto.randomUUID()}.sqlite`)
    const db = connected(file)
    db.run('CREATE TABLE other (a INTEGER)')
    db.run('CREATE TABLE deals (id TEXT PRIMARY KEY, name TEXT NOT NULL)')
    db.run('CREATE TABLE people (id TEXT PRIMARY KEY, name TEXT NOT NULL)')
    return { file, db }
}

/** Runs `work` once another process holds `file`'s write lock, which it lets go of 500 ms later. */
async function whileLocked<Value>(
    file: string,
    work: () => Value,
): Promise<Value> {
    const holder = spawned([process.execPath, '-e', HOLD, file])
    const probe = new Database(file)
    try {
        await until(() => {
            try {
                probe.run('BEGIN IMMEDIATE')
                probe.run('ROLLBACK')
                return false
            } catch {
                return true
            }
        }, 'locked')
        return work()
    } finally {
        probe.close()
        await holder
    }
}

// THE REVERT: end `prepare`'s transaction with `()` rather than `.immediate()`; the watch of deals has
// stopped, and the row another connection wrote is never handed on.
test('a table first used while another process writes still hears other writers — 47.63', async () => {
    const { file, db } = deals()
    // The change log is made already, so what waits is the triggers alone.
    table(db, 'people')()
    const readable = await whileLocked(
        file,
        () => table<{ id: string; name: string }>(db, 'deals').readable,
    )
    const reader = readable.getReader()
    const other = connected(file)
    other.run("INSERT INTO deals VALUES ('a', 'Ada')")
    other.close()
    const { value } = await reader.read()
    await reader.cancel()
    expect(value?.row).toEqual({ id: 'a', name: 'Ada' })
})

// THE REVERT: end the transaction of `append`, or of `appendAt`, with `()`; SQLITE_BUSY is thrown.
test('an append to a log waits for another process writing — 47.63', async () => {
    const { file, db } = deals()
    const log = sqlLog(
        () => db,
        'kept',
        () => 'visits',
    )
    log.append({ visit: 1 }, undefined, 1)
    expect(
        await whileLocked(file, () => log.append({ visit: 2 }, undefined, 2)),
    ).toBe(2)
    expect(
        await whileLocked(file, () => log.appendAt({ visit: 3 }, 2, 3)),
    ).toBe(3)
})
