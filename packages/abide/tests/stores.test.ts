// THE SHIPPED STORES (RULEBOOK 8.22 through 8.40). Each is a `Store` an app would otherwise write by
// hand, so the claims are about what lands in the value: a restore, a miss, and a re-read when
// another document writes. `store.indexedDB` and the cookie a server renders from are a browser's to
// show, in `e2e/stores.spec.ts`; here IndexedDB is absent, which is 8.35's inert case.

import { Database } from 'bun:sqlite'
import {
    afterAll,
    afterEach,
    beforeAll,
    expect,
    setSystemTime,
    test,
} from 'bun:test'

import type { RedisClient } from 'bun'

import { database } from '#server/database.ts'
import * as store from '#server/stores.ts'
import { flushSync, reactive } from '#shared'
import { COOKIES, Cookies } from '#shared/cookies.ts'
import { STORE_PACKAGE } from '#shared/storedValue.ts'

import { until } from './until.ts'

// A SCOPED PACKAGE NAME, so every key below carries the prefix 8.29 adds and the cookie name has to
// encode the `@` and `/` a token refuses — and an `ABIDE_APP_NAME` that is not it, as an app showing a
// name of its own has, which 8.44 moves the keys of.
const APP = '@crm/web'
const SHOWN = 'Crm'
const appAsFound = process.env.ABIDE_APP_NAME
const packageAsFound = STORE_PACKAGE.name
beforeAll(() => {
    process.env.ABIDE_APP_NAME = SHOWN
    STORE_PACKAGE.name = () => APP
})
afterAll(() => {
    if (appAsFound === undefined) delete process.env.ABIDE_APP_NAME
    else process.env.ABIDE_APP_NAME = appAsFound
    STORE_PACKAGE.name = packageAsFound
})

const slotAsFound = COOKIES.current
afterEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    COOKIES.current = slotAsFound
})

const isNumber = (value: unknown): number => {
    if (typeof value !== 'number') throw new Error('not a number')
    return value
}

const KEPT_FOREVER = { ttl: Number.POSITIVE_INFINITY }

// 8.22 AND 8.28: A WRITE IS KEPT, AS JSON, AND THE NEXT VALUE BUILT OVER THE KEY OPENS ON IT.
test('store.web keeps a value in localStorage and a new value restores it — 8.22, 8.28', () => {
    const first = reactive(1, { store: store.web<number>('count') })
    first.set(7)
    expect(JSON.parse(localStorage.getItem(`${APP}:count`) ?? 'null')).toEqual({
        value: 7,
        expires: null,
    })
    const second = reactive(1, { store: store.web<number>('count') })
    expect(`restored: ${second.get()}`).toBe('restored: 7')
    expect(`session: ${sessionStorage.getItem(`${APP}:count`)}`).toBe(
        'session: null',
    )
})

test('store.web keeps a value in sessionStorage where the area is session — 8.22', () => {
    reactive(1, { store: store.web<number>('tab', { area: 'session' }) }).set(3)
    expect(`local: ${localStorage.getItem(`${APP}:tab`)}`).toBe('local: null')
    const again = reactive(1, {
        store: store.web<number>('tab', { area: 'session' }),
    })
    expect(`restored: ${again.get()}`).toBe('restored: 3')
})

// 8.23: NO WEB STORAGE, AS ON A SERVER, IS A STORE THAT IS NEVER THERE — the initial value lands
// and nothing throws.
test('store.web is inert where there is no Web Storage — 8.23', () => {
    const descriptor = Object.getOwnPropertyDescriptor(
        globalThis,
        'localStorage',
    ) as PropertyDescriptor
    Object.defineProperty(globalThis, 'localStorage', {
        value: undefined,
        configurable: true,
    })
    try {
        const kept = store.web<number>('count')
        expect(`get: ${kept.get()}`).toBe('get: undefined')
        kept.set(4, KEPT_FOREVER)
        const value = reactive(2, { store: kept })
        expect(`value: ${value.get()}`).toBe('value: 2')
    } finally {
        Object.defineProperty(globalThis, 'localStorage', descriptor)
    }
})

