// A TYPE LAID OUT OVER LINES IS THE TYPE AS SPELLED: only whitespace moves, so a page's markdown twin,
// which collapses it, reads REGISTRY's own text.

import { expect, test } from 'bun:test'

import REGISTRY from '../../../../docs/REGISTRY.md' with { type: 'text' }
import { formatType } from './formatType.ts'

const collapsed = (text: string) => text.replace(/\s+/g, ' ')

// THE REVERT: drop a member's `;` in `formatType`'s join, and every opened object is named.
test('a type laid out over lines collapses back to the type REGISTRY spells', () => {
    const changed: string[] = []
    let opened = 0
    for (const line of REGISTRY.split('\n')) {
        if (!line.startsWith('| `')) continue
        for (const [, span] of line.matchAll(/`([^`]+)`/g)) {
            const type = (span as string).replaceAll('\\|', '|')
            const laid = formatType(type)
            if (laid.includes('\n')) opened += 1
            if (collapsed(laid) !== collapsed(type))
                changed.push(type.slice(0, 80))
        }
    }
    expect(changed).toEqual([])
    expect(opened).toBeGreaterThan(0)
})

test('a long object opens a member to a line, a short one stays on its line', () => {
    expect(formatType('{ a: string }')).toBe('{ a: string }')
    expect(
        formatType(
            '{ readonly method?: string; readonly action?: string; readonly onsubmit: (event: Event) => void }',
        ),
    ).toBe(
        '{\n    readonly method?: string;\n    readonly action?: string;\n    readonly onsubmit: (event: Event) => void\n}',
    )
})
