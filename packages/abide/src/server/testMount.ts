// 38.119 — `mount` from `@abide/abide/test`: a component an app's test imported and bound, rendered
// into the document's body as the server writes it and hydrated there by its browser module — the
// same two halves a page load runs, in one process, so a test can click it and read the work.
//
// AFTER WHAT THE BODY HOLDS, not over it: two components a test mounts together — a toast and the
// list that shows it — each keep the markup their watches write to, and each one's stop takes away
// what it added.
//
// 38.211 — AT THE DOCUMENT'S ADDRESS, as a page load is: `route` arrives at it for the server pass
// with the fragment a server never receives taken off, and again whole for the hydration. Where
// the document has no router, the mount installs one for as long as any mount stands — written to
// `history`, so where a component navigated is `location`, `history.state` and `route`, read after
// the navigation, and no spy records it a second time.
//
// 38.215 — AND IT HEARS WHAT A PAGE HEARS: a trigger the server makes inside a request or an
// `App.run` reaches a page's copies through its followers (7.10, 13.15), and a mounted component's
// copies are the process's own, outside every scope, which that trigger never reaches in place. So
// while any mount stands it follows as a page does, the trigger replayed outside every scope.

import { CURRENT_ROUTER, type Navigable } from '#shared/CURRENT_ROUTER.ts'
import { beginHydration, endHydration } from '#shared/hydrating.ts'
import { startMadeIds } from '#shared/madeId.ts'
import { matchOf, type Params, partsOf } from '#shared/matchRoute.ts'
import {
    flushSync,
    invalidateOver,
    refreshOver,
} from '#shared/reactive/Reactive.ts'
import { currentScope, runInScope } from '#shared/reactive/scoping.ts'
import { arrive } from '#shared/route.ts'
import { parseRoutePattern } from '#shared/routePattern.ts'
import { RPC_SERVER } from '#shared/RPC_SERVER.ts'
import { paintedCallsLanded } from '#shared/takeEarlyCall.ts'

import { MOUNTABLE } from './MOUNTABLE.ts'
import { type Component, render } from './render.ts'

type Mountable = {
    accessors: Record<string, () => unknown>
    client: () => Promise<{
        default: (
            region: unknown,
            props: Record<string, () => unknown>,
        ) => { stop(): void } | undefined
    }>
    /** 38.211 — the route of a page, or `null` for any other component. */
    route: string | null
}

/** A mounted component: `stop` ends every watch its hydration opened, and removes its markup. */
export type Mounted = { stop(): void; [Symbol.dispose](): void }

/**
 * Renders `component` at the end of `document.body` and hydrates it there, with every effect its
 * mount woke already run.
 */
export async function mount(component: Component): Promise<Mounted> {
    const mountable = (component as Record<symbol, Mountable | undefined>)[
        MOUNTABLE
    ]
    if (mountable === undefined)
        throw new Error(
            'abide: mount takes a component a test imported from a `.abide` and bound — `mount(Counter({ start: 2 }))`. RULEBOOK 38.119.',
        )
    if (typeof document === 'undefined')
        throw new Error(
            'abide: mount renders into a DOM, and this process has none. Preload `@abide/harness/preload` ahead of `@abide/abide/test` in bunfig.toml. RULEBOOK 38.119.',
        )
    // The router stands for the server pass too.
    stand()
    try {
        return await mounted(component, mountable)
    } catch (thrown) {
        leave()
        throw thrown
    }
}

async function mounted(
    component: Component,
    mountable: Mountable,
): Promise<Mounted> {
    standingRoute = mountable.route ?? undefined
    // 23.29 — a server's own index, at the address a request would have carried.
    const served = new URL(location.href)
    served.hash = ''
    arrive(served.href, nameOf(served.pathname), paramsOf(served.pathname), 0)
    // 12.5 — what the server pass opened stops once its document is written, as any render's does;
    // 12.19 — its components' watches it never ran, and the hydration runs them.
    const html = new TextDecoder().decode(await render(component))
    // After the `<body …>` open tag, whatever attributes the component wrote onto it (35.15).
    const markup = document.createElement('template')
    markup.innerHTML = html.slice(
        html.indexOf('>', html.indexOf('<body')) + 1,
        html.indexOf('</body>'),
    )
    const added = [...markup.content.childNodes]
    document.body.append(markup.content)
    // 41.25, 41.32 — HYDRATED AS `Router.hydrate` HYDRATES A PAGE: the calls the server pass saw
    // settled are waited for, and `media`, `online` and the zone answer as the server did until the
    // hydration is done, so a block picks the arm the server painted.
    const landing = paintedCallsLanded()
    beginHydration()
    let region: ReturnType<typeof import('#ui/regions.ts').pageRegion>
    let scope: { stop(): void } | undefined
    let removeUntil: typeof import('#ui/regions.ts').removeUntil
    try {
        // LOADED HERE, not at the top: the preload this module is part of runs in processes with no DOM.
        const [{ default: hydrate }, regions] = await Promise.all([
            mountable.client(),
            import('#ui/regions.ts'),
        ])
        if (landing !== undefined) await landing
        removeUntil = regions.removeUntil
        region = regions.pageRegion(document.body, added[0] ?? null)
        arrived()
        // 41.36 — the ids its parts make counted as its render counted them.
        startMadeIds()
        scope = hydrate(region, mountable.accessors)
    } finally {
        endHydration()
    }
    flushSync()
    let stopped = false
    const stop = (): void => {
        if (stopped) return
        stopped = true
        scope?.stop()
        leave()
        // What hydration put between the anchors is not what was added, so the region goes by them.
        removeUntil(region.open, region.close.nextSibling)
        for (const node of added) node.parentNode?.removeChild(node)
    }
    return { stop, [Symbol.dispose]: stop }
}

