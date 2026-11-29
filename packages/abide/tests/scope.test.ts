// 11.32, 11.38, 13.8 AND 22.1 — A SERVER FILES A VALUE UNDER THE REQUEST THAT REACHED IT. A
// module's `reactive` is built once at import and reached by every request after, so what is gated
// here is the WORK: how many times a body ran, and which request's value a body read. Every one of
// these reads the right-looking value with the scoping taken out — the first request's.

import { expect, test } from 'bun:test'

import { installServer } from '#server/installServer.ts'
import { type Component, render } from '#server/render.ts'
import {
    currentRequestScope,
    holdScope,
    inReleasedRender,
    inScope,
    releaseScope,
    request,
    type RequestScope,
} from '#server/requestScope.ts'
import { response } from '#server/response.ts'
import {
    flushSync,
    invalidate,
    type Reactive,
    reactive,
    refresh,
    watch,
} from '#shared'
import { cellOf } from '#shared/reactive/cellShape.ts'
import {
    ambient,
    keyedValue,
    memo,
    processWide,
} from '#shared/reactive/index.ts'
import { collectWatches } from '#shared/reactive/watch.ts'
import { reachOf, rpc } from '#shared/rpc.ts'

installServer()

// 11.32 — A BODY BUILT AT IMPORT RUNS ONCE PER REQUEST, and a request sees its own answer. THE
// REVERT: have `outsideScope` answer false; the value is process-wide again, and the second request
// reads the first one's `set` — 5 where 0 is due.
test('a value built outside every request is one value per request — 11.32', async () => {
    let runs = 0
    const visits = reactive(() => {
        runs += 1
        return 0
    })
    expect(runs).toBe(1)

    await inScope(new Request('http://app/a'), async () => {
        visits.set(visits.get() + 5)
        await Bun.sleep(0)
        expect(visits.get()).toBe(5)
    })
    await inScope(new Request('http://app/b'), async () => {
        expect(visits.get()).toBe(0)
    })
    expect(runs).toBe(3)
    // Outside a request it is the value built at import, which neither request wrote.
    expect(visits.get()).toBe(0)
})

// 11.32 — A FRAMEWORK AMBIENT FIRST BUILT INSIDE A REQUEST BUILDS ITS HOME OUTSIDE IT. `principal`'s
// members are built on first access, which on a server is a request: a home built there read that
// request's instance of what it derives from, and outside every request answered the first caller's
// value for the life of the process — a test then read a released request's signed-in document where
// its own was due. THE REVERT: build the home with `make()` in `Filed`'s constructor, as it was;
// `doubled` reads 10 where 2 is due, and 10 again where 6 is due after the write outside.
test('an ambient first built inside a request derives its home outside it — 11.32', async () => {
    const base = ambient('base')(1)
    let doubled: Reactive<number> | undefined
    await inScope(new Request('http://app/a'), async () => {
        base.set(5)
        doubled = ambient('doubled')(() => base.get() * 2)
        expect(doubled.get()).toBe(10)
    })
    expect(doubled!.get()).toBe(2)
    base.set(3)
    await Bun.sleep(0)
    expect(doubled!.get()).toBe(6)
})

// 11.70 — A STORE BUILT AT IMPORT ON A SERVER IS NOT READ UNTIL ITS VALUE IS REACHED, so a store
// reading the request is read first inside one. THE REVERT: have `reactive` pass `lazy` false to
// `scoped` — the store's `get` runs at import, 1 read where 0 is due, and throws on the `request()`
// it reads.
test('a value with a store built outside every request reads it where it is reached — 11.70', async () => {
    let storeReads = 0
    const session = reactive<string | undefined>(undefined, {
        store: {
            get: () => {
                storeReads += 1
                return new URL(request().url).pathname
            },
            set: () => {},
        },
    })
    expect(`store reads at import: ${storeReads}`).toBe(
        'store reads at import: 0',
    )
    await inScope(new Request('http://app/a'), async () => {
        expect(session.get()).toBe('/a')
    })
    expect(storeReads).toBe(1)
})

