// 44.141-44.149 — APPLE'S ON-DEVICE MODEL AS An `Agent`, for the Mac app's own window: the turn runs in
// a process of this Mac's (`onDeviceHelper.ts`), so neither the conversation nor the model leaves it.
//
// IT IS HANDED THE TOOLS THE APP PICKS, not the app's whole surface: the model holds 8,192 tokens,
// instructions, tools and conversation together, and an app of eighty handlers lists more than that.
//
// A CALL THAT MAY CHANGE SOMETHING WAITS ON THE PAGE (44.145), whatever was asked: a small model asked
// whether a title is there also marks it watched, and its words do not say so.
//
// NO OTHER AGENT STANDS IN FOR IT: who picks this one picked where their words go.

import { StreamedAnswer } from '@abide/bridge/StreamedAnswer'

import type { AssistantContent } from '#shared/AssistantEvent.ts'
import { framedStream } from '#shared/framing.ts'
import { refuse } from '#shared/refuse.ts'

import {
    type Agent,
    type AgentEvent,
    type ToolAnswer,
    toolBlocksOf,
    type ToolDefinition,
} from './assistant.ts'
import { Inbox } from './Inbox.ts'
import { fromNativeWindow } from './nativeWindow.ts'
import { onDeviceHelper } from './onDeviceHelper.ts'

/** What an app gives the on-device model for a turn. */
export type OnDeviceConfig = {
    /** What the model is told it is and does. A few sentences: it counts against the 8,192 tokens the model holds. */
    systemPrompt?: string | undefined
    /** 44.143 — the handlers the model may call, of those `assistant` hands it. Every one of them by default. */
    tools?: readonly { readonly tool: string | undefined }[] | undefined
}

/** A line the program writes. */
type Said =
    | { type: 'text'; text: string }
    | { type: 'call'; id: string; name: string; input: unknown }
    | { type: 'end'; input: number; output: number }
    | { type: 'fail'; kind: string; message: string }

/** An earlier piece of the conversation, as the program is handed it. */
type Earlier =
    | { type: 'prompt' | 'response'; text: string }
    | { type: 'call'; id: string; name: string; input: string }
    | { type: 'result'; id: string; name: string; text: string }

const MODEL = 'apple-on-device'
const PERMIT_MILLISECONDS = 120_000
// 44.147, 44.148.
const FAILURE_STATUS: Record<string, number> = {
    unavailable: 409,
    full: 413,
    blocked: 422,
}

// 44.146 — each prompt the window has yet to answer, by the id its event carries.
const PROMPTS = new Map<string, (allow: boolean) => void>()

function onDeviceAgent(config: OnDeviceConfig = {}): Agent {
    return {
        async *run(messages, tools, { maxTurns, signal }) {
            // 44.142.
            if (!fromNativeWindow())
                throw refuse(
                    409,
                    'The on-device model answers only in the Mac app. RULEBOOK 44.142.',
                )
            const offered = pickedOf(tools.list, config.tools)
            const history: Earlier[] = []
            for (const { role, content } of messages)
                addEarlier(history, role, content)
            // `assistant` refuses a transcript that does not end on the asker's turn (44.3).
            const asked = history.at(-1)
            if (asked?.type !== 'prompt')
                throw refuse(
                    400,
                    'The last turn holds no words for the on-device model to answer. RULEBOOK 44.144.',
                )
            history.pop()
            const child = Bun.spawn([await onDeviceHelper()], {
                stdin: 'pipe',
                stdout: 'pipe',
                stderr: 'ignore',
            })
            const stop = (): void => child.kill()
            signal.addEventListener('abort', stop, { once: true })
            if (signal.aborted) stop()
            const events = new Inbox<AgentEvent>()
            const answer = new StreamedAnswer(
                (event) => events.push(event),
                MODEL,
                maxTurns,
            )
            const send = (line: unknown): void => {
                child.stdin.write(`${JSON.stringify(line)}\n`)
                child.stdin.flush()
            }
            const prompted = new Set<string>()
            const runCall = async (
                id: string,
                name: string,
                input: unknown,
            ): Promise<void> => {
                const tool = offered.find((each) => each.name === name)
                let answered: ToolAnswer
                if (tool?.annotations.readOnlyHint !== true) {
                    prompted.add(id)
                    const allowed = permitted(id)
                    events.push({ type: 'permission', id, name, input })
                    answered = (await allowed)
                        ? await tools.call(name, input)
                        : DENIED
                } else answered = await tools.call(name, input)
                answer.result(
                    id,
                    toolBlocksOf(answered.content),
                    answered.isError,
                )
                send({ id, text: wordsOf(answered) })
            }
            const read = async (): Promise<void> => {
                send({
                    instructions: config.systemPrompt ?? '',
                    tools: offered.map(
                        ({ name, description, inputSchema }) => ({
                            name,
                            description,
                            inputSchema,
                        }),
                    ),
                    history,
                    prompt: asked.text,
                })
                for await (const line of framedStream(child.stdout, 'jsonl')) {
                    const said = line as Said
                    if (said.type === 'text') answer.text(said.text)
                    else if (said.type === 'call') {
                        answer.call(said.id, said.name, said.input)
                        // 44.11 — the last run's call is left unanswered.
                        if (answer.isLast()) {
                            answer.end('tool_use')
                            return
                        }
                        runCall(said.id, said.name, said.input).catch(fail)
                    } else if (said.type === 'end') {
                        answer.used(said.input, 0, said.output)
                        answer.end('end_turn')
                        return
                    } else
                        throw refuse(
                            FAILURE_STATUS[said.kind] ?? 502,
                            said.message,
                        )
                }
                // A Mac too old to load it writes nothing.
                throw refuse(
                    409,
                    'The on-device model needs a Mac with Apple silicon on macOS 27 or later. RULEBOOK 44.147.',
                )
            }
            let failed: { thrown: unknown } | undefined
            const fail = (thrown: unknown): void => {
                failed ??= { thrown }
                events.close()
            }
            read().then(() => events.close(), fail)
            try {
                yield* events
                if (failed !== undefined) throw failed.thrown
            } finally {
                signal.removeEventListener('abort', stop)
                stop()
                for (const id of prompted) PROMPTS.get(id)?.(false)
            }
        },
    }
}

