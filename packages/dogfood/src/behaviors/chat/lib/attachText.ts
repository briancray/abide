import {
    type AssistantContent,
    assistantMessage,
    type ChatOptions,
} from '@abide/abide'

/**
 * A file attached to a question: a `.txt` file as its words, every other file as
 * `assistantMessage` makes it. An empty text file is refused.
 */
export const attachText: NonNullable<ChatOptions['attach']> = async (file) => {
    if (!file.name.toLowerCase().endsWith('.txt'))
        return (await assistantMessage('user', [file])).content
    const words = (await file.text()).trim()
    if (words === '') throw new Error(`${file.name} is empty.`)
    const text: AssistantContent = {
        type: 'text',
        text: `${file.name}:\n${words}`,
    }
    return [text]
}
