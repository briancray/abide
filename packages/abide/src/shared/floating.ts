// 53.117-53.126 — A PANEL MOVED AND SIZED OVER THE PAGE, which stays in use behind it: parts an app
// spreads onto a panel, the button that moves it and the grips that size it. The panel is measured once
// as a drag or a key begins and each move is computed from there, so a pointer moving reads no layout
// and one that ran past a bound and came back leaves the panel where it would have been.
//
// THE BOX IS KEPT AS IT WAS PUT and fitted to the window as it is drawn, so a window made smaller and
// larger again finds the panel where it stood.

import { checkParts } from './checkParts.ts'
import { type Live, live } from './live.ts'
import { madeId } from './madeId.ts'
import { type Bindable, bindable } from './reactive/bindable.ts'
import { type Reactive, reactive } from './reactive/index.ts'
import type { Disposer } from './reactive/watch.ts'

/** Where a panel stands: the pixels of each of its edges from the window's left or top. */
export type FloatingBox = {
    readonly left: number
    readonly top: number
    readonly right: number
    readonly bottom: number
}

/** The side or the corner of a panel a grip stands on. */
export type FloatingSide =
    | 'top'
    | 'right'
    | 'bottom'
    | 'left'
    | 'top-left'
    | 'top-right'
    | 'bottom-left'
    | 'bottom-right'

/** Where the panel stands, the bounds it keeps to, how far a key moves it, and its name. */
export type FloatingOptions = {
    /** The base its parts' ids are derived from; unique on the page. One is made where none is given. */
    id?: string | undefined
    /** Where the panel stands, or `undefined` for where the app's own CSS puts it: a `Reactive` to read and set. Held by the parts, and handed back as `box`, where none is given. */
    box?: Bindable<FloatingBox | undefined> | undefined
    /** The fewest pixels wide a grip or a key makes it. `160` by default; a function is read live. */
    minWidth?: Live<number> | undefined
    /** The fewest pixels tall a grip or a key makes it. `120` by default; a function is read live. */
    minHeight?: Live<number> | undefined
    /** The pixels it keeps between itself and the window's edges. `16` by default; a function is read live. */
    inset?: Live<number> | undefined
    /** The pixels an arrow key moves it. `10` by default; a function is read live. */
    step?: Live<number> | undefined
    /** The panel's accessible name; a function is read live. */
    label?: Live<string> | undefined
}

type Drags = {
    readonly onpointerdown: (event: PointerEvent) => void
    readonly onpointermove: (event: PointerEvent) => void
    readonly onpointerup: (event: PointerEvent) => void
    readonly onpointercancel: (event: PointerEvent) => void
    readonly ondblclick: () => void
}

/** The parts `floating` hands back: `<div {...chat.panel}>`, `<button {...chat.mover}>`. */
export type Floating = {
    /** The base its parts' ids are derived from. */
    readonly id: string
    /** The panel's attributes: a dialog beside the page, standing at `box`. */
    readonly panel: {
        readonly id: string
        readonly role: 'dialog'
        readonly 'aria-label': string | undefined
        readonly 'data-floating-panel': ''
        readonly 'data-placed': '' | undefined
        readonly 'data-dragging': '' | undefined
        readonly style: string | undefined
        readonly 'bind:element': (element: Element) => Disposer
    }
    /** The attributes of the button that moves it, and with Shift and an arrow key sizes it. */
    readonly mover: Drags & {
        readonly type: 'button'
        readonly 'data-floating-mover': ''
        readonly 'aria-describedby': string
        readonly onkeydown: (event: KeyboardEvent) => void
    }
    /** The attributes of the element saying which keys move and size it. */
    readonly description: {
        readonly id: string
        readonly 'data-floating-description': ''
    }
    /** The attributes of the grip on `side`, sizing the panel from there. */
    grip(side: FloatingSide): Drags & {
        readonly 'data-floating-grip': ''
        readonly 'data-side': FloatingSide
        readonly 'aria-hidden': 'true'
    }
    /** Where the panel stands, `undefined` for where the app's own CSS puts it; written, it moves there. */
    readonly box: Reactive<FloatingBox | undefined>
}

