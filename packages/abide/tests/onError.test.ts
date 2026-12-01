// 37.16, 37.17, 37.18 — the browser's `onError`, in a mounted page: which hooks hear a failure
// nothing caught, in what order, and how many times. Each hook records what it was handed, so the
// contract — once, nearest first, while its component stands — is a list compared whole.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { handOnError, onError as onServerError } from '#server/hooks.ts'
import { flushSync, reactive } from '#shared'
import { onError } from '#shared/onError.ts'
import { UNEXPECTED } from '#shared/UNEXPECTED.ts'

import { removeTemporaryModules } from './temporaryModule.ts'
import { closeTyped, renderPage } from './typed.ts'

afterAll(closeTyped)
afterAll(removeTemporaryModules)

// What the page reads, made here so the test writes it: a name the page binds would be lowered to
// its value (31.1) on its way out to the test.
const STATE = {
    shown: reactive(true),
    fail: reactive(false),
    heard: [] as string[],
    mounting: false,
}

type Shared = { errorState: typeof STATE }

const PAGE = `<script>
import { onError, watch } from '@abide/abide'
import Inner from './Inner.abide'

const state = (globalThis as unknown as { errorState: { shown: { get(): boolean }; fail: { get(): boolean }; heard: string[]; mounting: boolean } }).errorState
// The server's render of this setup shares state with the mount, and its watch would throw too.
const mounted = state.mounting
onError((error) => state.heard.push(\`outer:\${(error as Error).message}\`))
watch(() => {
    state.fail.get()
    return () => {
        if (mounted) throw new Error('disposer')
    }
})
</script>

<main>{#if state.shown.get()}<Inner/>{/if}</main>`

const INNER = `<script>
import { onError } from '@abide/abide'

const state = (globalThis as unknown as { errorState: { heard: string[] } }).errorState
onError((error) => {
    state.heard.push(\`inner:\${(error as Error).message}\`)
    if ((error as Error).message === 'loud') throw new Error('the hook threw')
    if ((error as Error).message === 'slow') return Promise.reject(new Error('the hook rejected'))
})
</script>

<p>inner</p>`

// The browser's slot, which a test process with a server in it has filled with the server's.
const serverReport = UNEXPECTED.report

beforeAll(async () => {
    ;(globalThis as unknown as Shared).errorState = STATE
    const { mount } = await renderPage(PAGE, { Inner: INNER })
    UNEXPECTED.report = null
    STATE.mounting = true
    mount()
})

afterAll(() => {
    UNEXPECTED.report = serverReport
})

function heard(): string[] {
    return STATE.heard.splice(0)
}

// THE REVERTS: `unshift` the filing rather than `push` it, and the list reads outer first; drop
// the `error` listener, and it reads `[]`.
test('a throw nothing caught reaches every onError standing, nearest first — 37.17', () => {
    // The render ran each setup once on the server side of this process, and filed nothing.
    heard()
    dispatchEvent(new ErrorEvent('error', { error: new Error('uncaught') }))
    expect(heard()).toEqual(['inner:uncaught', 'outer:uncaught'])
})

// THE REVERT: drop the `unhandledrejection` listener, and the list reads `[]`.
test('a rejection nothing handled reaches onError as its reason — 37.17', () => {
    const event = new Event('unhandledrejection') as Event & { reason: unknown }
    event.reason = new Error('refused')
    dispatchEvent(event)
    expect(heard()).toEqual(['inner:refused', 'outer:refused'])
})

// A DISPOSER, NOT AN EFFECT: a disposer's throw is reported and goes no further (12.6), where an
// effect's re-throws (12.7) and `bun test` fails on what surfaces. The effect's — handed once
// though it surfaces too — is `packages/abide/e2e/onError.spec.ts`'s, in a browser.
//
// THE REVERT: drop `listen`'s fill of `UNEXPECTED.report`, and the list reads `[]`.
test('a disposer that threw reaches onError — 12.6, 37.17', () => {
    STATE.fail.set(true)
    flushSync()
    expect(heard()).toEqual(['inner:disposer', 'outer:disposer'])
})

