---
'@abide/abide': patch
---

`autoscroll` reads its host's height once a frame rather than in every change's callback, so an attribute written inside it — a hover's, `aria-busy` while streaming — no longer forces a layout (53.50).