// 8.24: ANOTHER DOCUMENT'S WRITE IS READ BACK. The `storage` event is the browser's report of one,
// and the value re-reads `get` (8.20) — an event for another key, or another area, is not news.
//
// THE REVERT: have `watch` answer a no-op stop without listening, and `after: 1` where `after: 9`.
test('store.web follows another document’s write through the storage event — 8.24', () => {
    const key = `${APP}:shared`
    const value = reactive(1, { store: store.web<number>('shared') })
    expect(`before: ${value.get()}`).toBe('before: 1')
    localStorage.setItem(key, JSON.stringify({ value: 5, expires: null }))
    dispatchEvent(
        new StorageEvent('storage', {
            key: 'other',
            storageArea: localStorage,
        }),
    )
    dispatchEvent(
        new StorageEvent('storage', { key, storageArea: sessionStorage }),
    )
    flushSync()
    expect(`unrelated: ${value.get()}`).toBe('unrelated: 1')
    localStorage.setItem(key, JSON.stringify({ value: 9, expires: null }))
    dispatchEvent(
        new StorageEvent('storage', { key, storageArea: localStorage }),
    )
    flushSync()
    expect(`after: ${value.get()}`).toBe('after: 9')
})

// 8.26: WHAT A VALUE'S `ttl` SAYS IS KEPT BESIDE IT. A restore after the deadline is a miss, and the
// entry is removed rather than read past on every visit.
//
// The clock is held still rather than slept past: the three writes and the read before the deadline
// once shared a 20 ms window of wall time, and a loaded parallel run spent it on the writes, so the
// store written first read as expired before the deadline.
//
// THE REVERT: drop the `expires` test from `storedValue` and `KeptText.read`, and `after the
// deadline: 3, 3, 3` where `undefined, undefined, undefined` is due.
test('the shipped stores answer a miss past the ttl a value was written with — 8.26', () => {
    COOKIES.current = jarOf('')
    const now = Date.now()
    setSystemTime(now)
    try {
        const web = store.web<number>('brief')
        const sqlite = store.database<number>(new Database(':memory:'), 'brief')
        const cookie = store.cookies<number>('brief')
        web.set(3, { ttl: 20 })
        sqlite.set(3, { ttl: 20 })
        cookie.set(3, { ttl: 20 })
        expect(`before: ${web.get()}, ${sqlite.get()}, ${cookie.get()}`).toBe(
            'before: 3, 3, 3',
        )
        setSystemTime(now + 20)
        expect(
            `at the deadline: ${web.get()}, ${sqlite.get()}, ${cookie.get()}`,
        ).toBe('at the deadline: undefined, undefined, undefined')
        expect(`removed: ${localStorage.getItem(`${APP}:brief`)}`).toBe(
            'removed: null',
        )
    } finally {
        setSystemTime()
    }
})

// 8.27: A RESTORE SKIPS THE VALUE'S `schema` (8.5), SO A SHIPPED STORE RUNS ITS OWN. What it refuses
// is a miss, and the value lands its initial value rather than an entry an older build wrote.
//
// THE REVERT: return `kept.value` from `storedValue` without running the schema, and
// `value: not a number` where `value: 1` is due.
test('a shipped store’s schema turns a value it refuses into a miss — 8.27', () => {
    localStorage.setItem(
        `${APP}:count`,
        JSON.stringify({ value: 'not a number', expires: null }),
    )
    const value = reactive(1, {
        store: store.web('count', { schema: isNumber }),
    })
    expect(`value: ${value.get()}`).toBe('value: 1')

    const db = new Database(':memory:')
    store.database<string>(db, 'count').set('not a number', KEPT_FOREVER)
    const server = reactive(1, {
        store: store.database(db, 'count', { schema: isNumber }),
    })
    expect(`server: ${server.get()}`).toBe('server: 1')
})

