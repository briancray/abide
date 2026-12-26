import type { ToolAnswer } from '@abide/abide/server'

/** What a tool answers where its call failed, saying `text`. */
export function failedAnswer(text: string): ToolAnswer {
    return { content: [{ type: 'text', text }], isError: true }
}
