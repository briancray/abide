// 44.15, 44.29 — ANTIGRAVITY HELD TO WHAT A SITE WAS GIVEN, its own way: `fixtures/fakeAntigravity.ts` plays
// `agy acp`, so what is checked is what the bridge starts it with, answers it and reports of it. What Codex
// is held to alike is in `rpcAgents.test.ts`.

import { expect, test } from 'bun:test'

import { scriptedBridge } from './fixtures/scriptedBridge.ts'

const FAKE = './fakeAntigravity.ts'

test('a turn runs with the site’s tools alone — 44.15', async () => {
    using bridge = scriptedBridge('antigravity', FAKE)
    const { text, calls, events, failed } = await bridge.turn('look up', {
        config: { systemPrompt: 'Be brief.', antigravity: { model: 'named' } },
    })
    expect(failed).toBeUndefined()
    expect(calls).toEqual(['lookup'])
    expect(text).toStartWith('found')
    // 44.2, 44.11 — the Messages API's events, whichever agent answers.
    expect(events.map(({ type }) => type)).toEqual([
        'message_start',
        'content_block_start',
        'content_block_delta',
        'content_block_stop',
        'message_delta',
        'message_stop',
        'tool_result',
        'message_start',
        'content_block_start',
        'content_block_delta',
        'content_block_delta',
        'content_block_stop',
        'message_delta',
        'message_stop',
    ])
    expect(events.at(-2)).toMatchObject({
        delta: { stop_reason: 'end_turn' },
        usage: {
            input_tokens: 6,
            cache_read_input_tokens: 4,
            output_tokens: 3,
        },
    })
    const [started] = (await bridge.log()) as {
        args: string[]
        agent: string
        tools: string[]
        settings: { permissions: { deny: string[] } }
    }[]
    expect(started?.args).toContain('--agent')
    expect(started?.agent).toContain('excludeDefaultComponents: true')
    expect(started?.agent).toContain('\ntools: []\n')
    expect(started?.agent).toContain('Be brief.')
    expect(started?.tools).toEqual(['lookup'])
    expect(started?.settings.permissions.deny).toContain('command(*)')
})

// 44.29 — THE REVERT: hand every tool on whatever its name's length, and nothing is said of it.
test('a tool whose name Antigravity can’t take is said — 44.29', async () => {
    const long = `find_${'x'.repeat(60)}`
    using bridge = scriptedBridge('antigravity', FAKE, {
        tools: ['lookup', long],
    })
    const { said } = await bridge.turn('look up')
    expect(said).toEqual([expect.stringContaining(`can’t be given ${long}`)])
})