// 8.25: A ROW PER KEY IN A TABLE THE STORE MAKES, one connection per path however many stores name it.
test('store.database keeps a value in a row of its table, made where missing — 8.25, 8.28', () => {
    const path = `${Bun.env.TMPDIR ?? '/tmp'}/abide-sqlite-store-${process.pid}.db`
    const kept = database(path)
    try {
        const first = reactive(() => ({ list: [1, 2] }), {
            store: store.database<{ list: number[] }>(path, 'doc', {
                table: 'kept',
            }),
        })
        expect(first.get()).toEqual({ list: [1, 2] })
        // 8.42 — the file `database` opens for the path, 47.4's scratch under bun test.
        const row = kept()
            .query('SELECT value, expires FROM kept WHERE key = ?')
            .get(`${APP}:doc`)
        expect(row).toEqual({ value: '{"list":[1,2]}', expires: null })
        let runs = 0
        const second = reactive(
            () => {
                runs += 1
                return { list: [] as number[] }
            },
            {
                store: store.database<{ list: number[] }>(path, 'doc', {
                    table: 'kept',
                }),
            },
        )
        expect(second.get()).toEqual({ list: [1, 2] })
        expect(`runs: ${runs}`).toBe('runs: 0')
        expect(() =>
            store.database(path, 'doc', { table: 'kept; DROP TABLE kept' }),
        ).toThrow('is not an SQL identifier')
    } finally {
        kept.close({ remove: true })
    }
})

// 8.29: TWO APPS SHARING ONE PLACE KEEP TWO VALUES. One origin's `localStorage` is every app served
// from it — two dev servers on one port, in turn — and one SQLite file or one Redis is any app given
// its path. AND ONE APP KEEPS ONE VALUE WHATEVER NAME IT SHOWS: `ABIDE_APP_NAME` is a display name, which
// one build sets and another does not, and a value kept under it was left behind by a rename.
//
// THE REVERT: have `storeKey` answer `key` alone, and `ledger: 7, 7` where `ledger: undefined,
// undefined` is due; have it prefix `appName()` instead, and `renamed: undefined, undefined` where
// `renamed: 7, 7` is.
test('a shipped store keeps its key under the app’s package name, whatever it shows — 8.29', () => {
    const db = new Database(':memory:')
    store.web<number>('count').set(7, KEPT_FOREVER)
    store.database<number>(db, 'count').set(7, KEPT_FOREVER)
    process.env.ABIDE_APP_NAME = 'Renamed'
    try {
        const web = store.web<number>('count').get()
        const sqlite = store.database<number>(db, 'count').get()
        expect(`renamed: ${web}, ${sqlite}`).toBe('renamed: 7, 7')
    } finally {
        process.env.ABIDE_APP_NAME = SHOWN
    }
    STORE_PACKAGE.name = () => 'ledger'
    try {
        const web = store.web<number>('count').get()
        const sqlite = store.database<number>(db, 'count').get()
        expect(`ledger: ${web}, ${sqlite}`).toBe('ledger: undefined, undefined')
    } finally {
        STORE_PACKAGE.name = () => APP
    }
    expect(`${APP}: ${store.web<number>('count').get()}`).toBe(`${APP}: 7`)
})

