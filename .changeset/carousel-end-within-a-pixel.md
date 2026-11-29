---
"@abide/abide": patch
---

`carousel`'s `next` and `previous` now treat an item that lands within a pixel of where the scroller ends as at that end (RULEBOOK 53.67). `scrollWidth` and `clientWidth` are whole pixels, so with fractional item widths the last item that could reach the start landed a pixel short of the reported end: `next` stayed enabled on it, and pressing it scrolled under a pixel and moved `current` to an item that was not first in view.
