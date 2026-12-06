// 35.4 and 35.5 — `render` takes a component already bound to its props and produces the document's
// bytes.

/// <reference path="./componentModules.d.ts" />

import { regionMarkup } from '#shared/anchorMarkup.ts'
import { headKeyOf } from '#shared/headKeyOf.ts'
import { isThenable } from '#shared/reactive/isThenable.ts'
import { runInScope } from '#shared/reactive/scoping.ts'
import type { ShareScope } from '#shared/reactive/share.ts'
import { renderingComponent } from '#shared/reactive/watch.ts'
import { setUpLevels } from '#shared/setUpLevels.ts'

import { buildDeferred } from './deferredBuilds.ts'
import { buildFiledLoads } from './filedLoads.ts'
import { SCROLL_RUNNER } from './PageRender.ts'
import { currentRequestScope, inReleasedRender } from './requestScope.ts'

/**
 * A compiled component, opaque to an app.
 *
 * REGISTRY declares `Component` opaque. What a compiled component IS on the server is a function
 * taking its props as accessors (33.4) and answering a `Rendered` — and, for a page or a layout,
 * the share scope its setup ran in. The cast to that lives at each call site here and in
 * `renderComponent`, rather than in the type an app reads.
 * The emptiness IS the surface — a component is opaque to an app — so narrowing it here to
 * satisfy the linter would put the code and the registry row out of step, which is the drift
 * the documents exist to stop.
 */
export interface Component {}

/**
 * 35.6 — THE DOCUMENT EVERY RENDER WRITES INTO: an encoding and a viewport, each keyed, so the
 * component's own replace them (35.15), and nothing else — what a document carries beyond that is
 * the component's to write.
 */
export const DEFAULT_DOCUMENT =
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body></body></html>'

const ENCODER = new TextEncoder()

/**
 * What a compiled component answers: its head and its body markup, and the document's `<html>`
 * and `<body>` it writes, rendered empty (35.15), or `undefined`.
 */
export type Rendered = {
    head: string
    body: string
    document: { html: string; body: string } | undefined
}

/**
 * The page inside its layouts, every level set up first and then built.
 *
 * 35.1 — THE PAGE, INSIDE ITS LAYOUTS, outermost first. A layout renders its child through a
 * slot (32.18), so the composition is the same `children` thunk a caller writing markup between
 * two tags hands over — there is no layout API and no second kind of component, which is what
 * the documentation says a layout is and what this is. The chain's order, share scopes and props
 * shape are `setUpLevels`', which the client `Router` composes through too.
 *
 * THE HEADS COME UP WITH THE BODY. A layout's own contributions are in the record it answers;
 * what the page under it contributed is pushed as the thunk runs, so the document carries both
 * and the order is the tree's (39.5).
 *
 * 41.19 — THE TURN IS LET RUN BETWEEN SETUP AND BUILD, so a call the setup started that answers
 * without waiting on anything — a value already held, a handler that only awaits what it has — is
 * painted rather than left for the browser to fill. A compiled page or layout answers `head` and
 * `body` lazily and says which share scope its setup ran in (`scope`), and a level's `children`
 * reads a level that is already set up.
 */
export async function composePage(
    layouts: Component[],
    page: Component,
    props: Record<string, () => unknown>,
): Promise<Rendered> {
    const heads: string[] = []
    const levels: (Rendered & { scope: ShareScope | null })[] = []
    buildFiledLoads()
    setUpLevels(0, layouts.length + 1, undefined, props, (at, levelProps) => {
        if (at < layouts.length)
            levelProps.children = (): string => {
                const below = levels[at + 1] as Rendered
                // THE SLOT IS TAKEN BEFORE THE HEAD IS READ: reading it builds the level, which
                // pushes the heads deeper still, and the tree's order is what the merge keys on.
                const slot = heads.push('') - 1
                heads[slot] = below.head
                return below.body
            }
        const level = setUpComponent(
            (layouts[at] ?? page) as (
                props: Record<string, (() => unknown) | undefined>,
            ) => Rendered & { scope: ShareScope | null },
            levelProps,
        )
        levels.push(level)
        return level.scope
    })
    await new Promise((settled) => setImmediate(settled))
    const outermost = levels[0] as Rendered
    const built = await buildDeferred(
        currentRequestScope()?.page?.calls ?? [],
        () => {
            // THE OUTERMOST HEAD FIRST: reading it builds the chain, which is what pushes the heads
            // below. Written end to end rather than merged: `render` merges it with the shell's in one
            // pass (39.4).
            const head = outermost.head
            return { head: head + heads.join(''), body: outermost.body }
        },
    )
    return {
        head: built.head,
        body: built.body,
        // 35.15 — the document's, which only the root layout writes, and it is outermost.
        document: outermost.document,
    }
}

