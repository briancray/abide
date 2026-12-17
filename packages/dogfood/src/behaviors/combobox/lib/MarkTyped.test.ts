import { expect, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import { typeInto } from '../../../../tests/driveExamples.ts'
import MarkTyped from './MarkTyped.abide'

const input = () => document.querySelector('input') as HTMLInputElement

// 51.106 — WHAT WAS TYPED IS MARKED in each option listed, where the narrowing found it.
// THE REVERT: render the label whole in `MarkTyped` — no option carries a mark.
test('what was typed is marked in each option it lists — 51.106', async () => {
    using _picker = await mount(MarkTyped({}))
    typeInto(input(), 'APP')
    expect(
        [...document.querySelectorAll('[role=option]')].map((option) =>
            option.textContent?.trim(),
        ),
    ).toEqual(['Apple', 'Pineapple'])
    expect(
        [
            ...document.querySelectorAll(
                '[role=option] mark[data-combobox-match]',
            ),
        ].map((mark) => mark.textContent),
    ).toEqual(['App', 'app'])
})