// 12.5 — A REQUEST'S WATCHES STOP AT ITS TEARDOWN, AND A STREAMED BODY HOLDS IT OPEN. `App.fetch`
// releases the scope once it has answered; a body still streaming has taken a hold of its own and
// the watches it reads through stay up until it closes. THE REVERT: have `releaseScope` tear down
// whatever `holds` reads — the watch is stopped while the body still holds, `disposed` 1 where 0
// is due.
test("a watch stops at its request's teardown, which a held body defers — 12.5", async () => {
    const level = processWide(0)
    let runs = 0
    let disposed = 0
    let release = (): void => {}
    await inScope(new Request('http://app/a'), async () => {
        watch(() => {
            level.get()
            runs += 1
            return () => {
                disposed += 1
            }
        })
        release = holdScope()
        releaseScope(currentRequestScope() as RequestScope)
    })
    expect(disposed).toBe(0)
    level.set(1)
    flushSync()
    expect(runs).toBe(2)

    release()
    level.set(2)
    flushSync()
    expect({ runs, disposed }).toEqual({ runs: 2, disposed: 2 })
})

// 12.5 — A RENDER OUTSIDE EVERY REQUEST IS TORN DOWN AS ONE IS: `render` called bare, in a test or a
// script, stops the watches it opened once the document is written — here one opened as the body is
// built rather than in a setup, which 12.19 leaves unrun. THE REVERT: have `serverStops` answer a
// request's stops alone; the watch is owned by nothing, and a later write wakes it —
// `{ runs: 2, disposed: 1 }` where `{ runs: 1, disposed: 1 }` is due.
test('a watch a bare render opened stops once its document is written — 12.5', async () => {
    const level = processWide(0)
    let runs = 0
    let disposed = 0
    const component = (() => ({
        head: '',
        get body() {
            watch(() => {
                level.get()
                runs += 1
                return () => {
                    disposed += 1
                }
            })
            return ''
        },
        document: undefined,
    })) as unknown as Component
    await render(component)
    level.set(1)
    flushSync()
    expect({ runs, disposed }).toEqual({ runs: 1, disposed: 1 })
})

// 12.19 — A COMPONENT'S WATCH RUNS NOTHING IN A SERVER'S RENDER, the page's own and a child's
// `renderComponent` writes alike, and `s.watch` with it (12.9); the markup is what the setup and the
// build wrote. A watch the module opened, outside every render, still reruns (12.5). THE REVERT:
// have `setUpComponent` call the component without marking it — `runs` 6 where 0 is due; drop the
// `skipsRender` in `watchCell` alone and 2 where 0 is due.
test("a component's watch runs nothing in a server's render, and a module's still reruns — 12.19, 12.5", async () => {
    const level = processWide(0)
    let runs = 0
    let disposed = 0
    const counted = (): (() => void) => {
        runs += 1
        return () => {
            disposed += 1
        }
    }
    const stops: (() => void)[] = []
    const opens = (): void => {
        stops.push(
            watch(() => {
                level.get()
                return counted()
            }),
            watch([level], counted),
            level.watch(counted),
        )
    }
    const child = ((): { head: string; body: string } => {
        opens()
        return { head: '', body: '<i>child</i>' }
    }) as unknown as Component
    const { renderComponent } = await import('#server/renderComponent.ts')
    const component = (() => {
        opens()
        return {
            head: '',
            body: `<b>page</b>${renderComponent(child, {}, [])}`,
            document: undefined,
        }
    }) as unknown as Component
    const html = new TextDecoder().decode(await render(component))
    expect(html).toContain('<b>page</b><!--[--><i>child</i><!--]-->')
    for (const stop of stops) stop()
    level.set(1)
    flushSync()
    expect({ runs, disposed }).toEqual({ runs: 0, disposed: 0 })

    let moduleRuns = 0
    const stop = watch(() => {
        level.get()
        moduleRuns += 1
    })
    level.set(2)
    flushSync()
    stop()
    expect(moduleRuns).toBe(2)
})

