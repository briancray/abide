// 53.12-53.23, 53.50, 53.54, 53.55, 53.79, 53.103, 53.104 — THE `bind:element` ADAPTORS that close, take files, copy and follow a bottom, each bound to a bare
// element the way `bind:element` binds one: called with the node, and stopped by what it hands back;
// and `copyToClipboard`, the write `copy` makes, called alone.

import { afterEach, expect, test } from 'bun:test'

import { inScope } from '#server/requestScope.ts'
import { flushSync, reactive, watch } from '#shared'
import { autoscroll } from '#shared/autoscroll.ts'
import { copy } from '#shared/copy.ts'
import { copyToClipboard } from '#shared/copyToClipboard.ts'
import { dismissible } from '#shared/dismissible.ts'
import { dropzone } from '#shared/dropzone.ts'
import { tip } from '#shared/tooltip/tip.ts'
import { shown } from '#shared/tooltip/tips.ts'

import { bindPart } from './bindPart.ts'

afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard')
    document.body.replaceChildren()
})

function element(tag = 'div'): HTMLElement {
    const made = document.createElement(tag)
    document.body.append(made)
    return made
}

function press(target: Element) {
    target.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, cancelable: true }),
    )
}

function escape(target: Element = document.body): boolean {
    const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
    })
    target.dispatchEvent(event)
    return event.defaultPrevented
}

test('a press outside closes, a press inside or on an element `inside` is spread on does not — 53.12', () => {
    const panel = element()
    const field = panel.appendChild(document.createElement('input'))
    const opener = element('button')
    const elsewhere = element('p')
    const closed: string[] = []
    const parts = dismissible((event) => closed.push(event.type))
    const stop = bindPart(parts.host, panel)
    const unbindOpener = bindPart(parts.inside, opener)
    press(field)
    press(opener)
    expect(closed).toEqual([])
    press(elsewhere)
    expect(closed).toEqual(['pointerdown'])
    unbindOpener()
    press(opener)
    expect(closed).toEqual(['pointerdown', 'pointerdown'])
    stop()
})

// THE REVERT: bind on the document in the bubbling phase, from inside the opener's pointerdown, and
// the press that opened the panel reaches the listener and closes it as it opens.
// THE REVERT: end the walk at a layer `outside` is off for — `menu closed: false` where `true` is due.
test('a press passes over a layer outside is off for, to close the one under it — 53.15', () => {
    const menu = element()
    const pinned = element()
    let menuClosed = false
    let pinnedClosed = false
    const stopMenu = bindPart(
        dismissible(() => {
            menuClosed = true
        }).host,
        menu,
    )
    const stopPinned = bindPart(
        dismissible(
            () => {
                pinnedClosed = true
            },
            { outside: false },
        ).host,
        pinned,
    )
    press(document.body)
    expect(`menu closed: ${menuClosed}`).toBe('menu closed: true')
    expect(pinnedClosed).toBe(false)
    stopPinned()
    stopMenu()
})

// 49.10, 49.11 — AN OPTION GIVEN AS A FUNCTION IS READ WHERE IT IS USED: `outside` asked at each
// press, so a panel pinned after it was bound stays open. THE REVERT: read `layer.outside` as the
// value it was given; the function is truthy, and the pinned panel closes — `closed: 2` where `1`.
test("dismissible's outside, given as a function, is read at each press — 49.10", () => {
    const panel = element()
    let pinned = false
    let closed = 0
    const stop = bindPart(
        dismissible(
            () => {
                closed += 1
            },
            { outside: () => !pinned },
        ).host,
        panel,
    )
    press(document.body)
    pinned = true
    press(document.body)
    expect(`closed: ${closed}`).toBe('closed: 1')
    stop()
})

test('the press that opened the panel closes nothing — 53.13', () => {
    const opener = element('button')
    const closed: string[] = []
    let stop: (() => void) | undefined
    opener.addEventListener('pointerdown', () => {
        stop = bindPart(
            dismissible(() => closed.push('closed')).host,
            element(),
        )
    })
    press(opener)
    expect(closed).toEqual([])
    stop?.()
})

test('Escape closes the top panel alone and is prevented, and a field that took it keeps it — 53.14, 53.15', () => {
    const outer = element()
    const inner = element()
    const closed: string[] = []
    const stopOuter = bindPart(
        dismissible(() => closed.push('outer')).host,
        outer,
    )
    const stopInner = bindPart(
        dismissible(() => closed.push('inner')).host,
        inner,
    )
    expect(escape()).toBe(true)
    expect(closed).toEqual(['inner'])
    const field = outer.appendChild(document.createElement('input'))
    field.addEventListener('keydown', (event) => event.preventDefault())
    escape(field)
    expect(closed).toEqual(['inner'])
    // A press in the outer panel closes the inner one above it, and stops there.
    press(outer)
    expect(closed).toEqual(['inner', 'inner'])
    stopInner()
    stopOuter()
})

