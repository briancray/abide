---
'@abide/abide': minor
---

`handler.at(url)` calls the same handler on another app — the web build from the native one, say —
over the network, on a server too, answering and refusing as a page's call does and carrying the
seal kept for that app (RULEBOOK 16.134–16.136, 38.290). A `fetch` an app wrote by hand to reach
its other build's handler can become `handler.at(config.get().APP_URL)(args)`. Refused in a browser.