// 12.20 — WHAT A SETUP REACHES IS NOT THE SETUP: a `memo`'s body, a handler's and the stream 11.77
// makes, each reached from a component's setup in a server's render, open watches that run there as
// 12.5 has them, where the setup's own watch beside them runs nothing (12.19). THE REVERTS: drop the
// clearing of `RENDERING.component` in `run` — `{ memo: 0, handler: 0 }` where 1 each is due; drop
// `notRendering` from `readableOf` — the stream holds nothing where `[0]` is due.
test("a body, a handler and a stream a setup reaches run their watches in a server's render — 12.20", async () => {
    const level = processWide(0)
    const runs = { setup: 0, memo: 0, handler: 0 }
    const opened = memo(() => {
        watch(() => {
            level.get()
            runs.memo += 1
        })
        return 'opened'
    })
    const handler = rpc(() => {
        watch(() => {
            level.get()
            runs.handler += 1
        })
        return 'answered'
    })
    let stream: ReadableStream<number> | undefined
    const component = (() => {
        watch(() => {
            level.get()
            runs.setup += 1
        })
        opened()
        void handler()
        stream = memo(() => level.get()).readable()
        return { head: '', body: '<b>page</b>', document: undefined }
    }) as unknown as Component
    await render(component)
    const reader = (stream as ReadableStream<number>).getReader()
    const first = await Promise.race([
        reader.read().then((read) => [read.value]),
        Bun.sleep(50).then(() => []),
    ])
    reader.releaseLock()
    expect({ runs, first }).toEqual({
        runs: { setup: 0, memo: 1, handler: 1 },
        first: [0],
    })
})

// 12.14 — A VALUE DERIVED IN A REQUEST lets go of a global it read at the request's
// teardown, as its watches do. Left wired, every render left its derived values on the global's
// reader list for the life of the process. THE REVERT: drop the `owned(() => orphan(cell))` in
// `createReactive` — the global keeps 1 reader per request, 2 where 0 are due.
test("a value derived in a request lets go of a global at the request's teardown — 12.14", async () => {
    const level = processWide(0)
    for (const path of ['a', 'b'])
        await inScope(new Request(`http://app/${path}`), async () => {
            const plus = reactive(() => level.get() + 1)
            expect(plus.get()).toBe(1)
            releaseScope(currentRequestScope() as RequestScope)
        })
    const readers = cellOf(level).readers
    expect(readers.length).toBe(0)
})

// 16.64 — A HANDLER DECLARING NO PARAMETER IS NOT RUN WHERE IT IS DECLARED. Its value is unkeyed, and
// building one starts its body (1.7), so the home is left unbuilt until a call outside every
// request reaches it. THE REVERT: have `declare` build its value with `reactive`; the body has run
// 1 time before anything called it, where 0 are due.
test('a handler declaring no parameter does not run at its declaration — 16.64', async () => {
    let runs = 0
    const visit = rpc(() => {
        runs += 1
        return runs
    })
    await Bun.sleep(0)
    expect(runs).toBe(0)
    await inScope(new Request('http://app/a'), async () => {
        expect(await visit()).toBe(1)
    })
    expect(runs).toBe(1)
    // Outside a request the call builds the home, which no request reached.
    expect(await visit()).toBe(2)
})

// 11.34 THROUGH 16.6 — A HANDLER DECLARING `global` IS ONE VALUE FOR EVERY REQUEST, and still not run
// where it is declared (16.64). THE REVERT: file the handler's value without `global` in
// `handlerValue`; each request builds its own and the body runs 2 times where 1 is due.
test('a plain handler declaring global is built once, on its first call — 11.34, 16.64', async () => {
    let runs = 0
    const visit = rpc(
        () => {
            runs += 1
            return runs
        },
        { global: true },
    )
    await Bun.sleep(0)
    expect(runs).toBe(0)
    for (const path of ['a', 'b'])
        await inScope(new Request(`http://app/${path}`), async () => {
            expect(await visit()).toBe(1)
        })
    expect(await visit()).toBe(1)
    expect(`body runs: ${runs}`).toBe('body runs: 1')
})