/**
 * Calls a component a server is rendering — its setup, and its build where that is not deferred.
 *
 * 12.19 — every call a server's render makes of one goes through here (`renderComponent`, a page's
 * levels, a bound component `render` is handed), so the watches its setup opens run nothing.
 */
export function setUpComponent<Given, Result>(
    component: (given: Given) => Result,
    given: Given,
): Result {
    const outer = renderingComponent(true)
    try {
        return component(given)
    } finally {
        renderingComponent(outer)
    }
}

/**
 * The document's opening up to its head's end, with the page's head and early-call script after
 * the shell's, and every keyed head element but the LAST for its key dropped.
 *
 * 39.4, 39.11 — THE DEEPEST CONTRIBUTOR WINS, and the markup is in tree order — the shell's head
 * (its outermost contributor), then each level's, outermost first — so the deepest is the last.
 * Written end to end instead, a shell's or a layout's `<title>` stands ahead of its page's and a
 * browser reads the first. The compiler merges within a file (39.12) and `reconcileHead` across a
 * navigation; this is the same grammar across the contributors of one render.
 *
 * TOP LEVEL OF THE HEAD ONLY, as `reconcileHead` keys the head's children and nothing inside them.
 * The attribute is the one WRITTEN rather than decoded — a shell's escaping and the compiler's
 * agree on every key a shell and a page would plausibly share.
 *
 * THE COMMON SHAPE READS THE LEVELS' MARKUP ALONE: a page keys a `<title>` the shell does not, so
 * nothing of the shell's is dropped and its own merge, taken once per shell, is the whole of it.
 * The early-call script is `<script>`s, which key nothing. Rewriting the whole opening instead
 * was ~4 µs of a ~6 µs render, in-process under JSC.
 */
function mergeHead(
    document: string,
    headAt: number,
    early: string,
    head: string,
): string {
    const shell = shellHeadOf(document, headAt)
    if (!MAY_HOLD_A_KEY.test(head)) return shell.merged + early + head
    const own = keyCounts(head)
    let clashes = false
    for (const [key, count] of own) {
        const shells = shell.keys.get(key)
        if (count > 1 || shells !== undefined) {
            clashes = true
            own.set(key, count + (shells ?? 0))
        }
    }
    if (!clashes) return shell.merged + early + head
    // Every key's count over the whole opening is the shell's and the levels', summed.
    for (const [key, count] of shell.keys)
        if (!own.has(key)) own.set(key, count)
    return dropShadowed(`${document.slice(0, headAt)}${early}${head}`, own)
}

// A tag `headKeyOf` can key, in any case: markup matching nothing here keys nothing.
const MAY_HOLD_A_KEY = /<(?:title|base|meta|link)[\s/>]/i

// ONE ENTRY PER SHELL, each built once: a route's document (its own modulepreloads), the error
// document, the default and the launcher's. Every shell `renderDocument` is handed is made at boot or
// is a constant, so the map holds as many as the app has routes, and a page alternating between two
// routes reads both from here.
type ShellHead = {
    keys: Map<string, number>
    merged: string
}
const SHELLS = new Map<string, ShellHead>()

function shellHeadOf(document: string, headAt: number): ShellHead {
    let shell = SHELLS.get(document)
    if (shell === undefined) {
        const opening = document.slice(0, headAt)
        const keys = keyCounts(opening)
        shell = { keys, merged: mergeKeyed(opening, keys) }
        SHELLS.set(document, shell)
    }
    return shell
}

/** How many times each key stands at the top of `markup`'s head. */
function keyCounts(markup: string): Map<string, number> {
    const counts = new Map<string, number>()
    dropAtHeadTop(markup, (key) => {
        if (key !== undefined) counts.set(key, (counts.get(key) ?? 0) + 1)
        return false
    })
    return counts
}

/** `markup` with every keyed element at the top of its head but the last for its key dropped. */
function mergeKeyed(markup: string, total: Map<string, number>): string {
    for (const count of total.values())
        if (count > 1) return dropShadowed(markup, total)
    return markup
}

/** `markup` with each key's elements at the top of its head dropped but the last of `total`. */
function dropShadowed(markup: string, total: Map<string, number>): string {
    const passed = new Map<string, number>()
    return dropAtHeadTop(markup, (key) => {
        if (key === undefined) return false
        const at = (passed.get(key) ?? 0) + 1
        passed.set(key, at)
        return at < (total.get(key) as number)
    })
}

/**
 * `markup` with each element at the top of the head removed where `drop` answers true for its
 * key — `undefined` for an element with none.
 *
 * `<html>` and `<head>` are the shell's frame and open no depth. A keyed element never holds an
 * element (a `<title>` holds text), so a dropped one takes no depth with it.
 */
