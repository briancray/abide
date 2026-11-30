---
"@abide/abide": patch
---

a handler whose args are a required record is handed `{}` where they are absent, over http, MCP and in process, rather than `undefined` (11.86)
