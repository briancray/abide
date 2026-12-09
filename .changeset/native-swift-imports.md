---
"@abide/abide": minor
---

A `.swift` file of the app's Swift package is imported by name from server code: each public function is a function of the same name answering a promise, its values crossing as JSON (`Data` as a `Uint8Array`), run off the JavaScript thread, a `throw` rejecting, and `abide check` typing the import from the compiler's own symbol graph