function dropAtHeadTop(
    markup: string,
    drop: (key: string | undefined) => boolean,
): string {
    let depth = 0
    return new HTMLRewriter()
        .on('*', {
            element(element) {
                const tag = element.tagName
                if (tag === 'html' || tag === 'head') return
                if (
                    depth === 0 &&
                    drop(headKeyOf(tag, (name) => element.getAttribute(name)))
                ) {
                    element.remove()
                    return
                }
                if (element.canHaveContent && !element.selfClosing) {
                    depth += 1
                    element.onEndTag(() => {
                        depth -= 1
                    })
                }
            },
        })
        .transform(markup)
}

/**
 * A page or error page bound to its props: imports it and its layouts, then composes them.
 *
 * THE IMPORTS ARE THE COMPONENT'S, so a page nobody asks for is never loaded, and the first
 * request for one after boot pays its import before the document goes out (41.1).
 *
 * THE PAGE AND ITS CHAIN, IN ONE ROUND OF WAITING. A nested `Promise.all` rather than one
 * flat array with the page spliced onto the head: the two settle together either way, and the
 * flat form's element type is the union of the two, so reading a head and a tail back off it
 * took an `as` per read. This is the same concurrency with the types carrying it.
 *
 * STARTED WHEN `render` ASKS, not here. The page is bound before the `HEAD` answer returns, and
 * started here that answer would import the page for a body nobody is sent — and a failed import
 * would reject with nothing awaiting it, where `render`'s is awaited inside the `try` that turns
 * it into a status.
 *
 * 35.3 — BOUND HERE, because `render` takes a component that already has its props. An error page
 * is bound the same way, with the failure where a page has its params.
 */
export function boundPage(
    page: PageModules,
    props: Record<string, () => unknown>,
): () => Promise<unknown> {
    return async () => {
        const [loadedPage, loadedLayouts] = await runInScope(
            undefined,
            loadedModules,
            page,
        )
        const layouts: Component[] = []
        for (const module of loadedLayouts) layouts.push(module.default)
        return composePage(layouts, loadedPage.default, props)
    }
}

type PageModules = {
    load: () => Promise<{ default: Component }>
    layouts: (() => Promise<{ default: Component }>)[]
}

/**
 * A page's module and its layouts', imported OUTSIDE EVERY REQUEST — 11.66. A module is evaluated in
 * the async context its `import()` was called from, so the first request to reach a page evaluated
 * it, and every module it imports, inside that request's scope: a module's `reactive` saw a scope at
 * construction, was built as that request's own rather than as a forwarder (`scoped.ts`), and every
 * later request read what the first one left.
 */
function loadedModules(
    page: PageModules,
): Promise<[{ default: Component }, { default: Component }[]]> {
    return Promise.all([
        page.load(),
        Promise.all(page.layouts.map((layout) => layout())),
    ])
}

/**
 * The document's bytes: `component` rendered into abide's own document (35.6).
 *
 * 35.4, 35.5 — the component is already bound to its props.
 */
export function render(component: Component): Promise<Uint8Array<ArrayBuffer>> {
    return renderDocument(component, DEFAULT_DOCUMENT)
}

/**
 * `render` into `given`: abide's own document with what the server adds to it — a page's client
 * tags, the launcher page's stylesheet. NOT PUBLIC SURFACE — `server/index.ts` exports `render`.
 */
export function renderDocument(
    component: Component,
    given: string,
): Promise<Uint8Array<ArrayBuffer>> {
    // 22.11 — a server's render whether or not a request is being served; 12.5 — and torn down once
    // written where no request is.
    return inReleasedRender(() => documentOf(component, given))
}