// 50.25, 53.15 — AN OPEN HINT IS THE TOP LAYER: one Escape closes the hint alone and is prevented, so
// the panel under it — or a `<dialog>` — stays, and the next Escape is the panel's. A hint another
// replaced leaves no layer behind to take that Escape. THE REVERT: close the hint from a `keydown`
// listener of its own on the document, as it was — the first Escape closes the panel too.
test('Escape closes an open hint alone, then the panel under it — 50.25, 53.15', async () => {
    const panel = element()
    const closed: string[] = []
    const stopPanel = bindPart(
        dismissible(() => closed.push('panel')).host,
        panel,
    )
    const first = panel.appendChild(document.createElement('button'))
    const second = panel.appendChild(document.createElement('button'))
    const stopFirst = bindPart(tip('First', { delay: 0 }), first)
    const stopSecond = bindPart(tip('Second', { delay: 0 }), second)
    first.dispatchEvent(
        new PointerEvent('pointerenter', { pointerType: 'mouse' }),
    )
    await Bun.sleep(1)
    second.dispatchEvent(
        new PointerEvent('pointerenter', { pointerType: 'mouse' }),
    )
    await Bun.sleep(1)
    expect(shown.peek()?.anchor).toBe(second)
    expect(escape()).toBe(true)
    expect(shown.peek()).toBeUndefined()
    expect(closed).toEqual([])
    expect(escape()).toBe(true)
    expect(closed).toEqual(['panel'])
    stopSecond()
    stopFirst()
    stopPanel()
})

// THE REVERT: drop the `splice` from the disposer, and a panel already gone still takes the Escape
// meant for the one under it.
test('a disposer takes its panel off the stack — 53.16', () => {
    const closed: string[] = []
    const stopUnder = bindPart(
        dismissible(() => closed.push('under')).host,
        element(),
    )
    const stopGone = bindPart(
        dismissible(() => closed.push('gone')).host,
        element(),
    )
    stopGone()
    escape()
    expect(closed).toEqual(['under'])
    stopUnder()
    expect(escape()).toBe(false)
})

