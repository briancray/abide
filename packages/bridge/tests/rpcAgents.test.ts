// 44.15, 44.29, 44.81, 44.117 — WHAT CODEX AND ANTIGRAVITY ARE EACH HELD TO, whichever answers: the bridge
// speaks JSON-RPC to both, so each case runs over both, on the scripted agent of its own under `fixtures`.
// What one alone does is in `codex.test.ts` and `antigravity.test.ts`.

import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs' // bun has no temporary directory of its own
import { tmpdir } from 'node:os' // nor the system's temporary directory

import { AGENTS } from '../src/AGENTS.ts'
import { calendarConfig, scriptedBridge } from './fixtures/scriptedBridge.ts'

for (const { name, fake, said, login } of [
    {
        name: 'codex',
        fake: './fakeCodex.ts',
        said: { yes: 'decided accept', no: 'decided decline' },
        login: 'Run `codex login`',
    },
    {
        name: 'antigravity',
        fake: './fakeAntigravity.ts',
        said: { yes: 'chose yes', no: 'chose no' },
        login: 'Run `agy login`',
    },
] as const) {
    const { label } = AGENTS[name]

    // 44.15 — THE REVERT: report a call of its own as any other, and the turn goes on past it.
    test(`${label}: a call of its own ends the turn of a site not given it — 44.15`, async () => {
        using bridge = scriptedBridge(name, fake)
        const { failed } = await bridge.turn('escape')
        expect(failed).toContain('which this site was not given')
    })

    // 44.132 — ITS OWN TOOLS ARE ALL OR NONE, said once as a tool the site cannot have.
    test(`${label}: a built-in tool a site asks for is withheld, and an option of Claude Code’s is said unread — 44.132, 44.133`, async () => {
        using bridge = scriptedBridge(name, fake, {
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
    test(`${label}: run full, an option it can’t be held to fails the turn — 44.133`, async () => {
        using bridge = scriptedBridge(name, fake, {
            full: true,
            args: ['--disallowedTools', 'Bash'],
        })
        const { failed } = await bridge.turn('look up')
        expect(failed).toContain('can’t be run with --disallowedTools Bash')
    })

    // 44.29, 44.81 — THE VISITOR'S OWN MCP TOOL, on a server the bridge opens, asked of the page unless they
    // approved it ahead. THE REVERT: drop the `allowedByPage` in `machineServer`, and no prompt is asked.
    test(`${label}: a granted MCP tool of the visitor’s runs once the page allows it — 44.29, 44.81`, async () => {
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
                using bridge = scriptedBridge(name, fake, {
                    args: [...args, ...more],
                    allow,
                })
                const { text, calls, prompts } = await bridge.turn('meetings', {
                    config,
                })
                expect(calls).toEqual(['mcp__calendar__meetings'])
                expect(prompts.map((prompt) => prompt.name)).toEqual(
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

    test(`${label}: run full, what it would ask is asked of the page — 44.81, 44.82`, async () => {
        for (const allow of [true, false]) {
            using bridge = scriptedBridge(name, fake, { full: true, allow })
            const { text, prompts } = await bridge.turn('run')
            expect(prompts).toEqual([
                {
                    name: 'Bash',
                    input: expect.objectContaining({ command: 'rm notes' }),
                },
            ])
            expect(text).toStartWith(allow ? said.yes : said.no)
        }
    })

    // 44.11 — THE LAST RUN'S CALL IS SEEN AND NOT RUN. THE REVERT: answer `isLast` false, and the scripted agent
    // calls for good: the test times out.
    test(`${label}: a turn reaching maxTurns ends on its call, which does not run — 44.11`, async () => {
        using bridge = scriptedBridge(name, fake)
        const { calls, ranTools, events, failed } = await bridge.turn('loop', {
            maxTurns: 2,
        })
        expect(failed).toBeUndefined()
        expect(calls).toEqual(['lookup', 'lookup'])
        expect(ranTools).toEqual(['lookup'])
        expect(events.at(-2)).toMatchObject({
            delta: { stop_reason: 'tool_use' },
        })
    })

    // 44.117, 44.120 — THE REVERT: answer `reusable` false, and the second turn is another process's.
    test(`${label}: kept open, it answers the next message on the same process — 44.117, 44.120`, async () => {
        const args: string[] = []
        using bridge = scriptedBridge(name, fake, { args })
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
        // And so is one the visitor's options have changed for. THE REVERT: key a chat by `launch.flags`,
        // which holds none of theirs, and it is the same process.
        args.push('--allowedTools', 'mcp__calendar__meetings')
        const allowed = await bridge.turn('all of it', {
            chat: { ...next, key: 'two', continues: 'turn-3' },
        })
        expect(allowed.text).not.toBe(other.text)
        expect(allowed.text).toStartWith('pid=')
    })

    // GONE BEFORE IT TOOK THE TURN, OR AFTER, the turn fails with what it said. THE REVERT: await
    // `driver.ask` ahead of `over.promise` in `rpcAgent.ts`, and Codex's `vanish` leaves a rejection nobody awaits,
    // which ends a bridge.
    test(`${label}: exiting mid-turn, the turn fails with what it said`, async () => {
        for (const words of ['vanish', 'die']) {
            using bridge = scriptedBridge(name, fake)
            const { failed } = await bridge.turn(words)
            expect(failed).toContain('exited 3 with no result')
            expect(failed).toContain('out of memory')
        }
    })

    test(`${label}: signed out, the turn fails saying how to sign in`, async () => {
        using bridge = scriptedBridge(name, fake, {
            env: { FAKE_SIGNED_OUT: '1' },
        })
        const { failed } = await bridge.turn('look up')
        expect(failed).toContain(login)
    })
}
