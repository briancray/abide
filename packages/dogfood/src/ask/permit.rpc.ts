import { provider, rpc } from '@abide/abide/server'

export default rpc.POST(
    ({
        id,
        allow,
        answers,
    }: {
        id: string
        allow: boolean
        answers?: Record<string, string> | undefined
    }) => provider.claudeCode.permit(id, allow, { answers }),
    {
        description:
            "Answers a permission prompt of the visitor's Claude Code, from the prompt bar.",
        publish: { mcp: false },
    },
)
