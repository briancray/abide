import { expect, test } from 'bun:test'

import { flushSync, reactive } from '@abide/abide'
import { measure, mount, settled } from '@abide/harness/abide'

import Counter from './Counter.abide'
import Navigate from './Navigate.abide'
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
