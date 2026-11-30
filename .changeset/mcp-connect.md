---
"@abide/abide": minor
"@abide/bridge": minor
---

`provider.claudeCode.connect(server)` keeps one of the visitor's MCP servers open for every call made on it, until it is disposed: a search of twenty pages starts the server once and runs its `headersHelper` once, again only on a 401 (44.108-44.116). `callTool` takes a `signal`, and both call as the native app's window outside a request (44.113)
