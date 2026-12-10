---
"@abide/abide": minor
---

A public Swift function answering an `AsyncStream` or an `AsyncThrowingStream` is imported as a function answering a `ReadableStream` of its elements: each element is taken only when the stream pulls one, cancelling the stream cancels the Swift task reading it, and a thrown error errors the stream with its description. `Data` results and stream elements now cross as their bytes rather than base64 (38.249-38.251)
