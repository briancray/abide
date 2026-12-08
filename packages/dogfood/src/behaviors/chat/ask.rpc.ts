import {
    assistant,
    type AssistantMessage,
    type Provider,
    rpc,
} from '@abide/abide/server'

import { recordedCall, recordedRun } from '#src/ai/lib/recordedRun.ts'

// A recorded model: its words are fixed, and the tool call it makes is real.
const recorded: Provider = {
    async *run(_messages, tools) {
        const tool = tools.list.find((each) =>
            each.name.endsWith('chat_search'),
        )
        yield* recordedCall(tools, tool?.name ?? '', { text: '1' })
        yield* recordedRun(
            [{ type: 'text', text: 'Item 1 comes first.' }],
            'end_turn',
        )
    },
}

export default rpc.POST(
    async function* ({ messages }: { messages: AssistantMessage[] }) {
        yield* assistant(messages, recorded, { tools: true })
    },
    {
        description: 'Asks the recorded assistant.',
        clients: { mcp: false },
    },
)
