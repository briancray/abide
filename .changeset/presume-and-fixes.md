---
"@abide/abide": minor
---

`principal.presume(claims)` signs one request in with no cookie, its claims resolved through `onPrincipal` (RULEBOOK 26.27), and `trustedIdentity`'s `proxies` also takes a predicate `(peer, request) => boolean`, for a proxy with no fixed address (54.29). A `Failed` an `onReport` throws is now the message the report's sender reads, its secrets taken out; any other throw still reads "the report was not delivered" (48.8). Fixed: a `table`'s `readable` or a `store.sqlite` ledger read waiting across `App.stop` hears commits made after it, and a reader over a file replaced at the same last number errors per 58.17 rather than waiting (58.18); `settled()` resolves and times out under `jest.useFakeTimers()` (38.205).