async function documentOf(
    component: Component,
    given: string,
): Promise<Uint8Array<ArrayBuffer>> {
    // TWO INSERTION POINTS, CLAMPED AND ORDERED. `</head>` and `</body>` are both OPTIONAL end
    // tags, so a valid shell can carry neither: an absent anchor means "the end of the document",
    // and the clamp is what keeps the head ahead of the body whatever order the shell wrote them in.
    // 41.1 — NOTHING GOES OUT UNTIL THE PAGE IS BUILT. The status line goes out with the first byte,
    // and a page reading a record that is not there is a 404 only while no byte has: so the page and
    // its layouts are set up (41.19) and built before the shell's head is sent, and a refusal or a
    // throw on the way is the caller's to answer at its own status (35.2) rather than a 200 cut short.
    // What waits is the import on a page's first request and its setup and build after that; a
    // value still in flight is a sink as before (41.4), and costs the wait nothing.
    //
    // 34.3 — SETUP IS SYNCHRONOUS, so a bare component answers its record outright, and the guard
    // spends no microtask turn on it. A caller with something to wait on first — `answerRequest`
    // importing the page and its chain — hands over a component whose record is a promise.
    const answered = setUpComponent(
        component as (given: undefined) => Rendered | PromiseLike<Rendered>,
        undefined,
    )
    const rendered = isThenable(answered) ? await answered : answered
    const head = rendered.head
    const body = rendered.body
    const bodyAt = bodyAnchor(given)
    const headAt = headAnchor(given)
    // 41.20 — THE PAGE'S CALLS LEAVE AHEAD OF ITS MARKUP. Setup has run, so every call the page
    // makes is known, and a script in the head starts each one as the request the browser's own
    // `Rpc` would make — while the rest of the document and the bundle are still on their way.
    const early = currentRequestScope()?.page?.earlyCallScript() ?? ''
    // 30.30 — AND A PAGE'S SCROLL IS PUT BACK RIGHT AFTER ITS MARKUP, as the browser parses it.
    const scroll =
        currentRequestScope()?.page === undefined
            ? ''
            : `<script>${SCROLL_RUNNER}</script>`
    // 39.4 — THE SHELL IS THE OUTERMOST CONTRIBUTOR, so its head is merged with the page's in the
    // one pass that merges the levels'.
    //
    // 41.9 — THE PAGE IS A REGION LIKE ANY OTHER, and written between the same pair
    // `renderComponent` writes a child between. A router swaps what stands between them, and with
    // the pair on the wire the client finds the page rather than guessing where it ends among
    // whatever else the shell put in the body.
    let opening = mergeHead(given, headAt, early, head)
    let between = given.slice(headAt, bodyAt)
    // 35.15 — the root layout's `<html>` and `<body>` attributes, on the document's own two. PAST THE
    // MERGE: `SHELLS` keeps one entry per shell, and a shell carrying a value the page rendered would
    // be a new one each time the value is.
    if (rendered.document !== undefined) {
        opening = withAttributes(opening, 'html', rendered.document.html)
        between = withAttributes(between, 'body', rendered.document.body)
    }
    return ENCODER.encode(
        `${opening}${between}${regionMarkup(body)}${scroll}${given.slice(bodyAt)}`,
    )
}

/** Where the body's content ends, which is where a page's markup goes. */
function bodyAnchor(document: string): number {
    const found = document.lastIndexOf('</body>')
    return found === -1 ? document.length : found
}

/**
 * The shell with `tags` at the head anchor `render` uses.
 *
 * So a shell with no `</head>` puts them where its head content goes rather than inside the body.
 * NOT PUBLIC SURFACE: `server/index.ts` does not re-export it. A shell has to carry the client
 * entry's script tag (38.22), and putting that anywhere but the head `render` finds is the same
 * clamped-and-ordered question over again.
 */
export function intoHead(shell: string, tags: string): string {
    const at = headAnchor(shell)
    return shell.slice(0, at) + tags + shell.slice(at)
}

/** Where a shell's head ends, clamped ahead of its body. */
function headAnchor(document: string): number {
    const bodyAt = bodyAnchor(document)
    // THE OPENING `<body` IS THE FALLBACK, not the body anchor. Collapsed onto `bodyAt`, a shell
    // with no `</head>` put the page's `<title>`, `<meta>` and stylesheet links after the mount
    // point and inside `<body>` — still rendered, in the one place a document says they are not
    // head content.
    const headClose = document.lastIndexOf('</head>')
    const found = headClose === -1 ? bodyOpen(document) : headClose
    return found === -1 || found > bodyAt ? bodyAt : found
}

/**
 * Where `<body` opens, or -1.
 *
 * Matched on the tag name rather than on `<body>` so an attribute on it — `<body class="…">`,
 * which a shell usually has — is still found. Case-insensitive without lowercasing a copy of the
 * whole shell.
 */
function bodyOpen(document: string): number {
    return document.search(/<body(?=[\s>]|$)/i)
}

/**
 * `document` with the attributes `written` carries — an `<html …></html>` or a `<body …></body>`,
 * rendered empty — written onto its first `tag`.
 *
 * 35.15, 35.17 — RENDERED AS ANY ELEMENT IS, so an attribute is escaped, absent or live exactly as
 * one on a `<div>` is, and lifted off the rendered pair by its fixed frame rather than parsed.
 */
function withAttributes(
    document: string,
    tag: 'html' | 'body',
    written: string,
): string {
    const attributes = written.slice(`<${tag}`.length, -`></${tag}>`.length)
    const at = document.search(OPENING_TAG[tag])
    if (at === -1) return document
    const end = at + 1 + tag.length
    return `${document.slice(0, end)}${attributes}${document.slice(end)}`
}

const OPENING_TAG = { html: /<html(?=[\s>])/i, body: /<body(?=[\s>])/i }
