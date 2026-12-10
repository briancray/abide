---
'@abide/abide': patch
---

`settled()` now resolves over a call whose args come from another call's answer (RULEBOOK 38.198). A component mounted inside an `App.run` left its server pass's values to the request, and a derived value read only by another that nothing reads — `to` read by the `series` call it feeds — was counted loading until the timeout threw. A value is now unread where every value reading it has no run in flight and is itself unread.