const DENIED: ToolAnswer = {
    content: [
        {
            type: 'text',
            text: 'The person did not allow this. Nothing was changed.',
        },
    ],
    isError: true,
}

/** The tools of `list` that `handlers` are, or all of it. 44.143. */
function pickedOf(
    list: ToolDefinition[],
    handlers: OnDeviceConfig['tools'],
): ToolDefinition[] {
    if (handlers === undefined) return list
    return handlers.map(({ tool }) => {
        const found = list.find((each) => each.name === tool)
        if (found === undefined)
            throw new Error(
                `abide: agent.onDevice was given ${tool ?? 'a handler with no address'}, which is not among the tools assistant hands it. Call assistant with { tools: true }, and publish the handler to MCP. RULEBOOK 44.143.`,
            )
        return found
    })
}

/** Adds a turn's pieces to `history` as the model's own transcript has them. 44.144. */
function addEarlier(
    history: Earlier[],
    role: 'user' | 'assistant',
    content: AssistantContent[],
): void {
    for (const block of content)
        if (block.type === 'text') {
            const type = role === 'user' ? 'prompt' : 'response'
            const last = history.at(-1)
            if (last?.type === type) last.text += `\n${block.text}`
            else history.push({ type, text: block.text })
        } else if (block.type === 'tool_use')
            history.push({
                type: 'call',
                id: block.id,
                name: block.name,
                input: JSON.stringify(block.input ?? {}),
            })
        else if (block.type === 'tool_result') {
            const call = history.find(
                (each) => each.type === 'call' && each.id === block.tool_use_id,
            )
            if (call?.type !== 'call') continue
            history.push({
                type: 'result',
                id: call.id,
                name: call.name,
                text:
                    typeof block.content === 'string'
                        ? block.content
                        : (block.content ?? [])
                              .map((piece) =>
                                  piece.type === 'text' ? piece.text : '',
                              )
                              .join('\n'),
            })
        } else if (role === 'user')
            throw refuse(
                400,
                `The on-device model reads words alone, and this turn holds a block of type ${block.type}. RULEBOOK 44.144.`,
            )
}

/** The words of what a call answered, which are all the model reads of it. */
function wordsOf({ content, isError }: ToolAnswer): string {
    let words = isError ? 'Failed: ' : ''
    for (const piece of content) if (piece.type === 'text') words += piece.text
    return words
}

/** Whether the page allows the call `id`, denied after 120 seconds. 44.145, 44.146. */
function permitted(id: string): Promise<boolean> {
    return new Promise((resolve) => {
        const answer = (allow: boolean): void => {
            clearTimeout(deadline)
            PROMPTS.delete(id)
            resolve(allow)
        }
        const deadline = setTimeout(answer, PERMIT_MILLISECONDS, false)
        PROMPTS.set(id, answer)
    })
}

/**
 * Answers the `permission` event `id` a turn of the on-device model is waiting on, allowing the call
 * or not. 44.146.
 *
 * Throws 404 where no prompt of that id is waiting, or the request is not the app's window's.
 */
function permit(id: string, allow: boolean): void {
    const answer = fromNativeWindow() ? PROMPTS.get(id) : undefined
    if (answer === undefined)
        throw refuse(
            404,
            'No permission prompt of that id is waiting on the on-device model.',
        )
    answer(allow)
}

/** Apple's on-device model, in the Mac app, with the answer to what it asks the page. */
export const onDevice: typeof onDeviceAgent & { permit: typeof permit } =
    Object.assign(onDeviceAgent, { permit })
