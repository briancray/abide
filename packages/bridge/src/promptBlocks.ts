/** What a Messages API block carries beside its words. */
export type BlockSource = {
    type: string
    media_type?: string
    data?: string
    url?: string
    content?: string | unknown[]
}

/** How one agent is handed a prompt. */
export type PromptWriter = {
    words(said: string): unknown
    /** An image or a file as the agent takes one, or `undefined` where it takes none such. */
    attached(
        type: string,
        source: BlockSource,
        title: string | undefined,
    ): unknown
    /** Why a `type` it takes none of can't be handed over. */
    refusal(type: string): string
}

/** A Messages API block of the prompt, as `writer`'s agent is handed one. Throws where it takes none such. */
export function promptBlocks(block: unknown, writer: PromptWriter): unknown[] {
    const { type, text, source, title, content } = block as {
        type: string
        text?: string
        title?: string
        source?: string | BlockSource
        content?: unknown[]
    }
    const nested = (blocks: unknown[] = []): unknown[] =>
        blocks.flatMap((inner) => promptBlocks(inner, writer))
    if (type === 'text') return text === '' ? [] : [writer.words(text ?? '')]
    if (type === 'search_result')
        return [
            writer.words(`<search_result title="${title}" source="${source}">`),
            ...nested(content),
            writer.words('</search_result>'),
        ]
    if (typeof source === 'object') {
        const attached = writer.attached(type, source, title)
        if (attached !== undefined) return [attached]
        if (type === 'document' && source.type === 'text')
            return [
                writer.words(
                    `<document title="${title ?? ''}">\n${source.data}\n</document>`,
                ),
            ]
        if (type === 'document' && source.type === 'content')
            return typeof source.content === 'string'
                ? [writer.words(source.content)]
                : nested(source.content)
    }
    throw new Error(writer.refusal(type))
}
