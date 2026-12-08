---
"@abide/abide": minor
---

a `bind:element` callback may be async: its promised `Disposer` runs when the element leaves, or as it settles where the element already left, and a rejection reaches `onError` (RULEBOOK 32.9)
