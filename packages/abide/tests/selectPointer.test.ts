// 51.194, 51.196 — `select`'s keys MOVE its active option off the one a pointer rests on (51.94).

import { expect, test } from 'bun:test'

import { flushSync, reactive, select } from '#shared'

const STAGES = ['Lead', 'Qualified', 'Won']

function standing() {
    const field = select({ items: STAGES, value: reactive('Lead') })
    const active = (): string | undefined =>
        STAGES.find((stage) => field.option(stage)['data-active'] === '')
    const key = (name: string): void => {
        ;(field.trigger.onkeydown as (event: KeyboardEvent) => void)(
            new KeyboardEvent('keydown', { key: name, cancelable: true }),
        )
        flushSync()
    }
    const rest = (stage: string): void => {
        ;(field.option(stage).onpointermove as () => void)()
        flushSync()
    }
    return { field, active, key, rest }
}

// THE REVERT: set the key moved to past the list; it is the one held already, so the pointer stands: `Won`.
test('a select opens on its pick, wherever a pointer last rested — 51.194', () => {
    const { active, key, rest } = standing()
    key('ArrowDown')
    rest('Won')
    expect(active()).toBe('Won')
    key('Escape')
    key('ArrowDown')
    expect(active()).toBe('Lead')
})

// THE REVERT: as above, in the typed key's arm; the pointer stands: `Won`.
test('a printable key moves a select off the option a pointer rests on — 51.196', () => {
    const { active, key, rest } = standing()
    key('ArrowDown')
    rest('Won')
    key('l')
    expect(active()).toBe('Lead')
})
