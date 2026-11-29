// 30.40 to 30.47 — THE QUERY AS ONE VALUE: read off an address by the defaults it is asked with, and
// written by navigating. The address here is a plain `Reactive<URL>` and the router a stand-in that
// moves it, so what is counted is the navigations a write makes rather than what a router does
// with them — `routing.test.ts` holds the same writes against the real router and its history.

import { afterEach, expect, test } from 'bun:test'

import { inAFreshProcess } from '@abide/harness/gate'

import { flushSync, reactive, route, url } from '#shared'
import { CURRENT_ROUTER, type NavigateOptions } from '#shared/CURRENT_ROUTER.ts'
import { routeQuery, routeQueryMember } from '#shared/routeQuery.ts'
import { writePath } from '#shared/writePath.ts'

const DEFAULTS = { watch: 0, tab: 'all', open: false, tags: [] as string[] }

/** A router that moves `address` to where it is sent, and keeps what it was sent. */
function standIn(address: { set(next: URL): unknown }): {
    went: [string, NavigateOptions][]
} {
    const went: [string, NavigateOptions][] = []
    CURRENT_ROUTER.current = {
        go: async (to, options) => {
            went.push([String(to), options])
            address.set(new URL(to))
        },
        step: async () => {},
    }
    return { went }
}

afterEach(() => {
    CURRENT_ROUTER.current = null
})

test('each member is parsed by its default’s type — 30.41', () => {
    const address = reactive(
        new URL(
            'https://crm.invalid/deals?watch=3&tab=mine&open=true&tags=a&tags=b',
        ),
    )
    expect(routeQuery(address, DEFAULTS).get()).toEqual({
        watch: 3,
        tab: 'mine',
        open: true,
        tags: ['a', 'b'],
    })
})

test('a member absent or unparseable reads its default — 30.42', () => {
    const address = reactive(
        new URL('https://crm.invalid/deals?watch=three&open=yes'),
    )
    expect(routeQuery(address, DEFAULTS).get()).toEqual(DEFAULTS)
    address.set(new URL('https://crm.invalid/deals?watch='))
    expect(routeQuery(address, DEFAULTS).get().watch).toBe(0)
})

test('a flag reads `1` as true and `0` as false — 30.41', () => {
    const address = reactive(new URL('https://crm.invalid/deals?open=1'))
    const query = routeQuery(address, { open: false })
    expect(query.get().open).toBe(true)
    address.set(new URL('https://crm.invalid/deals?open=0'))
    expect(routeQuery(address, { open: true }).get().open).toBe(false)
})

// 30.41, 30.50 — a list under a `separator` is one member, read back by splitting every repeat.
test('a list under a separator is written joined, and read split — 30.41, 30.50', () => {
    const address = reactive(
        new URL('https://crm.invalid/deals?tags=a,b&tags=c'),
    )
    const { went } = standIn(address)
    const query = routeQuery(
        address,
        { tags: [] as string[] },
        { separator: ',' },
    )
    expect(query.get().tags).toEqual(['a', 'b', 'c'])
    query.set({ tags: ['x', 'y'] })
    expect(went.map(([to]) => to)).toEqual([
        'https://crm.invalid/deals?tags=x,y',
    ])
    expect(query.get().tags).toEqual(['x', 'y'])
    query.set({ tags: [] })
    expect(went.at(-1)?.[0]).toBe('https://crm.invalid/deals')
})

test('one member handed options reads and writes under them — 30.49, 30.50', () => {
    const address = reactive(new URL('https://crm.invalid/deals?tags=a,b'))
    const { went } = standIn(address)
    const tags = routeQueryMember(address, 'tags', [] as string[], {
        separator: ',',
        replace: false,
    })
    expect(tags.get()).toEqual(['a', 'b'])
    tags.set(['c', 'd'])
    expect(went).toEqual([
        [
            'https://crm.invalid/deals?tags=c,d',
            { replace: false, keepScroll: true },
        ],
    ])
})

test('a write whose options carry `replace: false` pushes an entry — 30.44', () => {
    const address = reactive(new URL('https://crm.invalid/deals'))
    const { went } = standIn(address)
    routeQuery(address, { watch: 0 }, { replace: false }).set({ watch: 2 })
    routeQuery(address, { tab: 'all' }).set({ tab: 'mine' })
    expect(went).toEqual([
        [
            'https://crm.invalid/deals?watch=2',
            { replace: false, keepScroll: true },
        ],
        [
            'https://crm.invalid/deals?watch=2&tab=mine',
            { replace: true, keepScroll: true },
        ],
    ])
})

// 30.28 — `tags` with no `=` is the empty list, and `tags=` the list holding ''.
test('a list member named with no `=` reads as the empty list — 30.41', () => {
    const address = reactive(new URL('https://crm.invalid/deals?tags'))
    const query = routeQuery(address, { tags: ['open'] })
    expect(query.get().tags).toEqual([])
    address.set(new URL('https://crm.invalid/deals?tags='))
    expect(query.get().tags).toEqual([''])
})

