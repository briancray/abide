import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import addValid from '../addValid.rpc.ts'
import CheckBeforeSending from './CheckBeforeSending.abide'

// Each field's message as shown, by the field it sits under.
const shown = () =>
    [...document.querySelectorAll<HTMLElement>('small:not([hidden])')].map(
        (message) => message.textContent?.trim(),
    )
const field = (name: string) =>
    document.querySelector(`input[name=${name}]`) as HTMLInputElement
const typed = (name: string, value: string) => {
    field(name).value = value
    field(name).dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
}
const submit = async () => {
    ;(document.querySelector('form') as HTMLFormElement).requestSubmit()
    await Bun.sleep(20)
    flushSync()
}

// 56.2, 56.4, 56.10 — A FORM THAT DOES NOT FIT SHOWS, FIELD BY FIELD, WHAT THE HANDLER'S REFUSAL SAYS:
// the amount, with the message the handler answers for the same values, and the name, which fits,
// with none. THE REVERT: never hide `error`'s element — the name's shows too.
test("a submit that does not fit shows field by field what the handler's refusal says", async () => {
    using _form = await mount(CheckBeforeSending({}))
    typed('name', 'Item 2')
    await submit()
    let refusal: unknown
    try {
        await addValid({ name: 'Item 2', amount: 0 })
    } catch (thrown) {
        refusal = thrown
    }
    const issues = addValid.isError(refusal, 'ValidationError')
        ? refusal.data
        : {}
    expect(issues.amount?.[0]).toBeString()
    expect(shown()).toEqual([issues.amount?.[0] as string])
})

// 56.6 — FOCUS LANDS ON THE FIRST FIELD WITH A MESSAGE, in the form's order: the name, not the
// amount. THE REVERT: drop `focusFirst` from the submit; focus stays where it was.
test('a refused submit moves focus to the first field with a message', async () => {
    using _form = await mount(CheckBeforeSending({}))
    await submit()
    expect(shown()).toHaveLength(2)
    expect(document.activeElement).toBe(field('name'))
    expect(field('name').getAttribute('aria-invalid')).toBe('true')
    expect(field('name').getAttribute('aria-describedby')).toBe(
        document.querySelector('small')?.id ?? '',
    )
})

// 56.7 — AN EDIT CHECKS AGAIN: a name typed in takes its message away, and the amount keeps its.
// THE REVERT: drop `oninput` from the form's element part; the name's message stands.
test('an edit checks the form again', async () => {
    using _form = await mount(CheckBeforeSending({}))
    await submit()
    typed('name', 'Item 2')
    expect(shown()).toHaveLength(1)
    expect(field('name').hasAttribute('aria-invalid')).toBe(false)
    expect(field('amount').getAttribute('aria-invalid')).toBe('true')
})

// 56.8, 16.38 — WITH NO SCRIPT THE FORM POSTS TO THE HANDLER ITSELF.
test('the form posts to the handler where no script runs', async () => {
    using _form = await mount(CheckBeforeSending({}))
    const element = document.querySelector('form') as HTMLFormElement
    expect(element.getAttribute('method')).toBe('post')
    expect(element.getAttribute('action')).toEndWith('/behaviors/form/addValid')
})
