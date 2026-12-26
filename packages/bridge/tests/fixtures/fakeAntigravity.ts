#!/usr/bin/env bun
// AN ANTIGRAVITY THAT PLAYS A SCRIPT over the Agent Client Protocol, as `agy acp` 1.6.3 speaks it: the
// turn's words say what it does, and it calls the MCP servers its configuration names itself. Its
// arguments, the files of the `--gemini-dir` it is run from and every message it is sent go to
// `$FAKE_LOG`, a line each.
//
// It asks before every call, as one allowed none ahead does.
//
//   look up        calls the site's tool `lookup`, says what it answered, and ends.
//   meetings       the same, of the visitor's tool `calendar__meetings`.
//   run            asks whether a command may run, and says the option chosen.
//   loop           calls `lookup` again after every answer, until it is cancelled.
//   escape         reads a file of its own accord, asking nobody.
//   vanish, die    exits with the turn unanswered.
//
// `$FAKE_SIGNED_OUT` is one signed out.

import { appendFile } from 'node:fs/promises' // bun has no append of its own

import { readLines } from '../../src/readLines.ts'

type Message = {
    id?: number
    method?: string
    params?: Record<string, unknown>
    result?: { outcome?: { optionId?: string } }
}

const log = (line: unknown): Promise<void> =>
    appendFile(process.env.FAKE_LOG as string, `${JSON.stringify(line)}\n`)
const print = (message: unknown): void => {
    process.stdout.write(
        `${JSON.stringify({ jsonrpc: '2.0', ...(message as object) })}\n`,
    )
}
const update = (said: unknown): void =>
    print({
        method: 'session/update',
        params: { sessionId: 'session', update: said },
    })
const say = (text: string): void =>
    update({
        sessionUpdate: 'agent_message_chunk',
        content: { type: 'text', text },
    })

const args = process.argv.slice(2)
const home = args[args.indexOf('--gemini-dir') + 1] as string
const servers: Record<string, { serverUrl: string; tools: object }> = {}
if (args.includes('--gemini-dir')) {
    const { mcpServers } = await Bun.file(
        `${home}/config/mcp_config.json`,
    ).json()
    Object.assign(servers, mcpServers)
    await log({
        args,
        agent: await Bun.file(`${home}/config/agents/site.md`).text(),
        tools: Object.values(servers).flatMap(({ tools }) =>
            Object.keys(tools),
        ),
        settings: await Bun.file(
            `${home}/antigravity-cli/settings.json`,
        ).json(),
    })
} else await log({ args })

let cancelled = false
let decide: (option: string | undefined) => void = () => {}

/** The option chosen of whether the call `toolCall` may run. */
function permitted(toolCall: unknown): Promise<string | undefined> {
    const { promise, resolve } = Promise.withResolvers<string | undefined>()
    decide = resolve
    print({
        id: 1000,
        method: 'session/request_permission',
        params: {
            toolCall,
            options: [
                { optionId: 'yes', kind: 'allow_once' },
                { optionId: 'no', kind: 'reject_once' },
            ],
        },
    })
    return promise
}

async function call(server: string, tool: string, at: number): Promise<string> {
    const url = servers[server]?.serverUrl as string
    const said = {
        toolCallId: `call-${at}`,
        name: `mcp_${server}_${tool}`,
        rawInput: { id: at, toolSummary: 'Looks up' },
    }
    update({ sessionUpdate: 'tool_call', status: 'pending', ...said })
    if ((await permitted(said)) !== 'yes') return 'refused'
    const answer = await fetch(url, {
        method: 'POST',
        body: JSON.stringify({
            jsonrpc: '2.0',
            id: at,
            method: 'tools/call',
            params: { name: tool, arguments: { id: at } },
        }),
    })
    const { result } = await answer.json()
    update({
        sessionUpdate: 'tool_call_update',
        status: 'completed',
        ...said,
        content: result.content.map((content: unknown) => ({
            type: 'content',
            content,
        })),
    })
    return result.content[0]?.text ?? ''
}

async function turn(words: string): Promise<string> {
    if (words.includes('vanish') || words.includes('die')) {
        process.stderr.write('out of memory')
        process.exit(3)
    }
    if (words.includes('look up')) say(await call('app', 'lookup', 1))
    if (words.includes('meetings'))
        say(await call('machine', 'calendar__meetings', 1))
    if (words.includes('run')) {
        const chosen = await permitted({
            toolCallId: 'own',
            name: 'run_command',
            rawInput: { CommandLine: 'rm notes' },
        })
        say(`chose ${chosen}`)
    }
    for (let at = 1; words.includes('loop') && !cancelled; at++)
        await call('app', 'lookup', at)
    if (words.includes('escape')) {
        update({
            sessionUpdate: 'tool_call',
            status: 'in_progress',
            toolCallId: 'own',
            name: 'read_file',
            rawInput: { Path: '/etc/hosts' },
        })
    }
    if (cancelled) return 'cancelled'
    say(`pid=${process.pid}`)
    update({
        sessionUpdate: 'usage_update',
        _meta: {
            antigravity: {
                turnUsage: {
                    inputTokens: 6,
                    cachedReadTokens: 4,
                    outputTokens: 3,
                },
            },
        },
    })
    return 'end_turn'
}

for await (const line of readLines(Bun.stdin.stream())) {
    if (line === '') continue
    const message = JSON.parse(line) as Message
    await log(message)
    const { id, method, params } = message
    if (method === undefined) decide(message.result?.outcome?.optionId)
    else if (method === 'session/cancel') cancelled = true
    else if (method === 'session/prompt') {
        const [said] = params?.prompt as { text: string }[]
        void turn(said?.text ?? '').then((stopReason) =>
            print({ id, result: { stopReason } }),
        )
    } else if (
        method === 'session/new' &&
        process.env.FAKE_SIGNED_OUT !== undefined
    )
        print({
            id,
            error: { code: -32000, message: 'Authentication required' },
        })
    else if (method === 'session/new')
        print({
            id,
            result: {
                sessionId: 'session',
                models: { currentModelId: 'visitors-default' },
                configOptions: [
                    {
                        id: 'thought_level',
                        options: [{ value: 'low' }, { value: 'high' }],
                    },
                ],
            },
        })
    else print({ id, result: {} })
}
