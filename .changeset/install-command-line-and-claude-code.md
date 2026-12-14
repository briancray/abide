---
'@abide/abide': minor
---

Two new `MenuRole`s, in every native app's application menu by default: `installCommandLine`
(Install Command Line Tool…) links the `.app`'s executable into `~/.local/bin` under the package's
name, and `registerMcp` (Add to Claude Code…) adds its `mcp` to Claude Code's user scope through
`claude mcp add`. The app's own bridge never relays to that server: its `mcp` relays nothing under
the app's own bridge, which already gives its turns the app's tools.
