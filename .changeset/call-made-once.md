---
"@abide/abide": patch
"@abide/bridge": patch
---

`provider.claudeCode.callTool` no longer makes a call twice: one whose server exited or whose bridge went after it was sent refuses 502, where a turn made it again (44.107)