/** A drag event carrying `files`, as a browser hands one over. */
function drag(target: Element, type: string, files: File[]): boolean {
    const event = new DragEvent(type, { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'dataTransfer', {
        value: { types: ['Files'], files, items: [], dropEffect: 'none' },
    })
    target.dispatchEvent(event)
    return event.defaultPrevented
}

/**
 * `dropzone`'s host spread on `zone` as a template spreads it: a listener per `on…`, and
 * `data-dragging` written as it changes. Hands back the parts and the stop.
 */
function hosted(
    zone: Element,
    parts: ReturnType<typeof dropzone>,
): ReturnType<typeof dropzone> & { stop: () => void } {
    const listeners: [string, EventListener][] = []
    for (const [name, value] of Object.entries(parts.host))
        if (name.startsWith('on')) {
            zone.addEventListener(name.slice(2), value as EventListener)
            listeners.push([name.slice(2), value as EventListener])
        }
    const unwatch = watch(() => {
        if (parts.host['data-dragging'] === undefined)
            zone.removeAttribute('data-dragging')
        else zone.setAttribute('data-dragging', '')
    })
    return Object.assign(parts, {
        stop: () => {
            for (const [type, listener] of listeners)
                zone.removeEventListener(type, listener)
            unwatch()
        },
    })
}

const CONTRACT = new File(['%PDF'], 'ledger-audit.pdf', {
    type: 'application/pdf',
})
const PHOTO = new File(['png'], 'signing.png', { type: 'image/png' })

test('data-dragging stays while a drag crosses into a child, and leaves with it — 53.17', () => {
    const zone = element()
    const child = zone.appendChild(document.createElement('p'))
    const { stop } = hosted(zone, dropzone())
    drag(zone, 'dragenter', [CONTRACT])
    drag(child, 'dragenter', [CONTRACT])
    drag(zone, 'dragleave', [CONTRACT])
    flushSync()
    expect(zone.hasAttribute('data-dragging')).toBe(true)
    drag(child, 'dragleave', [CONTRACT])
    flushSync()
    expect(zone.hasAttribute('data-dragging')).toBe(false)
    stop()
})

test('a drop takes what accept takes, by type, extension or wildcard — 53.18, 53.19', () => {
    const zone = element()
    const taken: string[][] = []
    const take = (files: File[]) => taken.push(files.map((file) => file.name))
    const stops = [
        hosted(zone, dropzone({ onfiles: take, accept: '.pdf' })).stop,
        hosted(
            zone,
            dropzone({ onfiles: take, accept: 'image/*', multiple: false }),
        ).stop,
        hosted(zone, dropzone({ onfiles: take, accept: 'image/png' })).stop,
    ]
    expect(drag(zone, 'dragover', [CONTRACT, PHOTO])).toBe(true)
    expect(drag(zone, 'drop', [CONTRACT, PHOTO, PHOTO])).toBe(true)
    expect(taken).toEqual([
        ['ledger-audit.pdf'],
        ['signing.png'],
        ['signing.png', 'signing.png'],
    ])
    // Nothing accepted: still refused, so the tab does not open the file, and nobody is called.
    expect(drag(zone, 'drop', [new File(['x'], 'notes.txt')])).toBe(true)
    expect(taken).toHaveLength(3)
    for (const stop of stops) stop()
})

// THE REVERT: call `onreject` only where nothing was taken, and the photo past `multiple` and the
// contract beside an accepted photo are turned away unheard.
test('the files a drop carries and does not take are handed to onreject — 53.45', () => {
    const zone = element()
    const turnedAway: string[][] = []
    const reject = (files: File[]) =>
        turnedAway.push(files.map((file) => file.name))
    const stops = [
        hosted(
            zone,
            dropzone({ accept: 'image/*', multiple: false, onreject: reject }),
        ).stop,
        hosted(zone, dropzone({ onreject: reject })).stop,
    ]
    drag(zone, 'drop', [CONTRACT, PHOTO, PHOTO])
    expect(turnedAway).toEqual([['ledger-audit.pdf', 'signing.png']])
    for (const stop of stops) stop()
})

test('a paste of files is a drop, and words pasted alone paste — 53.20', () => {
    const zone = element('textarea')
    const taken: File[][] = []
    const { stop } = hosted(
        zone,
        dropzone({ onfiles: (files) => taken.push(files), paste: true }),
    )
    const paste = (files: File[]) => {
        const event = new Event('paste', { bubbles: true, cancelable: true })
        Object.defineProperty(event, 'clipboardData', {
            value: { files, items: [] },
        })
        zone.dispatchEvent(event)
        return event.defaultPrevented
    }
    expect(paste([])).toBe(false)
    expect(paste([PHOTO])).toBe(true)
    expect(taken).toEqual([[PHOTO]])
    stop()
})

// THE REVERT: walk `data.files` alone for what was turned away, and a paste carrying its files in
// `items` alone reaches no `onreject` — this reports `[]`. `getAsFile` hands a new `File` per call,
// as a browser's does, so the photo taken is matched only where the transfer is read once.
test('a paste carrying its files in items alone takes and turns away as a drop does — 53.20, 53.45', () => {
    const zone = element('textarea')
    const taken: string[][] = []
    const turnedAway: string[][] = []
    const { stop } = hosted(
        zone,
        dropzone({
            onfiles: (files) => taken.push(files.map((file) => file.name)),
            paste: true,
            accept: 'image/*',
            onreject: (files) =>
                turnedAway.push(files.map((file) => file.name)),
        }),
    )
    const item = (file: File) => ({
        kind: 'file',
        type: file.type,
        getAsFile: () => new File([file], file.name, { type: file.type }),
    })
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', {
        value: { files: [], items: [item(PHOTO), item(CONTRACT)] },
    })
    zone.dispatchEvent(event)
    expect({ taken, turnedAway }).toEqual({
        taken: [['signing.png']],
        turnedAway: [['ledger-audit.pdf']],
    })
    stop()
})

/** A pick of `files` through a file input carrying `dropzone`'s `input` part. */
function picked(
    parts: ReturnType<typeof dropzone>,
    files: File[],
): HTMLInputElement {
    const input = document.body.appendChild(document.createElement('input'))
    input.type = 'file'
    Object.defineProperty(input, 'files', { configurable: true, value: files })
    Object.defineProperty(input, 'value', {
        configurable: true,
        writable: true,
        value: files[0]?.name ?? '',
    })
    input.addEventListener('change', parts.input.onchange as EventListener)
    input.dispatchEvent(new Event('change'))
    return input
}

