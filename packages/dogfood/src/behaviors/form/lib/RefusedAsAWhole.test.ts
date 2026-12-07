import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import RefusedAsAWhole from './RefusedAsAWhole.abide'

// 56.13 — A REFUSAL THAT NAMES NO FIELD IS THE FORM'S OWN MESSAGE: a name already held is a 409 with
// no issues, shown under the form rather than beside a field. THE REVERT: answer only the issues
// under `''` — the form's message stays hidden.
test("a name already held is refused as the form's own message", async () => {
    using _form = await mount(RefusedAsAWhole({}))
    const message = document.querySelector('p') as HTMLElement
    expect(message.hidden).toBe(true)
    ;(document.querySelector('form') as HTMLFormElement).requestSubmit()
    await Bun.sleep(20)
    flushSync()
    expect(message.hidden).toBe(false)
    expect(message.textContent).toBe('Something of that name exists already.')
    expect(
        (document.querySelector('input[name=name]') as HTMLInputElement).value,
    ).toBe('Item 1')
})
