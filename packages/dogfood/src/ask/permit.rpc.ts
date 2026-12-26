import { agent, rpc } from '@abide/abide/server'

export default rpc.POST(
    ({
        id,
        allow,
        answers,
    }: {
        id: string
        allow: boolean
        answers?: Record<string, string> | undefined
    }) => agent.bridge.permit(id, allow, { answers }),
    {
        description:
            "Answers a permission prompt of the visitor's own agent, from the prompt bar.",
        publish: { mcp: false },
    },
)
