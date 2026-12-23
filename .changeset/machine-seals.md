---
'@abide/abide': minor
---

A machine nobody logs in on can call the web build as itself. `principal.seal(claims, { ttl })` answers a seal for a NAS or a server, which it sends as its bearer once `ABIDE_WEB_SEAL` holds it (RULEBOOK 26.38, 38.357). The seal goes to the web build at `APP_URL` alone, is never renewed (26.40), and is turned away by your `onPrincipal`, which sealing needs (26.39).

`trustedIdentity` takes a host name among its `proxies`: `proxies: ['gateway.internal']` is looked up at most once a minute, and keeps its last addresses while DNS is down (54.46, 54.47). An entry that is no address, subnet or host name now throws (54.48).
