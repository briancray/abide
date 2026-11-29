// 50.2, 50.3 with 49.19 — `dialog`'s closes against an `open` that refuses them. The parts are spread
// by hand, as 32.11 spreads them; what a template does with them is the CRM's tests'.

import { afterEach, expect, test } from 'bun:test'

import { dialog, flushSync, reactive } from '#shared'
import { dismissing } from '#shared/dismissible.ts'

import { bindPart } from './bindPart.ts'

const bound: (() => void)[] = []
afterEach(() => {
    for (const release of bound.splice(0)) release()
    document.body.replaceChildren()
})

// A dialog spread on a `<dialog>`, opened, whose `open` refuses every write once `refusing` is set.
function refusing() {
    const gate = { refusing: false }
    const open = reactive<boolean>(false, {
        schema: {
            '~standard': {
                version: 1,
                vendor: 'test',
                validate: (value: unknown) =>
                    gate.refusing
                        ? { issues: [{ message: 'held open' }] }
                        : { value: value as boolean },
            },
        },
    })
    const closes: string[] = []
    const parts = dialog({ open, onclose: (returned) => closes.push(returned) })
    const element = document.createElement('dialog')
    document.body.append(element)
    for (const [name, value] of Object.entries(parts.dialog))
        if (name === 'bind:element') bound.push(bindPart(parts.dialog, element))
        else if (name.startsWith('on'))
            element.addEventListener(name.slice(2), value as EventListener)
    open.set(true)
    flushSync()
    gate.refusing = true
    return { element, open, closes }
}

// THE REVERT: let the browser close on Escape whatever `open` answered, and the cancel is not
// prevented — the element closes under an `open` still true.
test('an Escape `open` refuses leaves the dialog open — 49.19', () => {
    const { element, open, closes } = refusing()
    const escape = new Event('cancel', { cancelable: true })
    element.dispatchEvent(escape)
    flushSync()
    expect(escape.defaultPrevented).toBe(true)
    expect([element.open, open.peek(), closes]).toEqual([true, true, []])
})

// THE REVERT: report the close whatever `open` answered, and a form closing it under a refusing
// `open` leaves the element shut and `onclose` called with 'log'.
test('a close the element made that `open` refuses shows it again, unreported — 50.2, 49.19', async () => {
    const { element, open, closes } = refusing()
    element.close('log')
    await Bun.sleep(0)
    flushSync()
    expect([element.open, open.peek(), closes]).toEqual([true, true, []])
})

// THE REVERT: close the element on a backdrop click rather than writing `open`, and the refused
// click shuts the element and shows it again — one `close` where there was to be none.
test('a backdrop click `open` refuses never closes the dialog — 50.3, 49.19', async () => {
    const { element, open, closes } = refusing()
    let shut = 0
    element.addEventListener('close', () => {
        shut += 1
    })
    element.dispatchEvent(
        new MouseEvent('click', { bubbles: true, clientX: -5, clientY: -5 }),
    )
    await Bun.sleep(0)
    flushSync()
    expect([element.open, open.peek(), closes, shut]).toEqual([
        true,
        true,
        [],
        0,
    ])
})

// 50.3 — A DIALOG BESIDE THE PAGE HEARS ESCAPE ITSELF: `show` fires no `cancel`, so a `modal: false`
// dialog (and every `drawer` that is one) never closed on Escape. THE REVERT: drop `onkeydown` from
// the dialog part — Escape leaves it open.
test('Escape from inside a dialog opened beside the page closes it — 50.3', () => {
    const open = reactive(false)
    const parts = dialog({ open, modal: false })
    const element = document.createElement('dialog')
    const field = document.createElement('input')
    element.append(field)
    document.body.append(element)
    bound.push(bindPart(parts.dialog, element))
    for (const [name, value] of Object.entries(parts.dialog))
        if (name.startsWith('on'))
            element.addEventListener(name.slice(2), value as EventListener)
    open.set(true)
    flushSync()
    field.dispatchEvent(
        new KeyboardEvent('keydown', {
            key: 'Escape',
            bubbles: true,
            cancelable: true,
        }),
    )
    flushSync()
    expect([open.peek(), element.open]).toEqual([false, false])
})

