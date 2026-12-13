---
'@abide/abide': minor
---

A `.swift` import now streams any `AsyncSequence`, not just an `AsyncStream` or an `AsyncThrowingStream` (RULEBOOK 38.252). A public function answering `some AsyncSequence<Element, Failure>` or `any AsyncSequence<Element, Failure>` is imported as one answering a `ReadableStream`, pulled an element at a time and cancelled from the reader as a stream is, so a sequence Apple already gives you — `NotificationCenter.notifications(named:)`, `URL.lines`, a `.map` over a stream — needs no `AsyncStream` around it. Spelling a sequence's element this way needs macOS 15 in `Package.swift`.
