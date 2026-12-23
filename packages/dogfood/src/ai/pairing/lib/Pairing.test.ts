// The page's pairing examples, each read of the pairing status answered by the docs app or by the
// test: unpaired, paired with a tool missing, a connection that takes too long, a visitor offline.

import { afterEach, expect, jest, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { type App, createApp } from '@abide/abide/server'
import { mount, settled } from '@abide/harness/abide'

import ChatOncePaired from './ChatOncePaired.abide'
import PairWithAClick from './PairWithAClick.abide'
import RetryWhenSlow from './RetryWhenSlow.abide'

const realFetch = globalThis.fetch
afterEach(() => {
    globalThis.fetch = realFetch
    window.dispatchEvent(new Event('online'))
    jest.useRealTimers()
})

// The page's requests, answered by the app as one browser's.
function servedBy(app: App) {
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
        app.fetch(
            input instanceof Request
                ? input
                : new Request(
                      new URL(String(input), 'http://docs.invalid/'),
                      init,
                  ),
            { caller: 'one-browser' },
        )) as typeof fetch
}

function answered(status: Record<string, unknown>) {
    globalThis.fetch = (async () =>
        Response.json(status)) as unknown as typeof fetch
}

const UNPAIRED = {
    paired: false,
    agent: undefined,
    canChange: false,
    missing: [],
    command: 'bunx @abide/bridge http://docs.invalid one',
    link: 'abide-bridge://pair?code=one',
    install: 'bunx @abide/bridge install',
}

const text = () => document.body.textContent?.replace(/\s+/g, ' ').trim()

// THE REVERT: render the chat outside the `paired` arm, and a textarea stands before any pairing.
test('unpaired: the command and the click, and no chat yet', async () => {
    await using app = await createApp()
    servedBy(app)
    using _click = await mount(PairWithAClick({}))
    using _chat = await mount(ChatOncePaired({}))
    await settled()
    expect(document.querySelector('pre')?.textContent).toMatch(
        /^bunx @abide\/bridge@\S+ http:\/\/docs.invalid \S+/,
    )
    const labels = [...document.querySelectorAll('button')].map(
        (button) => button.textContent,
    )
    expect(labels).toEqual(['Pair', 'Pair'])
    expect(document.querySelector('textarea')).toBeNull()
})

test('paired: the agent by name, the chat, and the tools it cannot use', async () => {
    answered({
        ...UNPAIRED,
        paired: true,
        agent: 'codex',
        missing: ['WebSearch'],
    })
    using _chat = await mount(ChatOncePaired({}))
    await settled()
    expect(text()).toContain('Connected to Codex. It cannot use WebSearch.')
    expect(document.querySelector('textarea')).not.toBeNull()
})

// THE REVERT: drop the timer, and a status that never answers reads connecting for good.
test('a connection that takes too long offers to try again, and trying again asks again', async () => {
    jest.useFakeTimers()
    let asked = 0
    let answer: (response: Response) => void = () => {}
    globalThis.fetch = (() => {
        asked += 1
        return new Promise<Response>((resolve) => {
            answer = resolve
        })
    }) as unknown as typeof fetch
    using _pairing = await mount(RetryWhenSlow({}))
    expect(text()).toBe('connecting')
    jest.advanceTimersByTime(5000)
    flushSync()
    expect(text()).toBe('Still connecting to your agent. Try again')
    const before = asked
    document.querySelector('button')?.click()
    flushSync()
    expect(asked).toBeGreaterThan(before)
    jest.useRealTimers()
    answer(Response.json(UNPAIRED))
    await settled()
    expect(text()).toBe('click')
})

// THE REVERT: drop the `offline` arm, and a visitor offline is shown the click that cannot pair.
test('a visitor offline is told so, and the step returns once they are back', async () => {
    answered(UNPAIRED)
    using _pairing = await mount(RetryWhenSlow({}))
    await settled()
    expect(text()).toBe('click')
    window.dispatchEvent(new Event('offline'))
    flushSync()
    expect(text()).toBe('You are offline. Pairing resumes once you are back.')
    window.dispatchEvent(new Event('online'))
    flushSync()
    expect(text()).toBe('click')
})
