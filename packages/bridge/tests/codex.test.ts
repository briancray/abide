// 44.15, 44.29, 44.81 — CODEX HELD TO WHAT A SITE WAS GIVEN, and run full: `fixtures/fakeCodex.ts` plays the
// app server, so what is checked is what the bridge asks of it, answers it and reports of it.

import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs' // bun has no temporary directory of its own
import { tmpdir } from 'node:os' // nor the system's temporary directory

import { calendarConfig, scriptedBridge } from './fixtures/scriptedBridge.ts'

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

// 44.15 — THE REVERT: report a call of its own as any other, and the turn goes on past it.
test('a call of Codex’s own ends the turn of a site not given it — 44.15', async () => {
    using bridge = scriptedBridge('codex', FAKE)
    const { failed } = await bridge.turn('escape')
    expect(failed).toContain('which this site was not given')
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

// 44.132 — ITS OWN TOOLS ARE ALL OR NONE, said once as a tool the site cannot have.
test('a built-in tool a site asks for is withheld, and an option of Claude Code’s is said unread — 44.132, 44.133', async () => {
    using bridge = scriptedBridge('codex', FAKE, {
        args: ['--tools', 'WebSearch', '--model', 'opus'],
    })
    const { failed, said } = await bridge.turn('look up', {
        config: { tools: ['WebSearch'] },
    })
    expect(failed).toBeUndefined()
    expect(said.join('\n')).toContain('can’t be run with --model opus')
    expect(said.join('\n')).toContain('The site asked for WebSearch')
})

// 44.133 — THE REVERT: say it as a bridge not run full does, and the turn runs with what the option denied.
test('run full, an option it can’t be held to fails the turn — 44.133', async () => {
    using bridge = scriptedBridge('codex', FAKE, {
        full: true,
        args: ['--disallowedTools', 'Bash'],
    })
    const { failed } = await bridge.turn('look up')
    expect(failed).toContain('can’t be run with --disallowedTools Bash')
})

// 44.29, 44.81 — THE VISITOR'S OWN MCP TOOL, on a server the bridge opens, asked of the page unless they
// approved it ahead. THE REVERT: drop the `allowedByPage` in `machineServer`, and no prompt is asked.
test('a granted MCP tool of the visitor’s runs once the page allows it — 44.29, 44.81', async () => {
    const directory = mkdtempSync(`${tmpdir()}/calendar-`)
    try {
        const args = [
            '--mcp-config',
            calendarConfig(directory),
            '--tools',
            'mcp__calendar__meetings',
        ]
        const config = { tools: ['mcp__calendar__meetings'] }
        for (const [allow, more] of [
            [true, []],
            [false, []],
            [false, ['--allowedTools', 'mcp__calendar__meetings']],
        ] as const) {
            using bridge = scriptedBridge('codex', FAKE, {
                args: [...args, ...more],
                allow,
            })
            const { text, calls, prompts } = await bridge.turn('meetings', {
                config,
            })
            expect(calls).toEqual(['mcp__calendar__meetings'])
            expect(prompts.map(({ name }) => name)).toEqual(
                more.length > 0 ? [] : ['mcp__calendar__meetings'],
            )
            expect(text.includes('The person at the page said no.')).toBe(
                !allow && more.length === 0,
            )
        }
    } finally {
        rmSync(directory, { recursive: true, force: true })
    }
})

test('run full, what Codex would ask is asked of the page — 44.81, 44.82', async () => {
    for (const allow of [true, false]) {
        using bridge = scriptedBridge('codex', FAKE, { full: true, allow })
        const { text, prompts } = await bridge.turn('run')
        expect(prompts).toEqual([
            {
                name: 'Bash',
                input: expect.objectContaining({ command: 'rm notes' }),
            },
        ])
        expect(text).toStartWith(allow ? 'decided accept' : 'decided decline')
    }
})

// 44.11 — THE LAST RUN'S CALL IS SEEN AND NOT RUN. THE REVERT: answer `isLast` false, and the scripted agent
// calls for good: the test times out.
test('a turn reaching maxTurns ends on its call, which does not run — 44.11', async () => {
    using bridge = scriptedBridge('codex', FAKE)
    const { calls, ranTools, events, failed } = await bridge.turn('loop', {
        maxTurns: 2,
    })
    expect(failed).toBeUndefined()
    expect(calls).toEqual(['lookup', 'lookup'])
    expect(ranTools).toEqual(['lookup'])
    expect(events.at(-2)).toMatchObject({ delta: { stop_reason: 'tool_use' } })
})

// 44.117, 44.120 — THE REVERT: answer `reusable` false, and the second turn is another process's.
test('an open Codex answers the next message on the same process — 44.117, 44.120', async () => {
    using bridge = scriptedBridge('codex', FAKE)
    const chat = { id: 'chat', key: 'one' }
    const first = await bridge.turn('hello', { chat })
    const next = {
        ...chat,
        continues: 'turn-1',
        next: [{ type: 'text', text: 'again' }],
    }
    const second = await bridge.turn('all of it', { chat: next })
    expect(second.text).toBe(first.text)
    expect(first.text).toStartWith('pid=')
    // Another sign-in's is another process.
    const other = await bridge.turn('all of it', {
        chat: { ...next, key: 'two', continues: 'turn-2' },
    })
    expect(other.text).not.toBe(first.text)
})

test('signed out, the turn fails saying how to sign in', async () => {
    using bridge = scriptedBridge('codex', FAKE, {
        env: { FAKE_SIGNED_OUT: '1' },
    })
    const { failed } = await bridge.turn('look up')
    expect(failed).toContain('Run `codex login`')
})