test('url leaves out a member spelled as its default — 30.40', () => {
    expect(
        url(
            '/deals',
            undefined,
            { watch: 0, tab: 'mine', tags: [] },
            { watch: 0, tab: 'all', tags: [] },
        ),
    ).toBe('/deals?tab=mine')
    expect(
        url('/deals', undefined, new URLSearchParams('watch=0&tab=mine'), {
            watch: 0,
        }),
    ).toBe('/deals?tab=mine')
    // A list differing from its default is written, the empty one as its bare name (30.28).
    expect(url('/deals', undefined, { tags: [] }, { tags: ['open'] })).toBe(
        '/deals?tags',
    )
})

test('a set replaces the query, and a member it leaves out goes back to its default — 30.43', () => {
    const address = reactive(
        new URL('https://crm.invalid/deals?watch=3&tab=mine#notes'),
    )
    const { went } = standIn(address)
    const query = routeQuery(address, DEFAULTS)
    query.set({ open: true })
    expect(went).toEqual([
        [
            'https://crm.invalid/deals?open=true#notes',
            { replace: true, keepScroll: true },
        ],
    ])
    expect(query.get()).toEqual({ ...DEFAULTS, open: true })
})

// What `query.watch = 4` lowers to (31.8): a copy of the value with the one member changed, set.
test('a write through one member changes that member alone — 30.43, 31.8', () => {
    const address = reactive(
        new URL('https://crm.invalid/deals?watch=3&tab=mine'),
    )
    const { went } = standIn(address)
    const query = routeQuery(address, DEFAULTS)
    query.set({ ...query.get(), watch: 4 })
    expect(went.map(([to]) => to)).toEqual([
        'https://crm.invalid/deals?watch=4&tab=mine',
    ])
    query.set({ ...query.get(), tab: 'all' })
    expect(went.map(([to]) => to)).toEqual([
        'https://crm.invalid/deals?watch=4&tab=mine',
        'https://crm.invalid/deals?watch=4',
    ])
})

// 5.27 — a patch reaches the address as a write does, rather than mutating what the value served.
test('a patch is a write: one navigation, and the value served is left alone — 5.27, 30.44', () => {
    const address = reactive(
        new URL('https://crm.invalid/deals?watch=3&tags=a'),
    )
    const { went } = standIn(address)
    const query = routeQuery(address, DEFAULTS)
    const served = query.get()
    query.patch((value) => {
        value.watch = 4
        value.tags.push('b')
    })
    expect(went.map(([to]) => to)).toEqual([
        'https://crm.invalid/deals?watch=4&tags=a&tags=b',
    ])
    expect(served).toEqual({ ...DEFAULTS, watch: 3, tags: ['a'] })
    expect(query.get()).toEqual({ ...DEFAULTS, watch: 4, tags: ['a', 'b'] })
})

test('a write leaves every member its defaults do not name where it stands — 30.45', () => {
    const address = reactive(
        new URL('https://crm.invalid/deals?q=hopper&watch=3&sort'),
    )
    const { went } = standIn(address)
    routeQuery(address, { watch: 0 }).set({ watch: 0 })
    expect(went.map(([to]) => to)).toEqual([
        'https://crm.invalid/deals?q=hopper&sort',
    ])
})

test('a write with no router in the document throws, as navigate refuses — 30.46', () => {
    const address = reactive(new URL('https://crm.invalid/deals'))
    expect(() => routeQuery(address, DEFAULTS).set({ watch: 1 })).toThrow(
        /no router in this document/,
    )
})

// A wake count, because a reader that woke reads the same value either way.
// THE REVERT: pass no `identity` to `pairReactive` in `routeQuery`; this reports 1 wake against 0.
test('a change to a member the defaults do not name wakes no reader — 30.47', () => {
    const address = reactive(new URL('https://crm.invalid/deals?watch=3'))
    const query = routeQuery(address, DEFAULTS)
    let woken = -1
    const stop = query.watch(() => {
        woken += 1
    })
    address.set(new URL('https://crm.invalid/deals?watch=3&q=hopper#notes'))
    flushSync()
    expect(`wakes: ${woken}`).toBe('wakes: 0')
    address.set(new URL('https://crm.invalid/deals?watch=4'))
    flushSync()
    expect(`wakes: ${woken}`).toBe('wakes: 1')
    stop()
})