// 53.57 — A PICK THROUGH THE INPUT IS TAKEN AS A DROP IS: filtered by `accept`, and the input emptied
// so the same file picked again is a pick again.
// THE REVERT: write the picked files into `files` unfiltered — the contract lands beside the photo.
test('a pick through the input lands in files, filtered as a drop is — 53.57', () => {
    const byType = dropzone({ accept: 'image/*' })
    const input = picked(byType, [CONTRACT, PHOTO])
    expect(byType.files.get().map((file) => file.name)).toEqual(['signing.png'])
    expect(byType.rejected.map((file) => file.name)).toEqual([
        'ledger-audit.pdf',
    ])
    expect(input.value).toBe('')
    expect(byType.input.accept).toBe('image/*')
    expect(dropzone().input.accept).toBeUndefined()
})

// 53.57 — A PICK IS TAKEN AS THE INPUT HOLDS IT, whatever `File` the runtime built: one read off disk
// (`Bun.file`) is no `File` a DOM's own `DataTransfer` takes (43.37 bridges bytes it can read, and
// this one it cannot). THE REVERT: copy the pick into a `new DataTransfer()` before taking it — `add`
// throws inside the change listener, the DOM reports it, and `onfiles` is never handed the file: [].
test('a pick of a file read off disk reaches onfiles — 53.57', async () => {
    const path = `${process.env.TMPDIR ?? '/tmp'}/dropzone-pick-${process.pid}.txt`
    await Bun.write(path, 'read off disk')
    const taken: string[] = []
    const drop = dropzone({
        onfiles: (files) => {
            for (const file of files) taken.push(file.name)
        },
    })
    picked(drop, [new File([Bun.file(path)], 'notes.txt')])
    expect(taken).toEqual(['notes.txt'])
})

// 53.56 — WHAT A DROP TAKES REPLACES THE FILES, one under `multiple: false`, and a drop taking nothing
// leaves them. THE REVERT: append each take to `files` — the second drop reads three files.
test('a drop replaces the files, keeps one under multiple false, and one taking none leaves them — 53.56', () => {
    const zone = element()
    const drop = hosted(zone, dropzone({ accept: '.pdf,image/*' }))
    drag(zone, 'drop', [CONTRACT, PHOTO])
    drag(zone, 'drop', [PHOTO])
    expect(drop.files.get().map((file) => file.name)).toEqual(['signing.png'])
    drag(zone, 'drop', [new File(['x'], 'notes.txt')])
    expect(drop.files.get().map((file) => file.name)).toEqual(['signing.png'])
    expect(drop.rejected.map((file) => file.name)).toEqual(['notes.txt'])
    drop.stop()
    const one = hosted(zone, dropzone({ multiple: false }))
    drag(zone, 'drop', [CONTRACT, PHOTO])
    expect(one.files.get().map((file) => file.name)).toEqual([
        'ledger-audit.pdf',
    ])
    one.stop()
})

// THE REVERT: set `turnedAway` and call the callbacks before writing `files`, unchecked, and the drop
// whose files were refused hands `onfiles` the contract and reads the notes as turned away.
test('a drop whose files are refused turns nothing away and calls nothing — 49.19', () => {
    const zone = element()
    const heard: string[] = []
    const files = reactive<readonly File[]>([], {
        schema: {
            '~standard': {
                version: 1,
                vendor: 'test',
                validate: (value: unknown) =>
                    (value as File[]).length > 0
                        ? { issues: [{ message: 'no uploads now' }] }
                        : { value: value as readonly File[] },
            },
        },
    })
    const drop = hosted(
        zone,
        dropzone({
            accept: '.pdf',
            files,
            onfiles: (taken) => heard.push(`files ${taken.length}`),
            onreject: (away) => heard.push(`reject ${away.length}`),
        }),
    )
    drag(zone, 'drop', [CONTRACT, new File(['x'], 'notes.txt')])
    expect(drop.files.get()).toEqual([])
    expect(drop.rejected).toEqual([])
    expect(heard).toEqual([])
    drop.stop()
})

/** A clipboard recording each item written to it as `type: text` per type, until the test ends. */
function clipboardWrites(): string[][] {
    const written: string[][] = []
    Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
            write: async (items: ClipboardItem[]) => {
                for (const item of items) {
                    const types: string[] = []
                    for (const type of item.types)
                        types.push(
                            `${type}: ${await (await item.getType(type)).text()}`,
                        )
                    written.push(types)
                }
            },
        },
    })
    return written
}

/** A page with no clipboard, whose `copy` command fires the `copy` event a browser fires, and reports what landed. */
function noClipboard(landed: string[]): () => void {
    Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: undefined,
    })
    const execCommand = document.execCommand
    document.execCommand = ((command: string) => {
        const data = new DataTransfer()
        document.dispatchEvent(
            new ClipboardEvent('copy', {
                clipboardData: data,
                cancelable: true,
            }),
        )
        landed.push(
            `${command} selecting ${document.querySelector('textarea')?.value}`,
        )
        for (const type of data.types)
            landed.push(`${type}: ${data.getData(type)}`)
        return true
    }) as typeof document.execCommand
    return () => {
        document.execCommand = execCommand
    }
}

