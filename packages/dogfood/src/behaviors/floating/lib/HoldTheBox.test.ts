import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import { pressOn } from '../../../../tests/driveExamples.ts'
import HoldTheBox from './HoldTheBox.abide'

const panel = () => document.querySelector('[role=dialog]') as HTMLElement
const mover = () =>
    document.querySelector('[data-floating-mover]') as HTMLElement
const key = pressOn(mover)

// THE REVERT: drop `box` from the example's options, and the button leaves the panel where it stands.
test('the panel moves from its keys, and goes back from code — 53.117, 53.122', async () => {
    using _held = await mount(HoldTheBox({}))
    // The emulator lays nothing out: the panel stands 256 by 80 in a window 1000 by 800.
    const root = document.documentElement
    Object.defineProperty(root, 'clientWidth', {
        value: 1000,
        configurable: true,
    })
    Object.defineProperty(root, 'clientHeight', {
        value: 800,
        configurable: true,
    })
    try {
        window.dispatchEvent(new Event('resize'))
        panel().getBoundingClientRect = () =>
            ({ left: 100, top: 200, right: 356, bottom: 280 }) as DOMRect
        key('ArrowRight')
        expect(panel().getAttribute('style')).toBe(
            'inset:200px auto auto 110px;width:256px;height:80px;margin:0;box-sizing:border-box',
        )
        ;(document.querySelector('button') as HTMLButtonElement).click()
        flushSync()
        expect(panel().hasAttribute('style')).toBe(false)
    } finally {
        Reflect.deleteProperty(root, 'clientWidth')
        Reflect.deleteProperty(root, 'clientHeight')
    }
})