// THE REVERT: hand on `event.error` as it is, and each hook throws reading `message` of null: the list reads `[]`.
// Drop the check on the message's text, and it reads each notice too, once per hook.
test('an error event with no error is handed as its message, and a resize loop is not — 37.29, 37.30', () => {
    for (const message of [
        'ResizeObserver loop completed with undelivered notifications.',
        'ResizeObserver loop limit exceeded',
        'Script error.',
    ])
        dispatchEvent(new ErrorEvent('error', { error: null, message }))
    expect(heard()).toEqual(['inner:Script error.', 'outer:Script error.'])
})

// 12.7's rethrow of a `null` surfaces as an event with no error, and is one failure still. THE REVERT:
// match `heard` rather than `error` against `SURFACING`, and the list reads `Uncaught null` per hook.
test('a null 12.6 handed is not handed again as it surfaces — 37.17, 37.30', () => {
    UNEXPECTED.report?.(null)
    heard()
    dispatchEvent(
        new ErrorEvent('error', { error: null, message: 'Uncaught null' }),
    )
    expect(heard()).toEqual([])
})

// THE REVERT: drop `isAbort`'s check from `surfaced`, and the list reads the abort twice over.
test('an abort nothing caught reaches no onError — 37.28', () => {
    const event = new Event('unhandledrejection') as Event & { reason: unknown }
    event.reason = new DOMException('superseded', 'AbortError')
    dispatchEvent(event)
    dispatchEvent(
        new ErrorEvent('error', {
            error: new DOMException('stopped', 'AbortError'),
        }),
    )
    expect(heard()).toEqual([])
})

// THE REVERT: drop `isAbort`'s check from `handedUnexpected`, and the list reads the abort, once per hook.
test('an abort 12.6 hands reaches no onError — 37.28', () => {
    UNEXPECTED.report?.(new DOMException('disposed', 'AbortError'))
    expect(heard()).toEqual([])
})

// THE SERVER'S, THE SAME RULE: a root `onError` hears a failure and not an abort. THE REVERT: drop
// `isAbort`'s check from `handOnError`, and the list reads the abort before the failure.
test('an abort reaches no server onError, as a failure does — 37.28, 37.5', () => {
    const unfile = onServerError(
        (error) => void STATE.heard.push(`server:${(error as Error).message}`),
    )
    handOnError(new DOMException('left', 'AbortError'))
    handOnError(new Error('failed'))
    unfile()
    expect(heard()).toEqual(['server:failed'])
})

// 37.31 — A HOOK'S REJECTION IS WRITTEN AND HANDED TO NO HOOK. THE REVERT: drop the `then` in
// `handOnError`, or in `hand`; the hook's own rejection goes unhandled, and the test fails on it.
test('a hook whose promise rejects is written, and no hook hears of it — 37.31', async () => {
    const unhandled: unknown[] = []
    const record = (reason: unknown) => void unhandled.push(reason)
    process.on('unhandledRejection', record)
    const unfile = onServerError(async () => {
        throw new Error('the tracker is down')
    })
    try {
        handOnError(new Error('failed'))
        dispatchEvent(new ErrorEvent('error', { error: new Error('slow') }))
        await Bun.sleep(5)
    } finally {
        unfile()
        process.off('unhandledRejection', record)
    }
    expect(unhandled).toEqual([])
    expect(heard()).toEqual(['inner:slow', 'outer:slow'])
})

// THE REVERT: drop the `try` around each hook in `hand`, and the inner hook's throw ends the walk:
// the list reads `inner:loud` alone.
test('a hook that throws keeps no other from hearing — 37.18', () => {
    dispatchEvent(new ErrorEvent('error', { error: new Error('loud') }))
    expect(heard()).toEqual(['inner:loud', 'outer:loud'])
})

// THE REVERT: hand `onError`'s unfiling to nothing (return it without `owned`), and the inner
// component's hook outlives it: the list reads `inner:` too.
test('a component that went takes its onError with it — 37.16', () => {
    STATE.shown.set(false)
    flushSync()
    dispatchEvent(new ErrorEvent('error', { error: new Error('after') }))
    expect(heard()).toEqual(['outer:after'])
})

// THE REVERT: return the no-op where nothing is set up, as the server's render does, and the call
// below files nothing and says nothing — the trap a `<script server>` importing this one fell into.
// The render's side of the same branch is `beforeAll`'s: this page's setups ran through a server's
// render first, and a throw there would fail every test in the file.
test("an onError called outside a component's setup or a render throws — 37.21", () => {
    expect(() => onError(() => {})).toThrow(
        'abide: onError of `@abide/abide` files only in a component',
    )
})