test('a click copies, marks the element copied, and the mark wears off — 53.21, 53.23', async () => {
    const written = clipboardWrites()
    let email = 'ada@engines.example'
    const button = element('button')
    const stop = bindPart(copy({ value: () => email, copiedFor: 5 }), button)
    email = 'grace@hopper.example'
    button.click()
    await Bun.sleep(0)
    expect(written).toEqual([['text/plain: grace@hopper.example']])
    expect(button.hasAttribute('data-copied')).toBe(true)
    await Bun.sleep(20)
    expect(button.hasAttribute('data-copied')).toBe(false)
    stop()
})

// 53.44 — A COPY THE BROWSER REFUSES IS HEARD TOO: `oncopied` is told it failed, which is what a
// template saying so reads, and the element is not marked copied. THE REVERT: call `oncopied` only
// once a copy lands — `[]` where `[false]` is due.
test('a copy the browser refuses tells oncopied it failed, and marks nothing — 53.44', async () => {
    Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: undefined,
    })
    const execCommand = document.execCommand
    document.execCommand = (() => false) as typeof document.execCommand
    try {
        const heard: boolean[] = []
        const button = element('button')
        const stop = bindPart(
            copy({
                value: 'grace@hopper.example',
                oncopied: (landed) => heard.push(landed),
            }),
            button,
        )
        button.click()
        await Bun.sleep(0)
        expect(heard).toEqual([false])
        expect(button.hasAttribute('data-copied')).toBe(false)
        stop()
    } finally {
        document.execCommand = execCommand
    }
})

// THE REVERT: write `navigator.clipboard.writeText` with the plain text alone, as `copyText` did —
// this reports `[["text/plain: Grace Hopper"]]`, and the html never reaches the clipboard.
test('a record copies as one item holding each type it names, and a string as text/plain — 53.54, 53.103', async () => {
    const written = clipboardWrites()
    const copied = await copyToClipboard({
        'text/html': '<a href="mailto:grace@hopper.example">Grace Hopper</a>',
        'text/plain': 'Grace Hopper',
    })
    expect(await copyToClipboard('ada@engines.example')).toBe(true)
    expect(copied).toBe(true)
    expect(written).toEqual([
        [
            'text/html: <a href="mailto:grace@hopper.example">Grace Hopper</a>',
            'text/plain: Grace Hopper',
        ],
        ['text/plain: ada@engines.example'],
    ])
})

// THE REVERT: copy from the element bound rather than the button clicked, and every copy is the
// container's whole text, marked on the container.
test('with a selector, a click on a button inside copies from that button, and nothing else does — 53.43, 53.44', async () => {
    const written = clipboardWrites()
    const block = element()
    // Markup no template built, as a `raw` block holds it.
    block.innerHTML =
        '<pre><code>bun add @abide/abide</code><button data-copy>Copy</button></pre>' +
        '<pre><code>bun run dev</code><button data-copy>Copy</button></pre><p>prose</p>'
    const heard: [boolean, string][] = []
    const stop = bindPart(
        copy({
            value: (clicked) =>
                clicked.closest('pre')?.querySelector('code')?.textContent ??
                '',
            selector: '[data-copy]',
            oncopied: (landed, clicked) =>
                heard.push([
                    landed,
                    clicked.previousElementSibling?.textContent ?? '',
                ]),
        }),
        block,
    )
    const [first, second] = block.querySelectorAll('button')
    second?.click()
    block.querySelector('p')?.click()
    await Bun.sleep(0)
    expect(written).toEqual([['text/plain: bun run dev']])
    expect(heard).toEqual([[true, 'bun run dev']])
    expect(second?.hasAttribute('data-copied')).toBe(true)
    expect(first?.hasAttribute('data-copied')).toBe(false)
    expect(block.hasAttribute('data-copied')).toBe(false)
    stop()
})

// THE REVERT: drop the `copy` listener `copyToClipboard` lays the string types on — the textarea
// alone copies, and this reports the selection without the html.
test('a page with no clipboard copies through a selected textarea, carrying every string type — 53.22', async () => {
    const landed: string[] = []
    const restore = noClipboard(landed)
    try {
        const copied = await copyToClipboard({
            'text/html': '<strong>Grace Hopper</strong>',
            'text/plain': 'Grace Hopper',
        })
        expect(landed).toEqual([
            'copy selecting Grace Hopper',
            'text/html: <strong>Grace Hopper</strong>',
            'text/plain: Grace Hopper',
        ])
        expect(copied).toBe(true)
        expect(document.querySelector('textarea')).toBeNull()
    } finally {
        restore()
    }
})