// 8.44: A VALUE KEPT UNDER THE APP'S NAME, BEFORE 8.29 NAMED THE PACKAGE, IS MOVED TO ITS KEY ON THE
// FIRST READ — the value, a SQLite store's log beside it, a cookie, and a Redis key and its log —
// and the old key goes. Where the new key already holds a value, that one is kept and nothing moves.
//
// THE REVERT: drop the `moveFormer()` call from each store's `get` (and the `keyed` that calls it
// in `store.database`), and `moved: undefined, undefined, undefined, undefined` where
// `moved: 7, 7, dark, 9` is due.
test('a value kept under the app’s name moves to the package’s on the first read — 8.44', async () => {
    const formerText = '{"value":7,"expires":null}'
    localStorage.setItem(`${SHOWN}:count`, formerText)
    localStorage.setItem(`${SHOWN}:kept`, formerText)
    localStorage.setItem(`${APP}:kept`, '{"value":1,"expires":null}')

    const db = new Database(':memory:')
    // The store's tables, its log's among them, made by a store under another key.
    const seed = store.database<number>(db, 'seed')
    seed.set(0, KEPT_FOREVER)
    seed.append('made', undefined, 0)
    db.query(
        `INSERT INTO abide_store (key, value, expires) VALUES (?, '7', NULL)`,
    ).run(`${SHOWN}:count`)
    db.query(
        `INSERT INTO abide_store_log (log, seq, at, key, entry) VALUES (?, 1, 0, NULL, '"entry"')`,
    ).run(`${SHOWN}:count`)

    const lines: string[] = []
    COOKIES.current = jarOf(
        `${encodeURIComponent(`${SHOWN}:theme`)}=${encodeURIComponent('{"value":"dark","expires":null}')}`,
        lines,
    )

    const client = recordingRedis()
    client.held.set(`${SHOWN}:score`, '{"value":9,"expires":null}')
    client.held.set(`${SHOWN}:score:seq`, '4')
    const scores = store.redis<number>(
        client as unknown as RedisClient,
        'score',
    )

    const web = store.web<number>('count').get()
    const sqlite = store.database<number>(db, 'count')
    const cookie = store.cookies<string>('theme').get()
    const redis = await scores.get()
    expect(`moved: ${web}, ${sqlite.get()}, ${cookie}, ${redis}`).toBe(
        'moved: 7, 7, dark, 9',
    )

    expect(localStorage.getItem(`${SHOWN}:count`)).toBeNull()
    expect(localStorage.getItem(`${APP}:count`)).toBe(formerText)
    expect(`kept: ${store.web<number>('kept').get()}`).toBe('kept: 1')
    expect(localStorage.getItem(`${SHOWN}:kept`)).toBe(formerText)

    expect(
        db
            .query(
                `SELECT key FROM abide_store WHERE key IN (?, ?) ORDER BY key`,
            )
            .all(`${SHOWN}:count`, `${APP}:count`),
    ).toEqual([{ key: `${APP}:count` }])
    expect(await sqlite.since(0)).toEqual([{ seq: 1, at: 0, entry: 'entry' }])

    expect(lines[0]).toStartWith(`${encodeURIComponent(`${APP}:theme`)}=`)
    expect(lines[1]).toStartWith(`${encodeURIComponent(`${SHOWN}:theme`)}=;`)
    expect(lines[1]).toContain('Max-Age=0')

    expect(`last: ${await scores.last()}`).toBe('last: 4')
    expect(client.held.has(`${SHOWN}:score`)).toBe(false)
    // Once per store: the second read sends no second move.
    expect(`moves: ${client.moves}`).toBe('moves: 1')
})

// 8.30: A RE-READ OF THE TEXT A STORE ALREADY HOLDS IS NOT NEWS. A `watch` that echoes the store's own
// write (Redis's keyspace channel, a cookie change) re-reads it, and a fresh `JSON.parse` of the
// same text is a new reference the default identity (5.4) wakes every reader for.
//
// THE REVERT: drop the `text !== this.text` test in `KeptText.read`, so every read parses afresh;
// the reader runs 2 times after an echo of the value it already holds, where 1 is due.
test('a store re-reading unchanged text wakes no reader — 8.30', () => {
    const key = `${APP}:layout`
    const value = reactive(
        { wide: false },
        {
            store: store.web<{ wide: boolean }>('layout'),
        },
    )
    value.set({ wide: true })
    let runs = 0
    const reader = reactive(() => {
        runs += 1
        return value.get().wide
    })
    expect(`read: ${reader.get()}, runs: ${runs}`).toBe('read: true, runs: 1')
    dispatchEvent(
        new StorageEvent('storage', { key, storageArea: localStorage }),
    )
    flushSync()
    reader.get()
    expect(`runs after an echo: ${runs}`).toBe('runs after an echo: 1')
})