/**
 * The entry `history.state` holds — the client router's shape, so `route.index` reads the same
 * under a mount as under it (23.28).
 */
type Entry = { index: number; scroll: null }

function indexOfEntry(): number {
    const state = history.state as Partial<Entry> | null
    return typeof state?.index === 'number' ? state.index : 0
}

// 38.211 — the route of the page mounted last, which the address is resolved against.
let standingRoute: string | undefined

/**
 * The resolution path: the page's route, or the address itself for a component — no route table
 * is read, and a static route's literal is its pathname.
 */
function nameOf(pathname: string): string {
    return standingRoute ?? pathname
}

/** What the page's route matches in `pathname`: nothing for a component, or an address it misses. */
function paramsOf(pathname: string): Params {
    if (standingRoute === undefined) return {}
    const parts = partsOf(pathname)
    return (parts && matchOf(parseRoutePattern(standingRoute), parts)) ?? {}
}

/**
 * `route` at the document's address, its effects left to the end of the turn as the client router
 * leaves them: a flush here served every read after a navigation drained, and a read the browser
 * makes before the drain passed under `mount` and failed in the page.
 */
function arrived(): void {
    const pathname = location.pathname
    arrive(location.href, nameOf(pathname), paramsOf(pathname), indexOfEntry())
}

// Every `step` waiting on the next `popstate`, settled together as the client router's are (30.38).
const STEPPING: (() => void)[] = []

function popped(): void {
    arrived()
    for (const settle of STEPPING.splice(0)) settle()
}

const MOUNT_ROUTER: Navigable = {
    go(to, options) {
        const target = new URL(to, location.href)
        const full = `${target.pathname}${target.search}${target.hash}`
        const index = indexOfEntry()
        if (options.replace === true)
            history.replaceState(
                { index, scroll: null } satisfies Entry,
                '',
                full,
            )
        else
            history.pushState(
                { index: index + 1, scroll: null } satisfies Entry,
                '',
                full,
            )
        arrived()
        return Promise.resolve()
    },
    step(by) {
        // 30.39 — a step of none is over before it starts.
        if (by === 0) return Promise.resolve()
        return new Promise((settle) => {
            STEPPING.push(settle)
            history.go(by)
        })
    },
}

// Set while a trigger is replayed: the `Rpc`'s own member reaches every follower again, this one too.
// And one made outside every scope already reached the mount's copies in place, so it is not replayed.
let replaying = false

type Follower =
    typeof RPC_SERVER.following extends Set<infer Each> ? Each : never

const MOUNT_FOLLOWER: Follower = {
    broadcast(rpc, member, pattern) {
        if (replaying || currentScope() === undefined) return
        replaying = true
        try {
            runInScope(
                undefined,
                () =>
                    (rpc as Record<typeof member, (pattern: unknown) => void>)[
                        member
                    ](pattern),
                undefined,
            )
        } finally {
            replaying = false
        }
    },
    sweep(member, tags) {
        if (currentScope() === undefined) return
        runInScope(
            undefined,
            member === 'refresh' ? refreshOver : invalidateOver,
            tags,
        )
    },
    served() {},
}

// How many mounts stand: the first installs `MOUNT_ROUTER` where the document has no router, and
// follows as a page does; the last one's stop removes both.
let standing = 0
let routerInstalled = false

function stand(): void {
    standing += 1
    if (standing > 1) return
    RPC_SERVER.following.add(MOUNT_FOLLOWER)
    routerInstalled = CURRENT_ROUTER.current === null
    if (!routerInstalled) return
    CURRENT_ROUTER.current = MOUNT_ROUTER
    addEventListener('popstate', popped)
}

function leave(): void {
    standing -= 1
    if (standing > 0) return
    RPC_SERVER.following.delete(MOUNT_FOLLOWER)
    if (!routerInstalled) return
    routerInstalled = false
    removeEventListener('popstate', popped)
    if (CURRENT_ROUTER.current === MOUNT_ROUTER) CURRENT_ROUTER.current = null
}