// 12.17 — A HOME FIRST REACHED INSIDE AN OWNER IS NOT THAT OWNER'S. A handler is declared where
// nothing owns it, and built where a render outside every request, or a component's setup, would own
// a derived value it was released when that one stopped: the next reach ran its body again and
// started its stream again. THE REVERT: build the home in `instanceOf` without `unowned` — "body
// runs: 4, starts: 2" where "body runs: 2, starts: 1" is due. Its other arm, a value declared IN an
// owner, is 8.21's: build every home unowned and that test's store watch outlives its setup.
test('a home first reached inside an owner outlives it — 12.17', async () => {
    let runs = 0
    let starts = 0
    const visit = rpc(() => {
        runs += 1
        return runs
    })
    const archive = rpc(async function* () {
        starts += 1
        yield starts
    })
    await inReleasedRender(async () => {
        await visit()
        await archive()
    })
    const again = rpc(() => {
        runs += 1
        return runs
    })
    const setup: (() => void)[] = []
    const previous = collectWatches(setup)
    again()
    collectWatches(previous)
    for (const stop of setup) stop()
    await Bun.sleep(0)
    await visit()
    await archive()
    await again()
    expect(`body runs: ${runs}, starts: ${starts}`).toBe(
        'body runs: 2, starts: 1',
    )
})

// 13.19, 16.64 — A HANDLER NO CALL HAS REACHED IS TRIGGERED AS ONE WITH NO ENTRIES, and triggering
// builds nothing: building an unkeyed value starts its body (1.7), so a `refresh` over a mutation no
// one had called would run the write. Outside every request and inside one, for a mutation and a read
// alike. THE REVERT: have `faceHere` in `declare` answer `built` always; the triggers run 4 bodies
// where 0 are due — each handler's, once outside every request and once inside one.
test('a handler no call has reached runs nothing when triggered — 13.19, 16.64', async () => {
    let runs = 0
    const save = rpc.POST(async () => {
        runs += 1
        return runs
    })
    const feed = rpc(() => {
        runs += 1
        return runs
    })
    const trigger = (): void => {
        save.refresh()
        save.invalidate()
        feed.refresh()
    }
    trigger()
    await inScope(new Request('http://app/a'), async () => {
        trigger()
        await Bun.sleep(0)
        expect(`body runs: ${runs}`).toBe('body runs: 0')
        await save()
    })
    expect(`body runs: ${runs}`).toBe('body runs: 1')
})

// 16.1, 16.6, 16.115 — AN `rpc` OVER A VALUE IS THE SERVER'S ONE VALUE, every request reading what
// another wrote, as a `global` memo served by one is. THE REVERT: drop the `global` default for a value
// in `rpc`; request b reads a value of its own, 0 where 5 is due.
test("an rpc over a value is the server's one value — 16.1, 16.6, 16.115", async () => {
    const count = rpc(0)
    const shared = rpc(memo(() => 0, { global: true }))
    await inScope(new Request('http://app/a'), async () => {
        ;(reachOf(count) as Reactive<number>).set(5)
        ;(reachOf(shared) as Reactive<number>).set(5)
    })
    await inScope(new Request('http://app/b'), async () => {
        expect(await count()).toBe(5)
        expect(await shared()).toBe(5)
    })
})

// 11.38 — COALESCED WITHIN A SCOPE: two reaches of one key in one request share one load, and two
// requests load twice. THE REVERT: the same as above; the second request joins the first one's
// entry and the body runs 1 time where 2 are due.
test('a keyed load coalesces within a request and not across two — 11.38', async () => {
    let loads = 0
    const invoice = keyedValue(async ({ id }: { id: string }) => {
        loads += 1
        return { id }
    })
    for (const path of ['a', 'b'])
        await inScope(new Request(`http://app/${path}`), async () => {
            const first = invoice({ id: '42' })
            expect(invoice({ id: '42' })).toBe(first)
            expect(await first).toEqual({ id: '42' })
        })
    expect(loads).toBe(2)
})

