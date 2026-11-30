---
"@abide/abide": patch
---

`virtualList` raises no "ResizeObserver loop" notice as its layout or the window changes (51.206), and its `sections.current` counts its scroller's scroll padding, so the section jumped to under a sticky header is the one marked (51.64). The section jumped to stays `current` from the press until the reader scrolls from where it landed, though its first item is in the middle of a row or too near the end to reach the top (51.207, 51.208), and a `scroll-padding-top` in percent is read as one, by `virtualList` and by `scrollSpy` (51.63, 51.169). In a browser `onError` is not handed a "ResizeObserver loop" notice (37.29), and is handed an `Error` of the event's message, rather than `null`, for an `error` event that carries no error (37.30)
