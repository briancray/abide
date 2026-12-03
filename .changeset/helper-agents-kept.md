---
"@abide/bridge": patch
---

a turn whose Claude Code starts helper agents with `Agent` no longer hands the page the helpers' own tool results as its answer, and a `provider.claudeCode.open` chat keeps its Claude Code after a helper answered in the foreground — only one left running in the background ends it (44.121, 44.124)
