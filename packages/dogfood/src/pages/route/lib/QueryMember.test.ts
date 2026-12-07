import { afterEach, expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import QueryMember from './QueryMember.abide'

const selected = () =>
    document.querySelector('[aria-selected="true"]')?.textContent

afterEach(() => {
    history.replaceState(null, '', location.pathname)
})

// 30.41, 30.42 — THE OPEN TAB IS READ FROM THE ADDRESS: `?view=b` opens on b, no `view` on the default,
// and a pick writes the address back. THE REVERT: hand `tabs` a plain `'a'` — b is never open from the
// address, `a` where `b` is due.
test('the open tab is read from the address — 30.41', async () => {
    {
        using _member = await mount(QueryMember({}))
        expect(selected()).toBe('a')
    }
    history.replaceState(null, '', `${location.pathname}?view=b`)
    using _member = await mount(QueryMember({}))
    expect(selected()).toBe('b')
    ;(document.querySelector('[role="tab"]') as HTMLElement).click()
    flushSync()
    expect(selected()).toBe('a')
    expect(document.querySelector('p')?.textContent).toBe('Address: none')
})
