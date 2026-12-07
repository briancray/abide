// 51.201 — `select`'s `input` part, the field it submits with a form, spread by hand: an attribute
// per string.

import { afterEach, expect, test } from 'bun:test'

import { flushSync, reactive, select } from '#shared'

afterEach(() => document.body.replaceChildren())

const ITEMS = ['Item 1', 'Item 2', 'Item 3']

// THE REVERT: answer every `input` a multiple select hands out with its first pick, and the form
// submits `Item 3` twice.
test('a form holding a multiple select submits each pick under its name, in the order picked — 51.201', () => {
    const picked = reactive<string[]>([])
    const choose = select({
        items: ITEMS,
        multiple: true,
        name: 'items',
        value: picked,
    })
    picked.set(['Item 3', 'Item 1'])
    flushSync()
    const form = document.createElement('form')
    for (const each of picked.get()) {
        const field = document.createElement('input')
        const part = choose.input(each) as Record<string, unknown>
        for (const name of Object.keys(part))
            if (typeof part[name] === 'string')
                field.setAttribute(name, part[name] as string)
        form.append(field)
    }
    document.body.append(form)
    expect(new FormData(form).getAll('items')).toEqual(['Item 3', 'Item 1'])
})