// 8.32: A FINITE `ttl` IS REDIS'S OWN EXPIRY AS WELL AS THE ENVELOPE'S, and forever is no expiry at
// all. 8.33: `watch` subscribes to the key's keyspace channel, in the database the client selected,
// on one duplicate connection however many values watch.
//
// A RECORDING CLIENT stands in for a server, which this machine is not promised to have; what it
// records is the commands a Redis would be sent.
test('store.redis writes with Redis’s own expiry and follows its keyspace channel — 8.31, 8.32, 8.33', async () => {
    const client = recordingRedis()
    const kept = store.redis<number>(client as unknown as RedisClient, 'count')
    await kept.set(4, { ttl: 1500 })
    await kept.set(5, KEPT_FOREVER)
    expect(client.commands).toEqual([
        ['SET', `${APP}:count`, 'PX', '1500'],
        ['SET', `${APP}:count`],
    ])
    expect(client.held.get(`${APP}:count`)).toBe('{"value":5,"expires":null}')
    expect(`get: ${await kept.get()}`).toBe('get: 5')

    let heard = 0
    const stop = kept.watch?.(() => {
        heard += 1
    })
    store
        .redis<number>(client as unknown as RedisClient, 'other')
        .watch?.(() => {})
    await Bun.sleep(0)
    expect([...client.subscribed].sort()).toEqual([
        `__keyspace@3__:${APP}:count`,
        `__keyspace@3__:${APP}:count:log`,
        `__keyspace@3__:${APP}:other`,
        `__keyspace@3__:${APP}:other:log`,
    ])
    expect(`duplicates: ${client.duplicates}`).toBe('duplicates: 1')
    client.publish(`__keyspace@3__:${APP}:count`, 'set')
    expect(`heard: ${heard}`).toBe('heard: 1')
    stop?.()
    await Bun.sleep(0)
    client.publish(`__keyspace@3__:${APP}:count`, 'set')
    expect(`heard after stop: ${heard}`).toBe('heard after stop: 1')
})

// 8.37, 8.38: A COOKIE IS WRITTEN THROUGH `cookies()`, under a name the app's carries encoded, for
// the `ttl` as `Max-Age` — forever as the 400 days a browser honors at most.
test('store.cookies writes through cookies() with the ttl as Max-Age — 8.37, 8.38', () => {
    const lines: string[] = []
    COOKIES.current = jarOf('', lines)
    const kept = store.cookies<string>('theme', { sameSite: 'strict' })
    const named = encodeURIComponent(`${APP}:theme`)
    kept.set('dark', { ttl: 90_000 })
    kept.set('dark', KEPT_FOREVER)
    expect(lines.length).toBe(2)
    expect(lines[0]).toStartWith(`${named}=`)
    expect(lines[0]).toContain('; Max-Age=90;')
    expect(lines[0]).toContain('; SameSite=Strict')
    expect(lines[1]).toContain(`; Max-Age=${400 * 24 * 60 * 60};`)
    // A request carrying the cookie restores from it — the page a server renders opens on it.
    COOKIES.current = jarOf(
        `${named}=${encodeURIComponent('{"value":"light","expires":null}')}`,
    )
    const theme = reactive('system', { store: store.cookies<string>('theme') })
    expect(`rendered: ${theme.get()}`).toBe('rendered: light')
})

// 8.39: A COOKIE A BROWSER WOULD DROP IS A WRITE THAT FAILS, not one that silently is not kept.
//
// THE REVERT: drop the size test from `set`, and `lines: 1` where `lines: 0` is due — the line a
// browser would throw away, sent anyway.
test('store.cookies refuses a value its cookie cannot hold — 8.39', () => {
    const lines: string[] = []
    COOKIES.current = jarOf('', lines)
    const kept = store.cookies<string>('note')
    expect(() => kept.set('x'.repeat(4096), KEPT_FOREVER)).toThrow(
        'past the 4096 a browser keeps',
    )
    expect(`lines: ${lines.length}`).toBe('lines: 0')
})

// 8.35: NO INDEXEDDB, AS ON A SERVER AND IN THIS EMULATOR, IS A STORE THAT IS NEVER THERE.
test('store.indexedDB is inert where there is no IndexedDB — 8.35', async () => {
    expect(`emulated: ${typeof indexedDB}`).toBe('emulated: undefined')
    const kept = store.indexedDB<number>('count')
    await kept.set(4, KEPT_FOREVER)
    expect(`get: ${await kept.get()}`).toBe('get: undefined')
    const value = reactive(2, { store: kept })
    expect(`value: ${value.get()}`).toBe('value: 2')
})