// THE REVERT: drop the `try` around `execCommand` — a page whose clipboard refuses and whose command
// throws rejects, where it settles `false`.
test('a copy the clipboard and the command both refuse settles false, and rejects for none — 53.103', async () => {
    Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
            write: async () => {
                throw new DOMException('Document is not focused.')
            },
        },
    })
    const execCommand = document.execCommand
    document.execCommand = () => {
        throw new DOMException('copy is not allowed here')
    }
    try {
        expect(await copyToClipboard('Grace Hopper')).toBe(false)
        expect(document.querySelector('textarea')).toBeNull()
    } finally {
        document.execCommand = execCommand
    }
})

// THE REVERT: drop the `isServer` check from `copyToClipboard`, and a request reaches for a document's
// textarea and a clipboard no visitor holds.
test('copyToClipboard rejects inside a request — 53.104', async () => {
    await inScope(new Request('http://app/'), async () => {
        await expect(copyToClipboard('Saved')).rejects.toThrow(
            'RULEBOOK 53.104',
        )
    })
})

// THE REVERT: drop the `selected === undefined` return — an empty textarea is selected and copied,
// and this reports `["copy selecting "]` and `true`.
test('a value holding no string settles false where there is no clipboard — 53.55', async () => {
    const landed: string[] = []
    const restore = noClipboard(landed)
    try {
        const copied = await copyToClipboard({
            'image/png': new Blob([new Uint8Array([137, 80, 78, 71])], {
                type: 'image/png',
            }),
        })
        expect({ landed, copied }).toEqual({ landed: [], copied: false })
    } finally {
        restore()
    }
})

// THE REVERT: default `value` to the element's `textContent` alone — this reports
// `[["text/plain: Grace Hopper, engines"]]`, and the markup never reaches the clipboard.
test('with no value, a click copies the element clicked as its text and its markup — 53.79', async () => {
    const written = clipboardWrites()
    const card = element()
    card.innerHTML = '<strong>Grace Hopper</strong>, <em>engines</em>'
    const stop = bindPart(copy(), card)
    card.click()
    await Bun.sleep(0)
    expect(written).toEqual([
        [
            'text/plain: Grace Hopper, engines',
            'text/html: <strong>Grace Hopper</strong>, <em>engines</em>',
        ],
    ])
    expect(card.hasAttribute('data-copied')).toBe(true)
    stop()
})

// The changes delivered, then the frame they asked for.
async function frame(): Promise<void> {
    await Bun.sleep(0)
    await new Promise((done) => requestAnimationFrame(done))
}

// THE REVERT: drop the `following` check in `autoscroll`'s observer — the reader scrolled up to 0
// is pulled back to 180 by the next line, and the jump never reads unseen.
test('a scroller follows its bottom until the reader scrolls up, and the jump takes them back — 53.50, 53.58-53.60', async () => {
    const log = element()
    // The emulator lays nothing out: the element is 100px tall and grows 40px a line.
    let height = 100
    Object.defineProperty(log, 'clientHeight', { get: () => 100 })
    Object.defineProperty(log, 'scrollHeight', { get: () => height })
    // The emulator scrolls nowhere: a jump lands where it was asked to, at once.
    log.scrollTo = ((to: ScrollToOptions) => {
        log.scrollTop = to.top ?? 0
        log.dispatchEvent(new Event('scroll'))
    }) as typeof log.scrollTo
    const follow = autoscroll()
    const stop = (
        follow.host['bind:element'] as (element: Element) => () => void
    )(log)
    const line = async (): Promise<void> => {
        height += 40
        log.append(document.createElement('p'))
        await frame()
    }
    const jump = () => ({
        hidden: follow.jump.hidden,
        unseen: follow.jump['data-unseen'],
    })
    await line()
    expect([log.scrollTop, follow.following.get(), jump()]).toEqual([
        140,
        true,
        { hidden: true, unseen: undefined },
    ])
    // 53.58 — scrolled up past the threshold, it stops following.
    log.scrollTop = 0
    log.dispatchEvent(new Event('scroll'))
    await line()
    // 53.59 — and the line that landed meanwhile shows the jump, unseen.
    expect([log.scrollTop, follow.following.get(), jump()]).toEqual([
        0,
        false,
        { hidden: false, unseen: '' },
    ])
    // 53.60 — the jump takes the reader down and follows again.
    ;(follow.jump.onclick as () => void)()
    await line()
    expect([log.scrollTop, follow.following.get(), jump()]).toEqual([
        height,
        true,
        { hidden: true, unseen: undefined },
    ])
    // 53.58 — scrolled back within the threshold by the reader, it follows again too.
    log.scrollTop = 0
    log.dispatchEvent(new Event('scroll'))
    log.scrollTop = height - 100
    log.dispatchEvent(new Event('scroll'))
    await line()
    expect(log.scrollTop).toBe(height)
    stop()
    await line()
    expect(log.scrollTop).toBe(height - 40)
})