// A request that builds what `setup` builds, then waits at a gate, then does `after` — still inside
// itself, because a continuation carries the request it was awaiting in. A closure called later
// does not, which is why the write is made here rather than handed out.
function held(
    path: string,
    setup: () => void,
    after: () => void,
): { open: () => void; done: Promise<void> } {
    let open = (): void => {}
    const gate = new Promise<void>((release) => {
        open = release
    })
    const done = inScope(new Request(`http://app/${path}`), async () => {
        setup()
        await gate
        after()
    })
    return { open, done }
}

// 11.32 — A BODY RUNS UNDER THE SCOPE IT WAS BUILT IN, not the one that happened to schedule the
// drain. B writes first, so the one drain that reruns both derivations was scheduled from B; A's
// derivation reads the module-level `quantity`, and run under B's scope it reads B's. THE REVERT:
// call `body(cell.args)` directly in `run` rather than through `provider.run`; A's total reads 20
// where 30 is due, with nothing thrown.
test('a body reruns under its own request, whichever request drained it — 11.32', async () => {
    const quantity = reactive(1)
    const totals: Record<string, number> = {}
    const derive = (name: string) => (): void => {
        const total = reactive(() => quantity.get() * 10)
        watch(() => {
            totals[name] = total.get()
        })
    }
    const a = held('a', derive('a'), () => quantity.set(3))
    const b = held('b', derive('b'), () => quantity.set(2))
    expect(totals).toEqual({ a: 10, b: 10 })

    // B's continuation is queued first, so its write is the one that schedules the drain, and A's
    // write lands before the drain runs.
    b.open()
    a.open()
    await Promise.all([a.done, b.done])
    await Bun.sleep(0)
    expect(totals).toEqual({ a: 30, b: 20 })
})

// 11.62, 11.32 — AN EFFECT A LOAD ABORTED RERUNS UNDER ITS OWN REQUEST, whichever request's landing
// drained it. Each request's `watch` reads the module-level `tenant` and then `profile`, a load still
// in flight, so its first run aborts. B lands first and schedules the one drain that reruns both, and
// A's effect run under B's scope reads B's `tenant` and B's `profile` — and SUBSCRIBES to them, so
// B's next write wakes A's watch too. Both forms are gated: the tracked one and the narrowed one,
// whose effect reads untracked but reads through the scope all the same. THE REVERT: call `effect()`
// directly in `watchTracked` rather than through `runInScope`; A's rerun reads `a:b:b` where `a:a:a`
// is due, and B's later write wakes A's watch — 2 runs where 1 is due. The same in `watchOver`: its
// rerun reads `a:b:b`.
test('an effect a load aborted reruns under its own request, whichever request drained it — 11.62', async () => {
    const tenant = reactive('none')
    const opens: Record<string, (answer: string) => void> = {}
    const profile = reactive(
        () =>
            new Promise<string>((open) => {
                opens[new URL(request().url).pathname.slice(1)] = open
            }),
    )
    const seen: string[] = []
    const narrowed: string[] = []
    let finish = (): void => {}
    const finished = new Promise<void>((release) => {
        finish = release
    })
    const serve = (name: string): Promise<void> =>
        inScope(new Request(`http://app/${name}`), async () => {
            tenant.set(name)
            watch(() => {
                const who = tenant.get()
                seen.push(`${name}:${who}:${profile.get()}`)
            })
            watch([profile], () => {
                narrowed.push(`${name}:${tenant.get()}:${profile.get()}`)
            })
            flushSync()
            await finished
            // B's next write reaches B's watches alone.
            if (name === 'b') {
                tenant.set('b2')
                flushSync()
            }
        })
    const a = serve('a')
    const b = serve('b')
    expect(seen).toEqual([])
    expect(narrowed).toEqual([])

    ;(opens.b as (answer: string) => void)('b')
    ;(opens.a as (answer: string) => void)('a')
    await Bun.sleep(0)
    const landed = { seen: [...seen].sort(), narrowed: [...narrowed].sort() }
    const later = { seen: [] as string[], narrowed: [] as string[] }
    seen.length = 0
    narrowed.length = 0
    finish()
    await Promise.all([a, b])
    later.seen = seen
    later.narrowed = narrowed
    expect({ landed, later }).toEqual({
        landed: { seen: ['a:a:a', 'b:b:b'], narrowed: ['a:a:a', 'b:b:b'] },
        later: { seen: ['b:b2:b'], narrowed: [] },
    })
})

