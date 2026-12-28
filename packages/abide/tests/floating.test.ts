// 53.117-53.126 — `floating`, its parts driven as a browser would: a pointer pressed, moved and let go,
// and keys. The emulator lays nothing out, so the window's size is answered here, and the panel's own
// box is read back off the style it wrote.

import { afterEach, expect, test } from 'bun:test'

import { flushSync, reactive } from '#shared'
import {
    floating,
    type FloatingBox,
    type FloatingOptions,
} from '#shared/floating.ts'

const root = document.documentElement
const disposers: (() => void)[] = []
afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose()
    document.body.replaceChildren()
    Reflect.deleteProperty(root, 'clientWidth')
    Reflect.deleteProperty(root, 'clientHeight')
})

function windowOf(width: number, height: number) {
    Object.defineProperty(root, 'clientWidth', {
        value: width,
        configurable: true,
    })
    Object.defineProperty(root, 'clientHeight', {
        value: height,
        configurable: true,
    })
    window.dispatchEvent(new Event('resize'))
    flushSync()
}

const HOME: FloatingBox = { left: 300, top: 200, right: 600, bottom: 400 }

// A panel of 300 by 200 at 300,200 in a window 1000 by 800, bound as a page binds it.
function standing(options: FloatingOptions = {}) {
    windowOf(1000, 800)
    const parts = floating(options)
    const panel = document.createElement('div')
    panel.id = parts.panel.id
    const drawn = (): FloatingBox => {
        const found =
            /^inset:(\S+)px auto auto (\S+)px;width:(\S+)px;height:(\S+)px/.exec(
                parts.panel.style ?? '',
            )
        if (found === null) return HOME
        const [top, left, width, height] = found.slice(1).map(Number) as [
            number,
            number,
            number,
            number,
        ]
        return { left, top, right: left + width, bottom: top + height }
    }
    panel.getBoundingClientRect = () => drawn() as DOMRect
    document.body.append(panel)
    disposers.push(parts.panel['bind:element'](panel) as () => void)
    const spread = (part: object) => {
        const element = document.createElement('button')
        for (const [name, listener] of Object.entries(part))
            if (name.startsWith('on'))
                element.addEventListener(
                    name.slice(2),
                    listener as EventListener,
                )
        panel.append(element)
        const send = (event: Event) => {
            element.dispatchEvent(event)
            flushSync()
        }
        const pointer = (type: string, x = 0, y = 0, pointerId = 1) =>
            send(
                new PointerEvent(type, {
                    clientX: x,
                    clientY: y,
                    button: 0,
                    pointerId,
                }),
            )
        const key = (name: string, init: KeyboardEventInit = {}) =>
            send(
                new KeyboardEvent('keydown', {
                    key: name,
                    bubbles: true,
                    cancelable: true,
                    ...init,
                }),
            )
        return { send, pointer, key }
    }
    return { parts, drawn, spread, mover: spread(parts.mover) }
}

// THE REVERT: carry every edge from a grip, and the left one moves the panel's right edge to 550 too.
test('the mover carries the panel whole and a grip the edges it names — 53.117, 53.118', () => {
    const { parts, spread, mover } = standing()
    expect(parts.panel.style).toBeUndefined()
    mover.pointer('pointerdown', 10, 10)
    mover.pointer('pointermove', 60, 30)
    mover.pointer('pointerup')
    expect(parts.panel.style).toBe(
        'inset:220px auto auto 350px;width:300px;height:200px;margin:0;box-sizing:border-box',
    )
    const edges = {
        left: { left: -50 },
        right: { right: -50 },
        top: { top: -20 },
        bottom: { bottom: -20 },
        'top-left': { left: -50, top: -20 },
        'bottom-right': { right: -50, bottom: -20 },
        'top-right': { right: -50, top: -20 },
        'bottom-left': { left: -50, bottom: -20 },
    } as const
    for (const [side, moved] of Object.entries(edges)) {
        parts.box.set(HOME)
        const grip = spread(parts.grip(side as keyof typeof edges))
        grip.pointer('pointerdown', 100, 100)
        grip.pointer('pointermove', 50, 80)
        grip.pointer('pointerup')
        const expected: Record<string, number> = { ...HOME }
        for (const [edge, by] of Object.entries(moved))
            expected[edge] = (expected[edge] as number) + by
        expect({ side, box: parts.box.get() }).toEqual({
            side,
            box: expected as FloatingBox,
        })
    }
})

