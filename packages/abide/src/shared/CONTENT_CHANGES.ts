// 32.103, 53.50 — WHAT COUNTS AS A SCROLLER'S CONTENT CHANGING, for `scrollEdges` and `autoscroll`
// alike: a node added or removed, text changed or an attribute written anywhere in its subtree — a
// `<details>` opening among them — and a `load` inside it, which does not bubble, so it is heard in
// capture.

export const CONTENT_CHANGES: MutationObserverInit = {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
}

export const CONTENT_LOADS: AddEventListenerOptions = {
    capture: true,
    passive: true,
}
