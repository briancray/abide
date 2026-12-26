// 44.15 — CODEX HELD TO WHAT A SITE WAS GIVEN, its own way: `fixtures/fakeCodex.ts` plays the app server, so
// what is checked is what the bridge asks of it, answers it and reports of it. What Antigravity is held to
// alike is in `rpcAgents.test.ts`.

import { expect, test } from 'bun:test'

import { scriptedBridge } from './fixtures/scriptedBridge.ts'

const FAKE = './fakeCodex.ts'

test('a turn runs with the site’s tools alone — 44.15', async () => {
    using bridge = scriptedBridge('codex', FAKE)
    const { text, calls, events, failed } = await bridge.turn('look up', {
        config: { systemPrompt: 'Be brief.', codex: { model: 'named' } },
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
        'content_block_stop',
        'content_block_start',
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
    const start = (await bridge.log()).find(
        ({ method }) => method === 'thread/start',
    )?.params as Record<string, unknown>
    expect(start).toMatchObject({
        isolatedDynamicTools: true,
        ephemeral: true,
        environments: [],
        model: 'named',
        baseInstructions: 'Be brief.',
    })
    expect(
        (start.dynamicTools as { name: string }[]).map((tool) => tool.name),
    ).toEqual(['lookup'])
})

// 44.15 — A RELEASE THAT CANNOT BE HELD IS NOT RUN: Codex ignores a field it does not know, so only its
// saying it applied it is believed. THE REVERT: drop the check of `isolatedDynamicTools` in `codexDriver.ts`,
// and the turn runs with every tool of Codex's own.
test('a Codex that can’t be held to the site’s tools runs no turn — 44.15', async () => {
    using bridge = scriptedBridge('codex', FAKE, { env: { FAKE_OLD: '1' } })
    const { failed } = await bridge.turn('look up')
    expect(failed).toContain('can’t be held to a site’s own tools')
    expect(
        (await bridge.log()).some(({ method }) => method === 'turn/start'),
    ).toBe(false)
})