// 13.8 — A TAG IS SCOPE-BOUNDED. A refresh by tag inside one request reloads that request's value
// and never another's. THE REVERT: drop the `cell.scope === scope` test in `carrying`; B's body runs
// again for A's refresh — 2 loads where 1 is due.
test('a refresh by tag reaches the request it was made in and no other — 13.8', async () => {
    let loads = 0
    const stock = keyedValue(
        () => {
            loads += 1
            return 3
        },
        { tags: ['stock'] },
    )
    const subscribe = (): void => {
        watch(() => {
            stock().get()
        })
    }
    const a = held('a', subscribe, () => {
        loads = 0
        refresh({ tags: ['stock'] })
        flushSync()
    })
    const b = held('b', subscribe, () => {})
    // One run per request: a keyed value's entry runs where a request reaches it.
    expect(loads).toBe(2)
    b.open()
    await b.done
    a.open()
    await a.done
    expect(loads).toBe(1)
})

// 13.13 — A `global` VALUE IS IN EVERY SCOPE, so a selection made inside a request reaches it — the
// value built at import, and an entry of a `global` keyed value that another request made. THE
// REVERT: drop `|| cell.global` from `carrying`; neither body runs again — 0 loads where 2 are due.
test('a refresh by tag inside a request reaches a global value and its entries — 13.13', () => {
    let loads = 0
    const prices = keyedValue(
        () => {
            loads += 1
            return 3
        },
        { tags: ['prices'], global: true },
    )()
    const price = keyedValue(
        (args: { id: number }) => {
            loads += 1
            return args.id
        },
        { tags: ['prices'], global: true },
    )
    prices.get()
    inScope(new Request('http://app/a'), () => price({ id: 1 }).get())
    loads = 0
    inScope(new Request('http://app/b'), () => refresh({ tags: ['prices'] }))
    prices.get()
    price({ id: 1 }).get()
    expect(loads).toBe(2)
})

// 13.8 — THE BARE SELECTION IS SCOPE-BOUNDED, as a tag is: a bare refresh inside one request reloads
// that request's values and never another's. THE REVERT: drop the `cell.scope === scope` test from
// `inReach`'s bare branch; B's body runs again for A's refresh — 2 loads where 1 is due.
test('a bare refresh reaches the request it was made in and no other — 13.8', async () => {
    let loads = 0
    const stock = reactive(async () => {
        loads += 1
        return 3
    })
    // SUBSCRIBED ONCE LANDED: a watch that reads a load still out aborts and is rerun by the drain,
    // under whichever request's continuation ran it rather than its own.
    const reach = (): void => {
        stock.peek()
    }
    const subscribe = (): void => {
        watch(() => {
            stock.get()
        })
    }
    const a = held('a', reach, () => {
        subscribe()
        loads = 0
        refresh()
        flushSync()
    })
    const b = held('b', reach, subscribe)
    expect(loads).toBe(3)
    await Bun.sleep(0)
    b.open()
    await b.done
    a.open()
    await a.done
    expect(loads).toBe(1)
})