// THE REVERT: compute each move from the last — `drag.from` set to what each wrote — and the panel
// stays against the far bound, `left` 684, rather than back at 300.
test('a drag past a bound and back leaves the panel where the pointer does — 53.118, 53.120', () => {
    const { parts, spread, mover } = standing({ minWidth: 200, minHeight: 150 })
    mover.pointer('pointerdown', 400, 300)
    mover.pointer('pointermove', -600, -700)
    expect(parts.box.get()).toEqual({
        left: 16,
        top: 16,
        right: 316,
        bottom: 216,
    })
    mover.pointer('pointermove', 4000, 3000)
    expect(parts.box.get()).toEqual({
        left: 684,
        top: 584,
        right: 984,
        bottom: 784,
    })
    mover.pointer('pointermove', 400, 300)
    expect(parts.box.get()).toEqual(HOME)
    mover.pointer('pointerup')
    const near = spread(parts.grip('top-left'))
    near.pointer('pointerdown', 0, 0)
    near.pointer('pointermove', 900, 900)
    expect(parts.box.get()).toEqual({ ...HOME, left: 400, top: 250 })
    near.pointer('pointermove', -900, -900)
    expect(parts.box.get()).toEqual({ ...HOME, left: 16, top: 16 })
    near.pointer('pointerup')
    parts.box.set(HOME)
    const far = spread(parts.grip('bottom-right'))
    far.pointer('pointerdown', 0, 0)
    far.pointer('pointermove', -900, -900)
    expect(parts.box.get()).toEqual({ ...HOME, right: 500, bottom: 350 })
    far.pointer('pointermove', 900, 900)
    expect(parts.box.get()).toEqual({ ...HOME, right: 984, bottom: 784 })
})

// THE REVERT: drop the `moved` guard, and a press that goes nowhere places the panel at HOME.
test('a press that moves nowhere places nothing, and a second pointer is not the drag — 53.119', () => {
    const { parts, mover } = standing()
    mover.pointer('pointerdown', 10, 10)
    mover.pointer('pointermove', 10, 10)
    mover.pointer('pointermove', 90, 90, 2)
    mover.pointer('pointerup', 90, 90, 2)
    expect(parts.panel['data-dragging']).toBe('')
    mover.pointer('pointerup', 10, 10)
    expect([parts.box.get(), parts.panel['data-dragging']]).toEqual([
        undefined,
        undefined,
    ])
})

// THE REVERT: drop the `resize` listener, and the panel is drawn at 684 in a window 500 wide.
test('a smaller window draws the panel inside it, and a larger one finds it where it was put — 53.121', () => {
    const put = { left: 684, top: 584, right: 984, bottom: 784 }
    const { parts, drawn } = standing({
        box: reactive<FloatingBox | undefined>(put),
    })
    expect(drawn()).toEqual(put)
    windowOf(500, 150)
    expect(drawn()).toEqual({ left: 184, top: 16, right: 484, bottom: 134 })
    expect(parts.box.get()).toEqual(put)
    windowOf(1000, 800)
    expect(drawn()).toEqual(put)
})

// THE REVERT: carry the near corner with Shift, and the panel's left edge moves for its right.
test('arrows move the panel, with Shift its far corner, and with another modifier nothing — 53.122', () => {
    const { parts, mover } = standing({ step: 20 })
    mover.key('ArrowRight')
    mover.key('ArrowUp')
    expect(parts.box.get()).toEqual({
        left: 320,
        top: 180,
        right: 620,
        bottom: 380,
    })
    parts.box.set(HOME)
    mover.key('ArrowLeft', { shiftKey: true })
    mover.key('ArrowDown', { shiftKey: true })
    expect(parts.box.get()).toEqual({ ...HOME, right: 580, bottom: 420 })
    mover.key('ArrowLeft', { altKey: true })
    mover.key('ArrowLeft', { metaKey: true })
    mover.key('ArrowLeft', { ctrlKey: true })
    expect(parts.box.get()).toEqual({ ...HOME, right: 580, bottom: 420 })
})

// THE REVERT: hear Escape without `stopImmediatePropagation`, and the page's own listener hears it too:
// `heard` is 1, not 0.
test('Escape ends a drag where it began and goes no further, and a double click puts the panel back — 53.123, 53.124', () => {
    const { parts, mover } = standing()
    let heard = 0
    const listen = () => heard++
    document.addEventListener('keydown', listen)
    disposers.push(() => document.removeEventListener('keydown', listen))
    mover.pointer('pointerdown', 0, 0)
    mover.pointer('pointermove', 50, 50)
    expect(parts.panel['data-placed']).toBe('')
    mover.key('Escape')
    expect([
        parts.box.get(),
        parts.panel['data-dragging'],
        parts.panel['data-placed'],
        heard,
    ]).toEqual([undefined, undefined, undefined, 0])
    mover.pointer('pointermove', 90, 90)
    expect(parts.box.get()).toBeUndefined()
    // No drag, no claim on the key.
    mover.key('Escape')
    expect(heard).toBe(1)
    parts.box.set(HOME)
    mover.send(new MouseEvent('dblclick'))
    expect(parts.box.get()).toBeUndefined()
})

// THE REVERT: drop `endDrag` from the panel's disposer, and `data-dragging` stays on a panel taken away
// mid-drag, its Escape listener with it.
test('a panel taken away mid-drag ends it, and its parts are named — 53.125, 53.126', () => {
    const { parts, mover } = standing({ id: 'chat', label: 'Chat' })
    expect([
        parts.panel.role,
        parts.panel['aria-label'],
        parts.mover['aria-describedby'],
        parts.description.id,
    ]).toEqual(['dialog', 'Chat', 'chat-description', 'chat-description'])
    const grip = parts.grip('top-left')
    expect([grip['data-side'], grip['aria-hidden']]).toEqual([
        'top-left',
        'true',
    ])
    mover.pointer('pointerdown', 0, 0)
    disposers.splice(0, 1)[0]?.()
    flushSync()
    expect(parts.panel['data-dragging']).toBeUndefined()
})