// Which edges of the panel a drag or a key carries.
type Carried = {
    readonly left: boolean
    readonly top: boolean
    readonly right: boolean
    readonly bottom: boolean
}
const WHOLE: Carried = { left: true, top: true, right: true, bottom: true }
const FAR_CORNER: Carried = {
    left: false,
    top: false,
    right: true,
    bottom: true,
}

type Size = { readonly width: number; readonly height: number }

/** A panel the reader moves about the window and sizes from its sides, as parts to spread. */
export function floating(options: FloatingOptions = {}): Floating {
    const box =
        bindable(options.box) ?? reactive<FloatingBox | undefined>(undefined)
    const id = options.id ?? madeId('floating')
    const panelId = `${id}-panel`
    const descriptionId = `${id}-description`
    if (process.env.NODE_ENV !== 'production') checkParts('floating', id)
    const inset = () => live(options.inset) ?? 16
    const dragging = reactive(false)
    // The window's size while the panel is in one. `undefined` until then, so what hydrates is what
    // the server wrote.
    const viewport = reactive<Size | undefined>(undefined)

    /** The panel's box as drawn, in whole pixels, so what a drag adds never moves an edge it does not carry. */
    const measured = (): FloatingBox | undefined => {
        const drawn = document.getElementById(panelId)?.getBoundingClientRect()
        return drawn === undefined
            ? undefined
            : {
                  left: Math.round(drawn.left),
                  top: Math.round(drawn.top),
                  right: Math.round(drawn.right),
                  bottom: Math.round(drawn.bottom),
              }
    }

    // 53.118, 53.120 — `from` with the edges `carried` moved by `x` and `y`, within the bounds.
    const carry = (
        from: FloatingBox,
        carried: Carried,
        x: number,
        y: number,
    ): FloatingBox => {
        const { width, height } = viewport.peek() ?? windowSize()
        const [left, right] = carrySpan(
            from.left,
            from.right,
            carried.left,
            carried.right,
            Math.round(x),
            live(options.minWidth) ?? 160,
            inset(),
            width - inset(),
        )
        const [top, bottom] = carrySpan(
            from.top,
            from.bottom,
            carried.top,
            carried.bottom,
            Math.round(y),
            live(options.minHeight) ?? 120,
            inset(),
            height - inset(),
        )
        return { left, top, right, bottom }
    }

    let drag:
        | {
              pointer: number
              x: number
              y: number
              from: FloatingBox
              /** What `box` held as it began, which Escape puts back. */
              before: FloatingBox | undefined
              moved: boolean
          }
        | undefined
    const endDrag = (): void => {
        if (drag === undefined) return
        drag = undefined
        dragging.set(false)
        removeEventListener('keydown', abandon, true)
    }
    // 53.124 — heard ahead of the page, so an Escape that ends a drag closes nothing else.
    const abandon = (event: KeyboardEvent): void => {
        if (event.key !== 'Escape' || drag === undefined) return
        event.preventDefault()
        event.stopImmediatePropagation()
        const { before, moved } = drag
        endDrag()
        if (moved) box.set(before)
    }

    const drags = (carried: Carried): Drags => ({
        onpointerdown: (event) => {
            if (event.button !== 0 || drag !== undefined) return
            const from = measured()
            if (from === undefined) return
            ;(event.currentTarget as Element).setPointerCapture?.(
                event.pointerId,
            )
            drag = {
                pointer: event.pointerId,
                x: event.clientX,
                y: event.clientY,
                from,
                before: box.peek(),
                moved: false,
            }
            dragging.set(true)
            addEventListener('keydown', abandon, true)
        },
        onpointermove: (event) => {
            if (drag === undefined || event.pointerId !== drag.pointer) return
            const x = event.clientX - drag.x
            const y = event.clientY - drag.y
            // A press alone places nothing: a browser may send a move that went nowhere.
            if (!drag.moved && x === 0 && y === 0) return
            drag.moved = true
            box.set(carry(drag.from, carried, x, y))
        },
        onpointerup: (event) => {
            if (event.pointerId === drag?.pointer) endDrag()
        },
        onpointercancel: (event) => {
            if (event.pointerId === drag?.pointer) endDrag()
        },
        // 53.123
        ondblclick: () => {
            box.set(undefined)
        },
    })

    return {
        id,
        panel: {
            id: panelId,
            role: 'dialog',
            get 'aria-label'() {
                return live(options.label)
            },
            'data-floating-panel': '',
            get 'data-placed'() {
                return box.get() === undefined ? undefined : ''
            },
            get 'data-dragging'() {
                return dragging.get() ? '' : undefined
            },
            // 53.117, 53.121 — the box, fitted to the window as it is drawn (49.5). `inset` whole, so
            // a `right` or a `bottom` the app placed it by does not outrank these, and no margin, which
            // would stand it off the box it is measured at, further at each move.
            get style() {
                const placed = box.get()
                if (placed === undefined) return undefined
                const size = viewport.get()
                const { left, top, right, bottom } =
                    size === undefined ? placed : fitted(placed, size, inset())
                return `inset:${top}px auto auto ${left}px;width:${right - left}px;height:${bottom - top}px;margin:0;box-sizing:border-box`
            },
            'bind:element': (): Disposer => {
                const resized = () => viewport.set(windowSize())
                resized()
                addEventListener('resize', resized, { passive: true })
                return () => {
                    removeEventListener('resize', resized)
                    endDrag()
                }
            },
        },
        mover: {
            type: 'button',
            'data-floating-mover': '',
            'aria-describedby': descriptionId,
            ...drags(WHOLE),
            // 53.122
            onkeydown: (event) => {
                if (event.altKey || event.ctrlKey || event.metaKey) return
                const step = live(options.step) ?? 10
                let x = 0
                let y = 0
                if (event.key === 'ArrowLeft') x = -step
                else if (event.key === 'ArrowRight') x = step
                else if (event.key === 'ArrowUp') y = -step
                else if (event.key === 'ArrowDown') y = step
                else return
                event.preventDefault()
                const from = drag === undefined ? measured() : undefined
                if (from !== undefined)
                    box.set(
                        carry(from, event.shiftKey ? FAR_CORNER : WHOLE, x, y),
                    )
            },
        },
        description: { id: descriptionId, 'data-floating-description': '' },
        grip: (side) => ({
            'data-floating-grip': '',
            'data-side': side,
            'aria-hidden': 'true',
            ...drags({
                left: side.endsWith('left'),
                top: side.startsWith('top'),
                right: side.endsWith('right'),
                bottom: side.startsWith('bottom'),
            }),
        }),
        box,
    }
}

