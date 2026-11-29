---
"@abide/abide": patch
---

Four in-process fixes. A handler declared with `middleware`, called in process, now follows `memo.refresh` and `rpc.refresh` as one without rungs does: the entry a call reads adopts the handler's value once the rungs hand its answer through. A `{...spread}` keeps its `bind:element` on its one watch, so a spread over a value that has not landed waits instead of throwing out of the mount, and a spread that comes to carry a binding later (`{...(open ? tooltip.tip('…') : {})}`) is handed the element then. `patch` on a `route.query` value, or any `{ get, set }` pair, writes a mutated copy through the pair's `set` — one navigation — instead of mutating in place. And `mount` from `@abide/abide/test` hydrates as a page load does, waiting out the calls the server pass painted settled and holding `media`, `online` and the zone to the server's answer, so an `{#if}` over one no longer warns of a mismatch.
