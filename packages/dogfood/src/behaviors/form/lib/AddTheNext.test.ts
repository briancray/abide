import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import AddTheNext from './AddTheNext.abide'
import HearTheAnswer from './HearTheAnswer.abide'

const add = async (name: string) => {
    const field = document.querySelector('input[name=name]') as HTMLInputElement
    field.value = name
    ;(document.querySelector('form') as HTMLFormElement).requestSubmit()
    await Bun.sleep(20)
    flushSync()
    return field
}

// 56.34, 56.35 — A SUCCESSFUL ADD STARTS THE FORM OVER for the next one: the field back as it rendered,
// and the answer handed on, so the page says what was added. THE REVERTS: drop `resetOnSuccess` — the
// name still reads 'Item 2'; drop `onsuccess` — Added still reads none.
test('a successful add starts the form over and says what it added', async () => {
    {
        using _form = await mount(AddTheNext({}))
        expect((await add('Item 2')).value).toBe('')
    }
    {
        using _form = await mount(HearTheAnswer({}))
        await add('Item 2')
        expect(document.querySelector('p')?.textContent).toBe('Added: Item 2')
    }
})