// A dialog opened beside the page with `options`, its parts bound and listening, with a field inside.
function besideThePage(options: Parameters<typeof dialog>[0]) {
    const open = reactive(false)
    const parts = dialog({ ...options, open, modal: false })
    const element = document.createElement('dialog')
    const field = document.createElement('input')
    element.append(field)
    document.body.append(element)
    bound.push(bindPart(parts.dialog, element))
    for (const [name, value] of Object.entries(parts.dialog))
        if (name.startsWith('on'))
            element.addEventListener(name.slice(2), value as EventListener)
    open.set(true)
    flushSync()
    const escape = (from: Element) => {
        const event = new KeyboardEvent('keydown', {
            key: 'Escape',
            bubbles: true,
            cancelable: true,
        })
        from.dispatchEvent(event)
        flushSync()
        return event
    }
    return { open, element, field, escape }
}

// 50.3 — AN ESCAPE A DIALOG BESIDE THE PAGE DOES NOT CLOSE IS THE PAGE'S: a panel beside a map, not
// dismissible, leaves Escape for the map's own keys to step it back. THE REVERT: prevent the Escape's
// default before asking `dismissible` — `taken` is then true, and the page's keys stand aside.
test('an Escape a dialog beside the page is not dismissed by is left to the page — 50.3', () => {
    const { open, field, escape } = besideThePage({ dismissible: false })
    const event = escape(field)
    expect({ open: open.peek(), taken: event.defaultPrevented }).toEqual({
        open: true,
        taken: false,
    })
})

// 50.3, 53.15 — A DIALOG BESIDE THE PAGE IS A LAYER OF THE STACK: an Escape from a layer open inside it
// dismisses that layer, innermost first, and leaves the dialog open. THE REVERT: hear Escape on the
// `<dialog>` itself, as an `onkeydown` part — it runs before the stack's document listener, so the
// dialog closes and the inner layer stays: `[false, false]` where `[true, true]` is due.
test('an Escape from a layer inside a dialog beside the page dismisses that layer — 50.3, 53.15', () => {
    const { open, field, escape } = besideThePage({})
    let inner = false
    const release = dismissing(() => {
        inner = true
    })(field)
    bound.push(release)
    escape(field)
    expect([open.peek(), inner]).toEqual([true, true])
    release()
    escape(field)
    expect(open.peek()).toBe(false)
})

// 50.3 — `escape` AND `outside` EACH TAKE ONE WAY OF CLOSING from `dismissible`, which stands for
// whichever is not given. THE REVERT: read `dismissible` alone in `oncancel`, `onkeydown` and the two
// click handlers — every row reads as `dismissible` says, `[false, false, false]` where
// `[true, false, false]` is due.
test('escape and outside each govern one way of closing, over dismissible — 50.3', () => {
    const closes = (options: Parameters<typeof dialog>[0]) => {
        const results: boolean[] = []
        for (const way of ['escape', 'backdrop', 'standIn'] as const) {
            const open = reactive(true)
            const parts = dialog({ ...options, open })
            const on = (part: Record<string, unknown>, name: string) =>
                part[name] as (event: Event) => void
            if (way === 'escape')
                on(
                    parts.dialog,
                    'oncancel',
                )(new Event('cancel', { cancelable: true }))
            else {
                const element =
                    way === 'backdrop'
                        ? document.createElement('dialog')
                        : document.createElement('div')
                const click = new MouseEvent('click', {
                    clientX: -5,
                    clientY: -5,
                })
                Object.defineProperty(click, 'target', { value: element })
                Object.defineProperty(click, 'currentTarget', {
                    value: element,
                })
                on(
                    way === 'backdrop' ? parts.dialog : parts.backdrop,
                    'onclick',
                )(click)
            }
            results.push(open.peek() === false)
        }
        return results
    }
    expect({
        escapeOff: closes({ escape: false }),
        outsideOff: closes({ outside: false }),
        onlyEscape: closes({ dismissible: false, escape: true }),
        onlyOutside: closes({ dismissible: false, outside: () => true }),
    }).toEqual({
        escapeOff: [false, true, true],
        outsideOff: [true, false, false],
        onlyEscape: [true, false, false],
        onlyOutside: [false, true, true],
    })
})
