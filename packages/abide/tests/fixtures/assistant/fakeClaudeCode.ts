#!/usr/bin/env bun
// A CLAUDE CODE THAT PLAYS THE SAME CONVERSATION as `fakeMessagesApi.ts`, in `stream-json` with partial
// messages, as real Claude Code streams it: each run the Messages API's own events in `stream_event`
// lines — the runs of `runs.ts`, a site tool named as Claude Code's MCP server prefixes it — and what a
// call answered in the `user` line after it. It calls `post_invoices_whoami` through the MCP server its
// `--mcp-config` names — the bridge's, on loopback — and says what the tool answered.
//
// It records what it was run with to `$FAKE_RECORD` — its arguments, the prompt, its pid, and the
// config — and a prompt holding `hang` streams a little and then waits to be killed, one holding
// `writing` starts the tool call and then waits. A prompt holding `record` adds the MCP server's whole
// reply to the tool call to the record, and ends there. A prompt holding `permission` first asks the
// server `--permission-prompt-tool` names whether `Bash` may run `ls`, and says what it was answered —
// or, holding `record` too, records that answer in place of the tool call's, and ends there. Holding
// `AskUserQuestion` too, it asks for `AskUserQuestion` rather than `Bash`. Run with `FAKE_NO_AUTO` set, it
// refuses `--permission-mode auto` in the words of a Claude Code older than that mode.

import { calling, said, writing } from './runs.ts'

const args = process.argv.slice(2)
if (process.env.FAKE_NO_AUTO !== undefined && args.includes('auto')) {
    console.error(
        "error: option '--permission-mode <mode>' argument 'auto' is invalid. Allowed choices are acceptEdits, bypassPermissions, default, plan.",
    )
    process.exit(1)
}
// The bridge's own, last: a visitor's may precede it (44.82).
const configPath = args[args.lastIndexOf('--mcp-config') + 1] as string
const config = (await Bun.file(configPath).json()) as {
    mcpServers: Record<string, { url: string }>
}
let input = ''
// One message, a line: its input stays open for as long as the bridge runs it.
for await (const chunk of Bun.stdin.stream()) {
    input += new TextDecoder().decode(chunk)
    if (input.includes('\n')) break
}
const prompt = (
    JSON.parse(input.trim()) as { message: { content: { text?: string }[] } }
).message.content
// The prompt's words, which the cases below look for.
const words = prompt.map((block) => block.text ?? '').join('')
// A site tool, as Claude Code names it: under the MCP server the bridge serves it from.
const WHOAMI = 'mcp__app__post_invoices_whoami'

await Bun.write(
    process.env.FAKE_RECORD as string,
    JSON.stringify({ args, prompt, pid: process.pid, configPath, config }),
)

// WAITS TO BE KILLED, held open by a timer: a promise alone holds nothing, and bun ends a process whose
// event loop is empty with it unsettled — so a run meant to hang ended at once, and a test that it was
// killed passed on a run nobody had to kill.
const killed = (): Promise<never> =>
    new Promise(() => {
        setInterval(() => {}, 2 ** 30)
    })

const print = (line: unknown): void => {
    process.stdout.write(`${JSON.stringify(line)}\n`)
}
const stream = (events: unknown[]): void => {
    for (const event of events) print({ type: 'stream_event', event })
}
const ended = (): void =>
    print({ type: 'result', subtype: 'success', is_error: false })

print({ type: 'system', subtype: 'init' })
// 44.99 — told to call a tool, it calls it, answers with what it was told, and then would go on
// talking forever: a run that is not ended at the tool's answer never ends.
const told = /^Call the tool (\S+) once/.exec(words)
if (told !== null) {
    const name = told[1] as string
    const given = words.slice(words.indexOf('\n\n') + 2)
    stream([
        {
            type: 'content_block_start',
            index: 0,
            content_block: { type: 'tool_use', id: 'toolu_9', name, input: {} },
        },
    ])
    print({
        type: 'user',
        message: {
            content: [
                {
                    type: 'tool_result',
                    tool_use_id: 'toolu_9',
                    content: [{ type: 'text', text: `called ${given}` }],
                },
            ],
        },
    })
    stream(said('the meetings are', 1, 1).slice(0, 3))
    await killed()
}
// A prompt holding `cite` is answered as `fakeCitingApi.ts` answers, event for event.
if (words.includes('cite')) {
    const { CITED_EVENTS } = await import('./CITED_EVENTS.ts')
    stream(CITED_EVENTS)
    ended()
    process.exit(0)
}
if (words.includes('hang')) {
    stream(calling(WHOAMI).slice(0, 7))
    await killed()
}
if (words.includes('writing')) {
    stream(writing(WHOAMI))
    await killed()
}

/** One JSON-RPC request to the MCP server `server` of the config, answered. */
async function rpc(
    server: string,
    id: number,
    method: string,
    params: unknown,
): Promise<{ result: { content: { type: string; text: string }[] } }> {
    const answer = await fetch(config.mcpServers[server]?.url as string, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    })
    return (await answer.json()) as never
}

let permitted: string | undefined
if (words.includes('permission')) {
    // `mcp__<server>__<tool>`: the server is the name between the prefix and the last `__`.
    const named = args[args.indexOf('--permission-prompt-tool') + 1] as string
    const server = named.slice('mcp__'.length, named.lastIndexOf('__'))
    const listed = await rpc(server, 1, 'tools/list', {})
    const asked = await rpc(server, 2, 'tools/call', {
        name: named.slice(named.lastIndexOf('__') + 2),
        arguments: {
            ...(words.includes('AskUserQuestion')
                ? {
                      tool_name: 'AskUserQuestion',
                      input: { questions: [{ question: 'Which day?' }] },
                  }
                : { tool_name: 'Bash', input: { command: 'ls' } }),
            tool_use_id: 'toolu_0',
        },
    })
    if (words.includes('record')) {
        await Bun.write(
            process.env.FAKE_RECORD as string,
            JSON.stringify({
                args,
                prompt,
                pid: process.pid,
                listed,
                reply: asked,
            }),
        )
        ended()
        process.exit(0)
    }
    permitted = `permission ${asked.result.content[0]?.text}`
}

stream(calling(WHOAMI, permitted))
const server = config.mcpServers.app as { url: string }
const replied = await (
    await fetch(server.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/call',
            params: { name: 'post_invoices_whoami', arguments: {} },
        }),
    })
).json()
if (words.includes('record')) {
    await Bun.write(
        process.env.FAKE_RECORD as string,
        JSON.stringify({ args, prompt, pid: process.pid, reply: replied }),
    )
    ended()
    process.exit(0)
}
const answered = replied as {
    result: { content: { type: string; text: string }[]; isError: boolean }
}
print({
    type: 'user',
    message: {
        content: [
            {
                type: 'tool_result',
                tool_use_id: 'toolu_1',
                content: answered.result.content,
                is_error: answered.result.isError,
            },
        ],
    },
})
stream(said(`saw ${answered.result.content[0]?.text as string}`, 2, 3))
ended()

export {}
