---
'@abide/abide': minor
---

A `pipe` takes `key`: a call or a write whose key matches an item still waiting or running joins that item rather than queueing a second, answered as the one that started it, and `status` counts it once. A joined call whose signal aborts rejects alone, and the item's step is told to stop only once every call joined to it has left (RULEBOOK 57.13, 57.22-57.24). `retries` may be a function too, handed the retry's number and what the attempt before it failed with, answering whether that retry is made — so a busy service can be asked again and a throw never (57.9).
