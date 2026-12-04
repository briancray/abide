---
'@abide/abide': patch
---

fix(outbox): a `Retry-After` a queued call was answered with is kept with the call, so it is waited out across a reload and by whichever tab sends (46.21); a call retried while the line is sent is reached in that same walk (46.12)
