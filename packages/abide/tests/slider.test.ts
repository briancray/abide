// 51.86 — `slider`'s thumb, its keys pressed as a browser would.

import { expect, test } from 'bun:test'

import { flushSync, format, reactive, slider } from '#shared'

// 51.86 — A THUMB STOPS AT A WHOLE NUMBER OF STEPS, written in the step's own decimals: a step of a
// tenth up from six tenths is seven tenths, not the float their sum makes, which would reach a handler
// as an arg and a key. THE REVERT: drop `stepRounded` from `valueOf` — `0.7000000000000001`.
test('a thumb steps to a value written in the step’s decimals — 51.86', () => {
    const avoid = reactive(0.6)
    const highways = slider({
        label: 'Avoid highways',
        min: 0,
        max: 1,
        step: 0.1,
        value: avoid,
    })
    ;(highways.thumb.onkeydown as (event: KeyboardEvent) => void)(
        new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }),
    )
    flushSync()
    expect(avoid.get()).toBe(0.7)
    expect(highways.thumb['aria-valuenow']).toBe(0.7)
})

// 51.88 — A PRESS IS THE MAIN BUTTON'S. THE REVERT: drop the `button` check from `press`; the right
// button's reads 75 where 20 is due.
test('a press of another button moves no thumb — 51.88', () => {
    const value = reactive(20)
    const volume = slider({ label: 'Volume', min: 0, max: 100, value })
    const track = document.createElement('div')
    track.getBoundingClientRect = () =>
        DOMRect.fromRect({ x: 0, y: 0, width: 100, height: 10 })
    track.addEventListener(
        'pointerdown',
        volume.track.onpointerdown as (event: PointerEvent) => void,
    )
    document.body.append(track)
    const press = (button: number): number | undefined => {
        track.dispatchEvent(
            new PointerEvent('pointerdown', { button, clientX: 75 }),
        )
        flushSync()
        return value.get()
    }
    expect(press(2)).toBe(20)
    expect(press(0)).toBe(75)
    track.remove()
})

// 51.85 — EACH THUMB READS ITS VALUE AS `format` WRITES IT, money here. THE REVERT: write
// `aria-valuetext` with `format.number` whatever `format` is given, and the high thumb reads `45,000`.
test('each thumb reads its value as format writes it — 51.85', () => {
    const amount = slider({
        label: 'Amount',
        range: true,
        min: 0,
        max: 50000,
        value: reactive<[number, number]>([0, 50000]),
        format: (value) => format.money(value, { maximumFractionDigits: 0 }),
    })
    ;(amount.end(1).thumb.onkeydown as (event: KeyboardEvent) => void)(
        new KeyboardEvent('keydown', { key: 'PageDown', cancelable: true }),
    )
    flushSync()
    expect([
        amount.end(0).thumb['aria-valuetext'],
        amount.end(1).thumb['aria-valuetext'],
    ]).toEqual(['$0', '$45,000'])
})

// 51.91 — ONE THUMB IS A FIELD of the form its hidden input is in. THE REVERT: leave `name` off the
// input part, and the form submits nothing under it — `[]` where `['55']` is due.
test('a form holding a one-thumb slider submits its value under its name — 51.91', () => {
    const value = reactive(50)
    const level = slider({ label: 'Level', name: 'level', step: 5, value })
    ;(level.thumb.onkeydown as (event: KeyboardEvent) => void)(
        new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }),
    )
    flushSync()
    const form = document.createElement('form')
    const input = document.createElement('input')
    for (const [name, part] of Object.entries(level.input))
        if (part !== undefined) input.setAttribute(name, String(part))
    form.append(input)
    expect(new FormData(form).getAll('level')).toEqual(['55'])
})
