/**
 * Whether this browser's bridge is connected, the agent it runs — `undefined` while none is — the tools
 * it asked for that the bridge cannot give, and the command and the link that pair one — in place of the
 * one connected, where one is — with the command that installs what opens the link.
 *
 * In #shared because both seams hold one: the server's `provider.bridge.pairing` yields it, and a browser's
 * `pairing` reads it.
 */
export type BridgeStatus = {
    paired: boolean
    agent: 'claudeCode' | 'codex' | 'antigravity' | undefined
    /** 44.138 — whether the link that started it can ask the visitor to pick another agent: where not, `install` updates what opens it. */
    canChange: boolean
    missing: string[]
    command: string
    link: string
    install: string
}
