import {
    assistant,
    type AssistantMessage,
    provider,
    rpc,
} from '@abide/abide/server'

export default rpc.POST(
    async function* ({ messages }: { messages: AssistantMessage[] }) {
        yield* assistant(
            messages,
            provider.bridge({ systemPrompt: 'Answer in one sentence.' }),
            { tools: true },
        )
    },
    {
        description: "Asks the visitor's own agent.",
        publish: { mcp: false },
    },
)