// 30.41 — THE TYPE IS THE DEFAULTS', widened from their literals. The `@ts-expect-error` lines are the
// gate: `bun run typecheck` fails where one of them stops being an error.
test('the value is typed by its defaults — 30.41', () => {
    const typed = (): void => {
        const query = route.query({
            watch: 0,
            tab: 'all',
            open: false,
            tags: [] as string[],
        })
        const read: {
            watch: number
            tab: string
            open: boolean
            tags: string[]
        } = query.get()
        query.set({ tab: 'mine' })
        // @ts-expect-error — a member is written as its default's type.
        query.set({ watch: '3' })
        // @ts-expect-error — and only a member the defaults name.
        query.set({ sort: 'name' })
        // @ts-expect-error — a default is text, a number, a flag or a list of text.
        route.query({ since: new Date() })
        void read
    }
    expect(typeof typed).toBe('function')
})

// 30.48 — a router whose navigation arrives only when it is let go, as a real one's load does.
// THE REVERT: rewrite `current.peek()` in `queryWrite` and read `address()` alone in `get` — the
// second navigation goes to `?tab=mine` and drops `watch=4`, and the spread reads `watch: 3`.
test('writes in one turn build on each other, through any defaults — 30.48', async () => {
    const address = reactive(new URL('https://crm.invalid/deals?watch=3'))
    const went: string[] = []
    const arrivals: (() => void)[] = []
    CURRENT_ROUTER.current = {
        go: (to) => {
            went.push(String(to))
            return new Promise<void>((resolve) =>
                arrivals.push(() => {
                    address.set(new URL(to))
                    resolve()
                }),
            )
        },
        step: async () => {},
    }
    const watching = routeQuery(address, { watch: 0 })
    const tabs = routeQuery(address, { tab: 'all' })
    watching.set({ watch: 4 })
    expect(watching.get().watch).toBe(4)
    tabs.set({ tab: 'mine' })
    expect(went).toEqual([
        'https://crm.invalid/deals?watch=4',
        'https://crm.invalid/deals?watch=4&tab=mine',
    ])
    const query = routeQuery(address, DEFAULTS)
    query.set({ ...query.get(), open: true })
    expect(went.at(-1)).toBe(
        'https://crm.invalid/deals?watch=4&tab=mine&open=true',
    )
    for (const arrive of arrivals) arrive()
    await Promise.resolve()
    await Promise.resolve()
    expect(query.get()).toEqual({
        ...DEFAULTS,
        watch: 4,
        tab: 'mine',
        open: true,
    })
})

// 30.51 — a navigation that fails is left unhandled, as a link's is. It was caught and dropped, so a
// write whose page failed to arrive said nothing anywhere. THE REVERT: `.then(arrived, arrived)` in
// `queryWrite`; nothing is reported, and the write's `navigating` still clears.
// IN A FRESH PROCESS, because `bun test` fails whichever test an unhandled rejection lands in.
test('a write whose navigation fails is reported — 30.51', async () => {
    const run = await inAFreshProcess(`
import { CURRENT_ROUTER } from '${import.meta.dir}/../src/shared/CURRENT_ROUTER.ts'
import { reactive } from '${import.meta.dir}/../src/shared/index.ts'
import { routeQuery } from '${import.meta.dir}/../src/shared/routeQuery.ts'

const reported = []
process.on('unhandledRejection', (reason) => reported.push(String(reason)))
CURRENT_ROUTER.current = {
    go: () => Promise.reject(new Error('the page failed to arrive')),
    step: async () => {},
}
const query = routeQuery(reactive(new URL('https://crm.invalid/usage')), { days: 1 })
query.set({ days: 7 })
const going = query.get().days
await Bun.sleep(20)
console.log('reported=' + JSON.stringify(reported), 'going=' + going, 'after=' + query.get().days)`)
    expect(run.output).toContain(
        'reported=["Error: the page failed to arrive"] going=7 after=1',
    )
})

// 30.48 THROUGH A BOUND PROP. A child's cell for a prop it writes ADOPTS the caller's `route.query`
// (33.6, 11.12), and a write through a member path reads the cell to copy it (31.8) — so the second
// of `view.days = 7; view.day = ''` read the adopter, which still held the address the first one
// left, and navigated back to it (11.85). THE REVERT: drop the `markAdopter` call in `markReaders`;
// the second navigation goes to `/usage` and the first write is undone.
test('two path writes through an adopter build on each other — 30.48, 11.85', () => {
    const address = reactive(new URL('https://crm.invalid/usage'))
    const went: string[] = []
    CURRENT_ROUTER.current = {
        go: (to) => {
            went.push(String(to))
            return new Promise<void>(() => {})
        },
        step: async () => {},
    }
    const view = reactive(() => routeQuery(address, { days: 1, day: '' }))
    type View = ReturnType<typeof view.get>
    view.get()
    // What `view.days = 7; view.day = ''` lowers to (31.8).
    view.set(writePath(view.get(), ['days'], 7) as View)
    view.set(writePath(view.get(), ['day'], '') as View)
    expect(went).toEqual([
        'https://crm.invalid/usage?days=7',
        'https://crm.invalid/usage?days=7',
    ])
})
