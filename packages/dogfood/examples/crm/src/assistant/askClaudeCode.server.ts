import {
    assistant,
    type AssistantMessage,
    provider,
    rpc,
} from '@abide/abide/server'

export const askClaudeCode = rpc.POST(
    async function* ({ messages }: { messages: AssistantMessage[] }) {
        yield* assistant(
            messages,
            provider.claudeCode({ systemPrompt: 'Answer in one sentence.' }),
            { tools: true },
        )
    },
    {
        description: "Asks the visitor's Claude Code.",
        clients: { mcp: false },
    },
)
