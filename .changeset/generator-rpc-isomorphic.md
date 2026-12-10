---
'@abide/abide': patch
---

An `rpc` whose handler is a plain function returning an async generator now answers the stream of its chunks when called in process, as it already did over the wire and in a browser (RULEBOOK 16.3) — the call reads the value it reached, as a `memo`'s call does. `response.jsonl`, `response.sse` and `response.bytes` hand back what they were given typed as given, so `for await (const chunk of call())` type-checks over a handler returning `response.jsonl(generator)`.
