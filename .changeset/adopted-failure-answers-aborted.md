---
'@abide/abide': patch
---

A body that aborted reading an adopting `Reactive` reruns when the adopted value fails, even where the adopter had nothing to serve already (RULEBOOK 11.89, 2.13). It stood busy for good before, holding `settled()` for its whole timeout.
