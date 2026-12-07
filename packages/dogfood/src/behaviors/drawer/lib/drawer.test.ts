import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import SheetSettles from './SheetSettles.abide'
import SizeFromTheHandle from './SizeFromTheHandle.abide'

const drawer = () => document.querySelector('dialog') as HTMLDialogElement
const handle = () => document.querySelector('[role=separator]') as HTMLElement

function open() {
    ;(document.querySelector('button') as HTMLButtonElement).click()
    flushSync()
}

// THE REVERT: drop `max: 480`, and End has no end to go to — the handle reads 310.
test('the drawer opens from the edge and sizes from its handle', async () => {
    using _panel = await mount(SizeFromTheHandle({}))
    expect(drawer().getAttribute('data-side')).toBe('start')
    open()
    expect(drawer().open).toBe(true)
    // The emulator lays nothing out: the drawer stands 300px wide.
    drawer().getBoundingClientRect = () => ({ width: 300 }) as DOMRect
    // Its handle is on its right edge: moving right grows it.
    handle().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    flushSync()
    expect(drawer().getAttribute('style')).toBe('inline-size:310px')
    expect(drawer().querySelector('p')?.textContent).toBe('Size: 310')
    handle().dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }))
    flushSync()
    expect(handle().getAttribute('aria-valuenow')).toBe('480')
    handle().dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }))
    flushSync()
    expect(handle().getAttribute('aria-valuenow')).toBe('280')
})

// A pointer event at one instant, so a drag's speed carries it nowhere.
function pointer(type: string, clientY: number): void {
    const event = new PointerEvent(type, { clientY, button: 0, buttons: 1 })
    Object.defineProperty(event, 'timeStamp', { value: 0 })
    handle().dispatchEvent(event)
    flushSync()
}

// THE REVERT: size the sheet on every move instead of translating it, and the style reads a
// `block-size` that changes per move with no `transform`.
test('the sheet follows a drag by a transform, and a tap steps it', async () => {
    Object.defineProperty(globalThis, 'innerHeight', {
        configurable: true,
        value: 800,
    })
    using _sheet = await mount(SheetSettles({}))
    open()
    expect(drawer().open).toBe(true)
    // The emulator lays nothing out: the sheet stands at half the screen.
    drawer().getBoundingClientRect = () => ({ height: 400 }) as DOMRect
    // A tap on the handle steps it to nearly all of the screen, and another back to half.
    pointer('pointerdown', 500)
    pointer('pointerup', 500)
    expect(drawer().getAttribute('style')).toBe('block-size:720px')
    pointer('pointerdown', 500)
    pointer('pointerup', 500)
    expect(drawer().getAttribute('style')).toBe('block-size:400px')
    // Dragged up, it stands at its tallest once and follows by a transform alone.
    pointer('pointerdown', 400)
    pointer('pointermove', 350)
    expect(drawer().getAttribute('style')).toBe(
        'block-size:720px;transform:translateY(270px)',
    )
    expect(drawer().hasAttribute('data-following')).toBe(true)
    pointer('pointermove', 150)
    expect(drawer().getAttribute('style')).toBe(
        'block-size:720px;transform:translateY(70px)',
    )
    // Let go at 650, nearest nearly all of it; the emulator runs no transition, so it is sized at once.
    pointer('pointerup', 150)
    expect(drawer().getAttribute('style')).toBe('block-size:720px')
    expect(drawer().hasAttribute('data-following')).toBe(false)
})