/** A server-side jar over `header`, its `set-cookie` lines pushed onto `lines`. */
function jarOf(header: string, lines: string[] = []): () => Cookies {
    const jar = new Cookies(header, (line) => lines.push(line), false, false)
    return () => jar
}

/** The commands a Redis client is sent, and the messages a subscriber would hear, in memory. */
function recordingRedis() {
    const held = new Map<string, string>()
    const listeners = new Map<string, Set<() => void>>()
    const recorder = {
        held,
        commands: [] as string[][],
        subscribed: [] as string[],
        duplicates: 0,
        get: async (key: string) => held.get(key) ?? null,
        set: async (key: string, value: string, ...options: unknown[]) => {
            recorder.commands.push(['SET', key, ...options.map(String)])
            held.set(key, value)
            return 'OK'
        },
        moves: 0,
        send: async (command: string, args: string[]) => {
            if (command === 'CLIENT')
                return 'id=7 addr=127.0.0.1:6379 db=3 name='
            // 8.44's move: each odd key renamed to the even one after it, where that one is free.
            if (command === 'EVAL' && args[0]?.includes('RENAMENX')) {
                recorder.moves += 1
                const keys = args.slice(2)
                for (let index = 0; index < keys.length; index += 2) {
                    const from = keys[index] as string
                    const to = keys[index + 1] as string
                    const text = held.get(from)
                    if (text === undefined || held.has(to)) continue
                    held.set(to, text)
                    held.delete(from)
                }
            }
            return null
        },
        duplicate: async () => {
            recorder.duplicates += 1
            return recorder
        },
        subscribe: async (channel: string, listener: () => void) => {
            recorder.subscribed.push(channel)
            let set = listeners.get(channel)
            if (set === undefined) listeners.set(channel, (set = new Set()))
            set.add(listener)
            return set.size
        },
        unsubscribe: async (channel: string, listener: () => void) => {
            listeners.get(channel)?.delete(listener)
        },
        publish: (channel: string, _message: string) => {
            for (const listener of listeners.get(channel) ?? []) listener()
        },
    }
    return recorder
}

// 8.45 — A VALUE ANOTHER WRITER KEEPS IS HEARD, through another connection or another store of this one,
// and a store's own write is not. THE REVERT: hand `watch` the log's alone, and `heard: 0, 0`.
test('store.database hears another writer’s value, and not its own — 8.45', async () => {
    const path = `${Bun.env.TMPDIR ?? '/tmp'}/abide-store-watch-${crypto.randomUUID()}.db`
    const reading = new Database(path)
    const writing = new Database(path)
    try {
        const here = store.database<number>(reading, 'count')
        let heard = 0
        const unheard = here.watch?.(() => {
            heard += 1
        })
        here.set(1, KEPT_FOREVER)
        await Bun.sleep(200)
        const own = heard
        store.database<number>(writing, 'count').set(2, KEPT_FOREVER)
        await until(() => heard === 1)
        expect(here.get()).toBe(2)
        store.database<number>(reading, 'count').set(3, KEPT_FOREVER)
        await until(() => heard === 2)
        unheard?.()
        store.database<number>(writing, 'count').set(4, KEPT_FOREVER)
        await Bun.sleep(200)
        expect(`own: ${own}, all: ${heard}`).toBe('own: 0, all: 2')
    } finally {
        reading.close()
        writing.close()
        await Bun.file(path).delete()
    }
})