// 53.58 — A HOST ITS CONTENT NO LONGER OVERFLOWS FOLLOWS AGAIN: no scroll can come from one that
// cannot scroll, so the change itself says it is at the bottom. THE REVERT: mark the change unseen
// whatever the host holds — `[false, false, '']` where `[true, true, undefined]` is due.
test('a scroller its content stops overflowing follows again, with no scroll — 53.58', async () => {
    const log = element()
    let height = 300
    Object.defineProperty(log, 'clientHeight', { get: () => 100 })
    Object.defineProperty(log, 'scrollHeight', { get: () => height })
    log.scrollTo = (() => {}) as typeof log.scrollTo
    const follow = autoscroll()
    const stop = bindPart(follow.host, log)
    log.scrollTop = 0
    log.dispatchEvent(new Event('scroll'))
    expect(follow.following.get()).toBe(false)
    height = 80
    log.firstChild?.remove()
    log.append(document.createElement('p'))
    await frame()
    expect([
        follow.following.get(),
        follow.jump.hidden,
        follow.jump['data-unseen'],
    ]).toEqual([true, true, undefined])
    stop()
})

// 53.58 — AND WITH NOTHING CHANGED INSIDE IT: a chat too short to scroll that the app opened at its
// top, `following` false, has no scroll and no change to come. One that overflows stays as the app
// left it. THE REVERT: drop the watch on `following` in `autoscroll`; the short one reads false.
test('a scroller turned off by the app follows again where nothing overflows — 53.58', async () => {
    const read: boolean[] = []
    for (const height of [80, 300]) {
        const log = element()
        Object.defineProperty(log, 'clientHeight', { get: () => 100 })
        Object.defineProperty(log, 'scrollHeight', { get: () => height })
        const following = reactive(false)
        const stop = bindPart(autoscroll({ following }).host, log)
        await frame()
        read.push(following.get())
        following.set(false)
        await frame()
        read.push(following.get())
        stop()
    }
    expect(read).toEqual([true, true, false, false])
})

// 53.58 — A FRAME OWED IS ENDED WITH THE BINDING, a resize having come between. THE REVERT: clear
// `checking` in `fitted` itself; the frame outlives the binding and `following` reads true.
test('a scroller let go after a resize leaves no frame behind — 53.58', async () => {
    const standing = globalThis.ResizeObserver
    let resize = (): void => {}
    globalThis.ResizeObserver = class {
        constructor(told: (entries: { target: Element }[]) => void) {
            resize = () => told([{ target: log }])
        }
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
    } as unknown as typeof ResizeObserver
    const log = element()
    let height = 300
    Object.defineProperty(log, 'clientHeight', { get: () => 100 })
    Object.defineProperty(log, 'scrollHeight', { get: () => height })
    try {
        const following = reactive(false)
        const stop = bindPart(autoscroll({ following }).host, log)
        resize()
        stop()
        height = 80
        await frame()
        expect(following.get()).toBe(false)
    } finally {
        globalThis.ResizeObserver = standing
    }
})

// 53.50 — CONTENT GROWS WITHOUT A NODE ARRIVING: a `<details>` opening writes an attribute and an
// image loading fires a `load` that does not bubble, and the scroller follows both; its own
// `data-following` is not content. THE REVERT: observe as `autoscroll` once did, with no `attributes`
// and no captured `load` — `[0, 0]` where `[140, 180]` is due.
test('a scroller follows a details opening and an image loading inside it — 53.50', async () => {
    const log = element()
    const details = log.appendChild(document.createElement('details'))
    const image = log.appendChild(document.createElement('img'))
    let height = 100
    Object.defineProperty(log, 'clientHeight', { get: () => 100 })
    Object.defineProperty(log, 'scrollHeight', { get: () => height })
    const follow = autoscroll()
    // Spread as a template spreads it: its attributes written, then bound.
    log.setAttribute('data-autoscroll-host', '')
    const stop = bindPart(follow.host, log)
    const tops: number[] = []
    height += 40
    details.open = true
    await frame()
    tops.push(log.scrollTop)
    height += 40
    image.dispatchEvent(new Event('load'))
    await frame()
    tops.push(log.scrollTop)
    expect(tops).toEqual([140, 180])
    // Its own attribute written, scrolled up: nothing arrived, so nothing is unseen.
    log.scrollTop = 0
    log.dispatchEvent(new Event('scroll'))
    log.setAttribute('data-following', '')
    await frame()
    expect(follow.jump['data-unseen']).toBeUndefined()
    stop()
})

