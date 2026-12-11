import { expect, test } from 'bun:test'

import { flushSync, reactive } from '@abide/abide'
import { measure, mount, settled } from '@abide/harness/abide'

import Counter from './Counter.abide'
import Navigate from './Navigate.abide'
import Shown, { show } from './Shown.abide'
import SignIn from './SignIn.abide'

const button = () => document.querySelector('button') as HTMLButtonElement
const lines = () =>
    [...document.querySelectorAll('p')].map((line) => line.textContent)

// THE REVERT: render the server's markup and skip the hydration, and the press reaches no listener —
// `Count: 0` stays, with no text written.
test('a press reaches the listener a person presses, and rewrites one text — 38.119', async () => {
    const count = reactive(0)
    using _counter = await mount(Counter({ count }))
    const work = measure(() => {
        button().click()
        flushSync()
    })
    expect(lines()).toEqual(['Count: 1'])
    expect(count.get()).toBe(1)
    expect(work.nodesCreated).toBe(0)
})

test('a press navigates, and the test reads where it went — 38.211', async () => {
    using _navigate = await mount(Navigate({}))
    button().click()
    flushSync()
    expect(location.pathname).toBe('/testing/settled')
    expect(lines()).toEqual(['Address: /testing/settled'])
})

// THE REVERT: have `within` read the request scope alone, and the mount throws "principal() was
// called outside a request".
test('a press signs the mounted page in, and another signs it out — 38.212', async () => {
    using _signIn = await mount(SignIn({}))
    button().click()
    await settled()
    expect(lines()).toEqual(['Signed in: yes'])
    button().click()
    await settled()
    expect(lines()).toEqual(['Signed in: no'])
})

// 34.33 — WHAT A `<script module>` EXPORTS IS THE BINDING THE MOUNTED COMPONENT READS, so a test's call
// reaches it. THE REVERT: drop `withSharedModule` from the browser module `abideModules` loads outside
// a bundle — the block is evaluated a second time there, and the line stays `Shown: no`.
test('a test calls what the component exports, and the component shows it — 34.33', async () => {
    using _shown = await mount(Shown({}))
    expect(lines()).toEqual(['Shown: no'])
    show()
    flushSync()
    expect(lines()).toEqual(['Shown: yes'])
})