// 13.10 — ON A SERVER A BARE `invalidate()` AND A BARE `refresh()` EACH REACH EVERY `global` VALUE IN
// THE PROCESS: the one built at import and the entry of a `global` keyed value another request made,
// from inside a request and from outside every one. Nothing subscribes, so the refresh marks (13.7)
// and each read after it is the load — a `peek`, which pulls as a read does and throws nothing while
// the load is out. THE REVERT: drop `|| cell.global` from `inReach`'s bare branch;
// inside request B neither is reached — 0 loads where 2 are due.
test('a bare invalidate and a bare refresh reach every global load in the process — 13.10', () => {
    let loads = 0
    const rates = keyedValue(
        async () => {
            loads += 1
            return 3
        },
        { global: true },
    )()
    const rate = keyedValue(
        async (args: { id: number }) => {
            loads += 1
            return args.id
        },
        { global: true },
    )
    rates.peek()
    inScope(new Request('http://app/a'), () => rate({ id: 1 }).peek())
    loads = 0
    inScope(new Request('http://app/b'), () => invalidate())
    expect(`loads before a read: ${loads}`).toBe('loads before a read: 0')
    rates.peek()
    rate({ id: 1 }).peek()
    expect(`loads after an invalidate inside a request: ${loads}`).toBe(
        'loads after an invalidate inside a request: 2',
    )
    loads = 0
    refresh()
    rates.peek()
    rate({ id: 1 }).peek()
    expect(`loads after a refresh outside every request: ${loads}`).toBe(
        'loads after a refresh outside every request: 2',
    )
})

// 11.34 — `global` IS ONE VALUE FOR THE PROCESS. THE REVERT: drop the `global` test from
// `outsideScope`; the second request reads 0 where the first wrote 7.
test('a global value is shared by every request — 11.34', async () => {
    const hits = memo(() => 0, { global: true })
    await inScope(new Request('http://app/a'), () => hits.set(7))
    await inScope(new Request('http://app/b'), async () => {
        expect(await hits()).toBe(7)
    })
})

// 22.1 — THE AMBIENTS THROW OUTSIDE A REQUEST, and 42.8's scope made without one is outside one.
// Inside, the request survives an `await`, which is the whole reason the scope is carried rather
// than set and cleared.
test('request and response read the request being served, and throw outside one — 22.1', async () => {
    expect(() => request()).toThrow(/RULEBOOK 22\.1/)
    expect(() => response()).toThrow(/RULEBOOK 22\.1/)
    inScope(undefined, () => {
        expect(() => request()).toThrow(/RULEBOOK 22\.1/)
    })
    const url = await inScope(new Request('http://app/invoices'), async () => {
        await Bun.sleep(0)
        response().status = 201
        expect(response().status).toBe(201)
        return request().url
    })
    expect(url).toBe('http://app/invoices')
})

// 11.26, 11.67 — A HANDLER WITH RUNGS KEYS ITS VALUE BY THE ARGS AS SENT, and its body gets what the
// gate made of them, as one with no rungs does. THE REVERT: reach the value with `ctx.args()` at
// the onion's center; the two spellings land on 1 entry rather than 2.
test('a handler with rungs keys its value by the args as sent — 11.26, 11.67', async () => {
    const seen: string[] = []
    const invoice = keyedValue(
        (args: { id: string }) => {
            seen.push(args.id)
            return args.id
        },
        {
            args: (given: unknown) => ({
                id: (given as { id: string }).id.toLowerCase(),
            }),
        },
    )
    const getInvoice = rpc(
        invoice as unknown as (args: { id: string }) => { id: string },
        { middleware: [async (next) => next()] },
    )
    const entries = await inScope(new Request('http://app/'), async () => {
        await getInvoice({ id: 'ABC' })
        await getInvoice({ id: 'abc' })
        return invoice.entries.size
    })
    expect(`entries: ${entries}`).toBe('entries: 2')
    expect(seen).toEqual(['abc', 'abc'])
})

// 16.121 — A RUNG THAT NEVER READS `ctx.request` RUNS IN A SCOPE MADE WITHOUT ONE, as `App.run`
// makes it (42.8), and one that reads it is refused there by 22.1. THE REVERT: read the request
// into the context as the call builds it, in `contextOf`; the first call throws 22.1's "request()
// was called outside a request" rather than answering 'answered'.
test('a rung that never reads the request runs where there is none — 16.121', async () => {
    const answered = rpc(() => 'answered', {
        middleware: [async (next) => next()],
    })
    const reading = rpc(() => 'answered', {
        middleware: [
            async (next, ctx) => {
                ctx.request
                return next()
            },
        ],
    })
    const results = await inScope(undefined, async () => [
        await answered().catch((error: Error) => error.message),
        await reading().catch((error: Error) => error.message),
    ])
    expect(results[0]).toBe('answered')
    expect(results[1]).toContain('RULEBOOK 22.1')
})

