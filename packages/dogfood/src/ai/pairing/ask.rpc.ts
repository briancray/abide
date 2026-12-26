import {
    agent,
    assistant,
    type AssistantMessage,
    rpc,
} from '@abide/abide/server'

export default rpc.POST(
    async function* ({ messages }: { messages: AssistantMessage[] }) {
        yield* assistant(
            messages,
            agent.bridge({ systemPrompt: 'Answer in one sentence.' }),
            { tools: true },
        )
    },
    {
        description: "Asks the visitor's own agent.",
        publish: { mcp: false },
    },
)
