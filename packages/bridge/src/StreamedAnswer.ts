// 44.2 — AN ANSWER AS THE MESSAGES API WOULD STREAM IT, written for an agent that streams its own way: a
// run opens at its first word or call and closes when a call is answered or the turn ends, so a page
// reads one sequence whichever agent answered.
//
// What it reasoned is not written: the API binds a thinking block to a signature only it can write, and
// a transcript sent back with one unsigned is refused.

import type { ProviderEvent } from '@abide/abide/server'

type ResultContent = Extract<ProviderEvent, { type: 'tool_result' }>['content']

export class StreamedAnswer {
    #report: (event: ProviderEvent) => void
    #model: string
    #maxTurns: number
    #open = false
    #index = 0
    #inText = false
    #runs = 0
    #unanswered = new Set<string>()
    // An agent counts a run's tokens after its calls are answered, so they are the next run's to say.
    #input = 0
    #cached = 0
    #output = 0

    constructor(
        report: (event: ProviderEvent) => void,
        model: string,
        maxTurns: number,
    ) {
        this.#report = report
        this.#model = model
        this.#maxTurns = maxTurns
    }

    text(text: string): void {
        if (text === '') return
        this.#begin()
        if (!this.#inText) {
            this.#report({
                type: 'content_block_start',
                index: this.#index,
                content_block: { type: 'text', text: '' },
            })
            this.#inText = true
        }
        this.#report({
            type: 'content_block_delta',
            index: this.#index,
            delta: { type: 'text_delta', text },
        })
    }

    /** Ends the words being written, so the next are a block of their own. */
    endText(): void {
        if (!this.#inText) return
        this.#report({ type: 'content_block_stop', index: this.#index++ })
        this.#inText = false
    }

    call(id: string, name: string, input: unknown): void {
        if (this.#unanswered.has(id)) return
        this.#begin()
        this.endText()
        const index = this.#index++
        this.#unanswered.add(id)
        this.#report({
            type: 'content_block_start',
            index,
            content_block: { type: 'tool_use', id, name, input: {} },
        })
        this.#report({
            type: 'content_block_delta',
            index,
            delta: {
                type: 'input_json_delta',
                partial_json: JSON.stringify(input ?? {}),
            },
        })
        this.#report({ type: 'content_block_stop', index })
    }

    result(id: string, content: ResultContent, isError: boolean): void {
        if (!this.#unanswered.delete(id)) return
        this.end('tool_use')
        this.#report({
            type: 'tool_result',
            tool_use_id: id,
            content,
            is_error: isError,
        })
    }

    used(input: number, cached: number, output: number): void {
        this.#input += input
        this.#cached += cached
        this.#output += output
    }

    /** Whether the run being written is the last it may take, so a call it makes is not run. 44.11. */
    isLast(): boolean {
        return this.#runs >= this.#maxTurns
    }

    #begin(): void {
        if (this.#open) return
        this.#open = true
        this.#index = 0
        this.#runs++
        this.#report({
            type: 'message_start',
            message: {
                id: `msg_${crypto.randomUUID()}`,
                type: 'message',
                role: 'assistant',
                model: this.#model,
                content: [],
                stop_reason: null,
                stop_sequence: null,
                usage: { input_tokens: 0, output_tokens: 0 },
            },
        })
    }

    /** Closes the run being written, where one is. */
    end(stopReason: string): void {
        if (!this.#open) return
        this.endText()
        this.#open = false
        this.#report({
            type: 'message_delta',
            delta: { stop_reason: stopReason, stop_sequence: null },
            usage: {
                input_tokens: this.#input,
                cache_read_input_tokens: this.#cached,
                output_tokens: this.#output,
            },
        })
        this.#input = this.#cached = this.#output = 0
        this.#report({ type: 'message_stop' })
    }
}

/** A piece of what a tool answered, as an agent writes it: MCP's own, or the Messages API's. */
export type ToolContent = {
    type: string
    text?: string
    data?: string
    mimeType?: string
    /** An image the Messages API's own way, as Claude Code writes one. */
    source?: unknown
}

/** What a tool answered, as the Messages API's blocks for a `tool_result`. */
export function resultBlocks(content: readonly ToolContent[]): ResultContent {
    const blocks: ResultContent = []
    for (const piece of content)
        if (piece.type === 'text' && piece.text !== undefined)
            blocks.push({ type: 'text', text: piece.text })
        else if (piece.type === 'image' && piece.source !== undefined)
            blocks.push(piece as ResultContent[number])
        else if (piece.type === 'image' && piece.data !== undefined)
            blocks.push({
                type: 'image',
                source: {
                    type: 'base64',
                    media_type: piece.mimeType as 'image/png',
                    data: piece.data,
                },
            })
    return blocks
}
