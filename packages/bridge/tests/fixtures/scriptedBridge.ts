import { mkdtempSync, rmSync } from 'node:fs' // bun has no temporary directory of its own
import { tmpdir } from 'node:os' // nor the system's temporary directory

import type { AgentName } from '../../src/AGENTS.ts'
import { serveTurns, type TurnReport } from '../../src/serveTurns.ts'

/** What a turn came to: its events, how it ended, what the page was asked and every line the bridge said. */
type Ran = {
    events: Record<string, unknown>[]
    /** The turn's words, as a page reads them. */
    text: string
    calls: string[]
    /** The site's tools that ran. */
    ranTools: string[]
    failed: string | undefined
    prompts: { name: string; input: unknown }[]
    said: string[]
}

/**
 * A bridge with no site at its other end, running the scripted agent `fake` as `name`: its turns are
 * offered the one tool `lookup`, which answers `found`, and each prompt of the page's is answered `allow`.
 */
export function scriptedBridge(
    name: AgentName,
    fake: string,
    {
        args = [],
        full = false,
        allow = true,
        tools = ['lookup'],
        env = {},
    }: {
        args?: string[]
        full?: boolean
        allow?: boolean
        tools?: string[]
        env?: Record<string, string>
    } = {},
): {
    turn: (
        words: string,
        options?: {
            config?: Record<string, unknown>
            maxTurns?: number
            chat?: Record<string, unknown>
        },
    ) => Promise<Ran>
    /** Every line the agent wrote of what it was started with and sent. */
    log: () => Promise<Record<string, unknown>[]>
    [Symbol.dispose]: () => void
} {
    const directory = mkdtempSync(`${tmpdir()}/scripted-`)
    // No agent of whoever runs the tests: none of their configuration is read.
    const laid: Record<string, string> = {
        HOME: directory,
        CODEX_HOME: directory,
        FAKE_LOG: `${directory}/log`,
        ...env,
    }
    const before = Object.keys(laid).map((key) => [key, Bun.env[key]] as const)
    Object.assign(Bun.env, laid)
    let ran: Ran | undefined
    let ended: () => void = () => {}
    let count = 0
    const core = serveTurns({
        site: 'http://127.0.0.1:1',
        agent: () => ({
            name,
            command: Bun.fileURLToPath(new URL(fake, import.meta.url)),
        }),
        args: () => args,
        full,
        say: (line) => ran?.said.push(line),
        beforeTurn: async () => {},
        report(report: TurnReport) {
            if (ran === undefined) return
            if (report.type === 'event') {
                const event = report.event as Record<string, unknown> & {
                    delta?: { text?: string }
                    content_block?: { type: string; name?: string }
                }
                ran.events.push(event)
                ran.text += event.delta?.text ?? ''
                if (event.content_block?.type === 'tool_use')
                    ran.calls.push(event.content_block.name ?? '')
            } else if (report.type === 'permission') {
                ran.prompts.push({ name: report.name, input: report.input })
                core.take({
                    type: 'permit',
                    turn: report.turn,
                    id: report.id,
                    allow,
                })
            } else if (report.type === 'mcp') {
                if (report.method === 'tools/call')
                    ran.ranTools.push((report.params as { name: string }).name)
                core.take({
                    type: 'reply',
                    turn: report.turn,
                    id: report.id,
                    reply: {
                        result:
                            report.method === 'tools/list'
                                ? {
                                      tools: tools.map((tool) => ({
                                          name: tool,
                                          inputSchema: { type: 'object' },
                                      })),
                                  }
                                : {
                                      content: [
                                          { type: 'text', text: 'found' },
                                      ],
                                  },
                    },
                } as never)
            } else {
                if (report.type === 'fail') ran.failed = report.message
                ended()
            }
        },
    })
    return {
        async turn(words, { config = {}, maxTurns = 10, chat } = {}) {
            const current: Ran = {
                events: [],
                text: '',
                calls: [],
                ranTools: [],
                failed: undefined,
                prompts: [],
                said: [],
            }
            ran = current
            const over = new Promise<void>((resolve) => {
                ended = resolve
            })
            count += 1
            core.take({
                type: 'turn',
                id: `turn-${count}`,
                prompt: [{ type: 'text', text: words }],
                config,
                maxTurns,
                ...(chat === undefined ? {} : { chat }),
            } as never)
            await over
            return current
        },
        async log() {
            const written = await Bun.file(`${directory}/log`).text()
            return written
                .trim()
                .split('\n')
                .map((line) => JSON.parse(line))
        },
        [Symbol.dispose]() {
            core.stop()
            for (const [key, value] of before)
                if (value === undefined) delete Bun.env[key]
                else Bun.env[key] = value
            rmSync(directory, { recursive: true, force: true })
        },
    }
}

/** An `--mcp-config` naming one server, `calendar`, whose tools are `meetings` and `invite`. */
export function calendarConfig(directory: string): string {
    return JSON.stringify({
        mcpServers: {
            calendar: {
                command: process.execPath,
                args: [
                    Bun.fileURLToPath(
                        new URL(
                            '../../../abide/tests/fixtures/assistant/fakeMcpServer.ts',
                            import.meta.url,
                        ),
                    ),
                ],
                env: { FAKE_MCP_DIR: directory },
            },
        },
    })
}
