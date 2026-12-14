---
'@abide/abide': minor
---

The native app owns its server. While its launcher serves the app it keeps the server's address in
`server.json` beside `native.json`, and a command of the `.app`'s executable — `call`, `watch`,
`openapi`, `mcp`, the shell — reaches that server rather than booting a second copy on the same data.
Where the app serves nothing, the command opens it in the background and waits for it to start.

The launcher now refuses to start where another process holds the port the app last served on,
naming that process, rather than moving the app — and its browser storage — to a free port.