// 53.50 — THE LAYOUT IS READ IN THE FRAME, NOT IN THE CHANGE: a hover's attribute and a stream's chunk
// each invalidate it, and a read in the mutation's own callback forces one layout per write. THE
// REVERT: call `grew` from the observer — `2, 2` where `0, 1` is due.
test('a scroller reads its height once a frame, never in the change — 53.50', async () => {
    const log = element()
    let reads = 0
    Object.defineProperty(log, 'clientHeight', { get: () => 100 })
    Object.defineProperty(log, 'scrollHeight', {
        get: () => {
            reads++
            return 300
        },
    })
    const stop = bindPart(autoscroll().host, log)
    const row = log.appendChild(document.createElement('p'))
    await Promise.resolve()
    row.setAttribute('data-active', '')
    await Promise.resolve()
    const inTheChange = reads
    await frame()
    expect(`${inTheChange}, ${reads}`).toBe('0, 1')
    stop()
})

// 53.58 — A JUMP ENDS, so the scroll after it is the reader's: one made at the bottom already, which
// scrolls nothing, and one the reader catches partway. THE REVERT: hold `jumping` until a scroll reaches
// the bottom; the reader's own scroll up is taken for the jump's, `true` where `false` is due.
test('a jump that scrolls nothing, or is caught partway, leaves the reader to scroll — 53.58, 53.60', () => {
    for (const caught of [false, true]) {
        const log = element()
        Object.defineProperty(log, 'clientHeight', { get: () => 100 })
        Object.defineProperty(log, 'scrollHeight', { get: () => 500 })
        log.scrollTo = (() => {}) as typeof log.scrollTo
        const follow = autoscroll()
        const stop = bindPart(follow.host, log)
        log.scrollTop = caught ? 0 : 400
        follow.toBottom()
        log.scrollTop = 200
        log.dispatchEvent(new Event('scroll'))
        if (caught) log.dispatchEvent(new Event('scrollend'))
        expect(follow.following.get()).toBe(false)
        stop()
    }
})

// 53.58 — ONLY THE READER STOPS FOLLOWING. THE REVERTS: end the jump on any `scrollend`, and the one owed by
// the scroll before it stops following, `owed false`; ask the bottom as it now stands where the jump ended,
// and content that outran it does, `outrun false`.
test('a scroll the jump did not make, and content that outran it, stop no following — 53.58, 53.60', () => {
    const log = element()
    let height = 500
    Object.defineProperty(log, 'clientHeight', { get: () => 100 })
    Object.defineProperty(log, 'scrollHeight', { get: () => height })
    log.scrollTo = (() => {}) as typeof log.scrollTo
    const follow = autoscroll()
    const stop = bindPart(follow.host, log)
    log.scrollTop = 50
    follow.toBottom()
    log.dispatchEvent(new Event('scrollend'))
    log.scrollTop = 200
    log.dispatchEvent(new Event('scroll'))
    const owed = follow.following.get()
    height = 900
    log.scrollTop = 400
    log.dispatchEvent(new Event('scroll'))
    log.dispatchEvent(new Event('scrollend'))
    expect(`owed ${owed}, outrun ${follow.following.get()}`).toBe(
        'owed true, outrun true',
    )
    expect(log.scrollTop).toBe(900)
    stop()
})

// 53.58 — A JUMP CAUGHT AND TAKEN BACK TO WHERE IT STARTED is the reader's. THE REVERT: read the position it
// started at as nothing having moved; `following` stands and the next chunk drags the reader down.
test('a jump the reader takes back to where it started stops following — 53.58', () => {
    const log = element()
    Object.defineProperty(log, 'clientHeight', { get: () => 100 })
    Object.defineProperty(log, 'scrollHeight', { get: () => 500 })
    log.scrollTo = (() => {}) as typeof log.scrollTo
    const follow = autoscroll()
    const stop = bindPart(follow.host, log)
    log.scrollTop = 0
    follow.toBottom()
    for (const top of [150, 0]) {
        log.scrollTop = top
        log.dispatchEvent(new Event('scroll'))
    }
    log.dispatchEvent(new Event('scrollend'))
    expect(follow.following.get()).toBe(false)
    stop()
})