// 8.45 — A VALUE WRITTEN BETWEEN A STORE'S OWN READ OR WRITE AND ITS COUNT IS HEARD: the other connection
// commits as each statement returns. THE REVERT: count after the row in `get`, or outside the write's
// transaction in `set`; `after a get: 0`, or `after a set: 0`.
test('store.database hears a value written as it reads or writes its own — 8.45', async () => {
    const path = `${Bun.env.TMPDIR ?? '/tmp'}/abide-store-between-${crypto.randomUUID()}.db`
    const reading = new Database(path)
    const writing = new Database(path)
    writing.run('PRAGMA busy_timeout = 0')
    const here = store.database<number>(reading, 'count')
    const there = store.database<number>(writing, 'count')
    let heard = 0
    const unheard = here.watch?.(() => {
        heard += 1
    })
    // Has the other connection write `value` right after the next statement of this one matching
    // `statement` — as soon after as the lock that statement may hold lets it.
    const query = reading.query.bind(reading)
    const writtenAfter = (statement: RegExp, value: number): void => {
        reading.query = ((sql: string) => {
            const made = query(sql)
            if (!statement.test(sql)) return made
            const wrapped =
                (method: 'get' | 'run') =>
                (...given: never[]) => {
                    reading.query = query as typeof reading.query
                    const answer = made[method](...given)
                    if (reading.inTransaction)
                        queueMicrotask(() => there.set(value, KEPT_FOREVER))
                    else there.set(value, KEPT_FOREVER)
                    return answer
                }
            return { get: wrapped('get'), run: wrapped('run') }
        }) as unknown as typeof reading.query
    }
    try {
        here.set(1, KEPT_FOREVER)
        there.get()
        writtenAfter(/^SELECT value/, 2)
        expect(here.get()).toBe(1)
        await Bun.sleep(200)
        const afterGet = heard
        writtenAfter(/^INSERT/, 4)
        here.set(3, KEPT_FOREVER)
        await Bun.sleep(200)
        expect(
            `after a get: ${afterGet}, after a set: ${heard - afterGet}`,
        ).toBe('after a get: 1, after a set: 1')
        expect(here.get()).toBe(4)
    } finally {
        unheard?.()
        reading.close()
        writing.close()
        await Bun.file(path).delete()
    }
})

// 8.45, 58.18 — A POLL ASKS ONCE PER `Database`, HOWEVER MANY KEYS ARE WATCHED: with nothing moved it runs
// the one read of what SQLite has counted, and no key's row nor log. THE REVERT: call `look()` with no
// `counts` in `resumeLooks`; each poll runs two reads a key, 200 over the wait.
test('a poll of many watched values asks their Database once — 8.45, 58.18', async () => {
    const db = new Database(':memory:')
    const unheard: ((() => void) | undefined)[] = []
    try {
        for (let at = 0; at < 20; at += 1) {
            const kept = store.database<number>(db, `poll-${at}`)
            unheard.push(kept.watch?.(() => {}))
            kept.set(at, KEPT_FOREVER)
        }
        // Past the first poll.
        await Bun.sleep(150)
        const query = db.query.bind(db)
        let reads = 0
        db.query = ((sql: string) => {
            reads += 1
            return query(sql)
        }) as typeof db.query
        await until(() => reads > 0)
        // Five polls or so; a loaded machine makes fewer, never more.
        await Bun.sleep(250)
        expect(reads).toBeLessThan(20)
    } finally {
        for (const forget of unheard) forget?.()
        db.close()
    }
})

// 58.18 — A LOG NOT USED IS NOT LOOKED FOR, though the store's value is watched and the poll is running:
// its tables may not be there, nor its database open. THE REVERT: drop `used` from `sqlLog`'s `look`;
// `log reads: 3, opens: 3`.
test('a watched log nothing has used is neither read nor opened — 58.18', async () => {
    const db = new Database(':memory:')
    const unused = new Database(':memory:')
    let opens = 0
    const kept = store.database<number>(db, 'value-only')
    const beside = store.database<number>(() => {
        opens += 1
        return unused
    }, 'unused')
    const unheard = [kept.watch?.(() => {}), beside.watch?.(() => {})]
    try {
        kept.set(1, KEPT_FOREVER)
        const query = db.query.bind(db)
        let polls = 0
        let logReads = 0
        db.query = ((sql: string) => {
            if (sql.includes('data_version')) polls += 1
            if (sql.includes('_log')) logReads += 1
            return query(sql)
        }) as typeof db.query
        db.run('CREATE TABLE unrelated (n INTEGER)')
        db.run('INSERT INTO unrelated VALUES (1)')
        await until(() => polls > 2)
        expect(`log reads: ${logReads}, opens: ${opens}`).toBe(
            'log reads: 0, opens: 0',
        )
    } finally {
        for (const forget of unheard) forget?.()
        db.close()
        unused.close()
    }
})
