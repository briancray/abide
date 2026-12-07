import {
    assistant,
    type AssistantMessage,
    type Provider,
    rpc,
} from '@abide/abide/server'

import { recordedCall, recordedRun } from './lib/recordedRun.ts'

// A recorded model: its lines are fixed, and the tool call it makes is real.
const recorded: Provider = {
    async *run(_messages, tools) {
        const tool = tools.list.find((each) => each.name.endsWith('_ai_search'))
        yield* recordedCall(tools, tool?.name ?? '', { query: '1' })
        yield* recordedRun(
            [{ type: 'text', text: 'Item 1 matches.' }],
            'end_turn',
        )
    },
}

export default rpc.POST(
    async function* ({ messages }: { messages: AssistantMessage[] }) {
        yield* assistant(messages, recorded, { tools: true })
    },
    { description: 'Asks a recorded model.', clients: { mcp: false } },
)
