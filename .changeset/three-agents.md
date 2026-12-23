---
'@abide/abide': minor
'@abide/bridge': minor
---

Breaking: a visitor pairs Claude Code, Codex or Antigravity, whichever they have, and picks one on their own machine where they have several (RULEBOOK 44.130). `provider.bridge` replaces `provider.claudeCode`, and `provider.bridge.pairing` replaces `provider.claudeCode.bridge`; `callTool`, `connect`, `open` and `permit` move with them. What one agent alone understands goes under its name — `provider.bridge({ systemPrompt, claudeCode: { model: 'sonnet' } })` — and `ClaudeCodeConfig` is `BridgeConfig`. `BridgeStatus` carries the paired `agent`, `pairing`'s `change` asks the visitor to pick again, `abide-bridge --agent <claude|codex|antigravity>[=<path>]` names one, and `ABIDE_BRIDGE_AGENT` names the native app's. A link finds an agent installed since. A visitor whose link opener predates this release runs `abide-bridge install` once more to be asked, and `BridgeStatus.canChange` is `false` until they do.
