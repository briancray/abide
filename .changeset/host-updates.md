---
'@abide/abide': minor
---

A headless host updates itself: `abide build --linux --publish` (and `--macos --headless`) sends a signed update for each target, and a host whose app files an `onUpdate` offers it in `pendingUpdate`, restarts into it in the same process, and puts the version before it back where the new one never serves (38.363–38.369).
