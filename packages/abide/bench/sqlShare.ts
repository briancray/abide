// 47.29 — WHAT THE `sql` TAG COSTS OVER THE VANILLA ARM: a statement the app prepared once by hand and
// ran with `.all()`, against `opener.sql` at one call site, outside every run and inside a memo
// entry's run. Each pair is one `batch()` (43.7, 43.11): interleaved, sized past the clock, the
// first arm its own A/A control, and the ratio claimed only outside that floor.
//
// `bun run bench:sql`

import { database } from '#server'
import { keyedValue } from '#shared/reactive/index.ts'

import { formatArms, runArms } from './armsRun.ts'

process.env.NODE_ENV = 'bench'
const db = database(':memory:', {
    migrations: [
        'CREATE TABLE deals (id TEXT PRIMARY KEY, stage TEXT NOT NULL, amount INTEGER NOT NULL)',
        "INSERT INTO deals VALUES ('d1', 'won', 100), ('d2', 'lead', 40)",
    ],
})

// THE VANILLA ARM: prepared by hand, held by the app, run.
const byHand = db().prepare('SELECT amount FROM deals WHERE id = ?')
let call = 0
const id = () => (call++ & 1 ? 'd1' : 'd2')
const arms = {
    vanilla: () => {
        byHand.all(id())
    },
    tagged: () => {
        db.sql`SELECT amount FROM deals WHERE id = ${id()}`
    },
}

const priced = (name: string): string => formatArms(runArms([{ name, arms }]))

console.log(priced('sql outside a run'))

// The same pair inside one memo entry's run, where a read is made in the run it would refresh.
keyedValue(() => {
    console.log(priced('sql inside a run'))
    return 0
})().get()
