import {
    assistant,
    type AssistantMessage,
    provider,
    rpc,
} from '@abide/abide/server'

import { ownOrigin } from '#src/lib/ownOrigin.server.ts'

import standIn from './v1/messages.rpc.ts'

export default rpc.POST(
    async function* ({ messages }: { messages: AssistantMessage[] }) {
        // This app's stand-in for https://api.anthropic.com, at this app's own origin (42.9).
        const standInAt = new URL(standIn.url({}), ownOrigin())
        yield* assistant(
            messages,
            provider.claudeApi({
                apiKey: 'the stand-in reads none',
                baseURL: standInAt.href.replace('/v1/messages', ''),
                model: 'claude-opus-5',
                max_tokens: 1024,
                system: 'Answer in one sentence.',
            }),
        )
    },
    {
        description: 'Asks Claude, on the API.',
        clients: { mcp: false },
    },
)