/** The window's size inside its scrollbars. */
function windowSize(): Size {
    const { clientWidth, clientHeight } = document.documentElement
    return { width: clientWidth, height: clientHeight }
}

/** One axis of `carry`: a span moved whole, or one end of it, kept from `low` to `high`. */
function carrySpan(
    start: number,
    end: number,
    startCarried: boolean,
    endCarried: boolean,
    by: number,
    least: number,
    low: number,
    high: number,
): [number, number] {
    if (startCarried && endCarried) {
        // Wider than the room, its start keeps to `low`.
        const moved = Math.max(low, Math.min(start + by, high - (end - start)))
        return [moved, moved + end - start]
    }
    if (startCarried)
        return [Math.max(low, Math.min(start + by, end - least)), end]
    if (endCarried)
        return [start, Math.max(start + least, Math.min(end + by, high))]
    return [start, end]
}

/** `box` brought wholly inside a window of `size`, `inset` clear of its edges, and no larger than fits. */
function fitted(box: FloatingBox, size: Size, inset: number): FloatingBox {
    const width = Math.min(box.right - box.left, size.width - 2 * inset)
    const height = Math.min(box.bottom - box.top, size.height - 2 * inset)
    const left = Math.max(inset, Math.min(box.left, size.width - inset - width))
    const top = Math.max(inset, Math.min(box.top, size.height - inset - height))
    return { left, top, right: left + width, bottom: top + height }
}
