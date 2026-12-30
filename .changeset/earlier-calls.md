---
'@abide/abide': patch
---

a page behind `authorize`, or any middleware that reads `principal`, carries the principal it was rendered with: a value a middleware read first was left out of the page, so the browser fetched it after load and a read before it landed threw `NotLanded`. An app's own `reactive` and `memo` are carried the same way, and a `principal.presume` or `principal.clear` after a read is what the page carries (RULEBOOK 41.37)
