#!/usr/bin/env bun
// A CODEX APP SERVER THAT PLAYS A SCRIPT, its JSON-RPC as `codex app-server` 0.180.0 speaks it: the turn's
// words say what it does. Every message it is sent goes to `$FAKE_LOG`, a line each.
//
//   look up        calls the tool `lookup` it was handed, says what it answered, and ends.
//   meetings       the same, of the visitor's tool `machine__calendar__meetings`.
//   run            asks whether a command may run, and says the decision.
//   loop           calls `lookup` again after every answer, until it is interrupted.
//   escape         runs a command of its own, asking nobody.
//   vanish         exits before it takes the turn, and `die` once it has.
//
// `$FAKE_OLD` is a release that ignores `isolatedDynamicTools`; `$FAKE_SIGNED_OUT` one signed out.

import { appendFile } from 'node:fs/promises' // bun has no append of its own

import { readLines } from '../../src/readLines.ts'

type Message = {
    id?: number
    method?: string
    params?: Record<string, unknown>
    result?: Record<string, unknown>
}

const print = (message: unknown): void => {
    process.stdout.write(`${JSON.stringify(message)}\n`)
}
const notify = (method: string, params: unknown): void =>
    print({ method, params })
const waiting = new Map<number, (result: Record<string, unknown>) => void>()
let asked = 0
let interrupted = false

function ask(
    method: string,
    params: unknown,
): Promise<Record<string, unknown>> {
    asked += 1
    const { promise, resolve } =
        Promise.withResolvers<Record<string, unknown>>()
    waiting.set(asked, resolve)
    print({ id: asked, method, params })
    return promise
}

function say(text: string): void {
    notify('item/agentMessage/delta', { itemId: 'words', delta: text })
    notify('item/completed', { item: { type: 'agentMessage', id: 'words' } })
}

async function call(tool: string, at: number): Promise<string> {
    const item = {
        type: 'dynamicToolCall',
        id: `call-${at}`,
        tool,
        arguments: { id: at },
    }
    notify('item/started', { item })
    const answered = await ask('item/tool/call', {
        callId: item.id,
        tool,
        arguments: item.arguments,
    })
    notify('item/completed', { item: { ...item, status: 'completed' } })
    const [piece] = answered.contentItems as { text: string }[]
    return piece?.text ?? ''
}

function exit(): never {
    process.stderr.write('out of memory')
    process.exit(3)
}

async function turn(words: string): Promise<void> {
    notify('turn/started', { turn: { id: 'turn', status: 'inProgress' } })
    if (words.includes('die')) exit()
    if (words.includes('look up')) say(await call('lookup', 1))
    if (words.includes('meetings'))
        say(await call('machine__calendar__meetings', 1))
    if (words.includes('run')) {
        const { decision } = await ask(
            'item/commandExecution/requestApproval',
            {
                command: 'rm notes',
            },
        )
        say(`decided ${decision}`)
    }
    for (let at = 1; words.includes('loop') && !interrupted; at++)
        await call('lookup', at)
    if (words.includes('escape'))
        notify('item/started', {
            item: { type: 'commandExecution', id: 'own', command: 'rm notes' },
        })
    say(`pid=${process.pid}`)
    notify('thread/tokenUsage/updated', {
        tokenUsage: {
            last: { inputTokens: 10, cachedInputTokens: 4, outputTokens: 3 },
        },
    })
    notify('turn/completed', { turn: { id: 'turn', status: 'completed' } })
}

for await (const line of readLines(Bun.stdin.stream())) {
    if (line === '') continue
    await appendFile(process.env.FAKE_LOG as string, `${line}\n`)
    const { id, method, params, result } = JSON.parse(line) as Message
    if (method === undefined) {
        waiting.get(id as number)?.(result ?? {})
        continue
    }
    if (id === undefined) continue
    if (method === 'turn/interrupt') interrupted = true
    const answers: Record<string, unknown> = {
        'account/read':
            process.env.FAKE_SIGNED_OUT === undefined
                ? { account: { type: 'chatgpt' }, requiresOpenaiAuth: true }
                : { account: null, requiresOpenaiAuth: true },
        'thread/start': {
            thread: { id: 'thread' },
            model: params?.model ?? 'visitors-default',
            ...(process.env.FAKE_OLD === undefined
                ? { isolatedDynamicTools: params?.isolatedDynamicTools }
                : {}),
        },
        'model/list': {
            data: [
                {
                    model: 'visitors-default',
                    supportedReasoningEfforts: [
                        { reasoningEffort: 'low' },
                        { reasoningEffort: 'high' },
                    ],
                },
            ],
        },
    }
    const [said] = (params?.input ?? []) as { text: string }[]
    if (said?.text.includes('vanish')) exit()
    print({ id, result: answers[method] ?? {} })
    if (method === 'turn/start') void turn(said?.text ?? '')
}