// 16.18, 16.19 — `ctx.args()` ASKED AGAIN AFTER A REFUSAL IS REFUSED AGAIN, not handed nothing. A rung
// may catch the refusal and ask a second time, and the answer kept for later asks is only one the
// gate accepted. THE REVERT: mark the ask asked before validating, in `argsOnce`; the second ask
// hands back `undefined` rather than throwing — 1 refusal where 2 are due. And the value is built
// outside every request, so it is `scoped`'s keyed face that carries the gate: dropped there, 0.
test('a rung that caught the args refusal and asks again is refused again — 16.18, 16.19', async () => {
    const refusals: string[] = []
    const invoice = keyedValue((args: { id: string }) => args.id, {
        args: (given: unknown) => {
            if (typeof (given as { id: unknown }).id !== 'string')
                throw new Error('id is text')
            return given as { id: string }
        },
    })
    const getInvoice = rpc(
        invoice as unknown as (args: { id: string }) => { id: string },
        {
            middleware: [
                async (next, ctx) => {
                    for (let ask = 0; ask < 2; ask += 1)
                        try {
                            ctx.args()
                        } catch (refusal) {
                            refusals.push((refusal as { name: string }).name)
                        }
                    return next()
                },
            ],
        },
    )
    await inScope(new Request('http://app/'), async () => {
        await getInvoice({ id: 7 } as never).catch(() => {})
    })
    expect(refusals).toEqual(['ValidationError', 'ValidationError'])
})

// 16.11, 16.16 — A NO-ARGUMENT MUTATION BEHIND RUNGS STARTS ITS BODY ONLY WHEN THE RUNGS LET IT
// THROUGH. A rung that refuses short-circuits, and the body never runs. THE REVERT: drop the
// handler's own spent answer in `call` rather than in the onion's center; reading its cell builds
// the request's instance, which starts the body (1.7) ahead of every rung — for a plain and a
// streamed body alike, 1 run where 0 is due.
for (const shape of ['plain', 'streamed'] as const)
    test(`a refusing rung keeps a no-argument ${shape} mutation's body from starting — 16.11, 16.16`, async () => {
        const order: string[] = []
        const body =
            shape === 'plain'
                ? async () => {
                      order.push('body')
                      return 'swept'
                  }
                : async function* () {
                      order.push('body')
                      yield 'swept'
                  }
        const sweep = rpc.POST(body as () => Promise<string>, {
            middleware: [
                async () => {
                    order.push('rung')
                    return 'refused'
                },
            ],
        })
        await inScope(new Request('http://app/', { method: 'POST' }), () =>
            sweep(),
        )
        expect(order).toEqual(['rung'])
    })

// 16.7, 16.11 — AND EACH CALL THE RUNGS LET THROUGH IS A WRITE, twice in one request as anywhere.
// THE REVERT: leave the handler's own spent answer undropped inside the onion; the second call
// joins the first answer — 1 body run where 2 are due.
for (const shape of ['plain', 'streamed'] as const)
    test(`a no-argument ${shape} mutation behind rungs writes on every call in one request — 16.7, 16.11`, async () => {
        const order: string[] = []
        const body =
            shape === 'plain'
                ? async () => {
                      order.push('body')
                      return 'swept'
                  }
                : async function* () {
                      order.push('body')
                      yield 'swept'
                  }
        const sweep = rpc.POST(body as () => Promise<string>, {
            middleware: [
                async (next) => {
                    order.push('rung')
                    return next()
                },
            ],
        })
        await inScope(
            new Request('http://app/', { method: 'POST' }),
            async () => {
                // The value a call reaches settles when the stream ends, where the stream itself
                // would need draining.
                await reachOf(sweep)
                await reachOf(sweep)
            },
        )
        expect(order).toEqual(['rung', 'body', 'rung', 'body'])
    })
