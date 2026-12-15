---
'@abide/abide': minor
---

A `principal` seal can be carried as a bearer: a request whose `authorization` is `Bearer <seal>` is signed in as the cookie would sign it, the cookie winning where both are sent (26.28), and a seal refreshed for it comes back in an `abide-seal` header rather than a cookie (26.29). `GET /__abide/signin/native?return=<loopback address>` hands a signed-in browser's seal to that address (26.30), and the new `signin` command — `abide signin` or `<app> signin`, on `--url` or `APP_URL` — opens it in the browser, keeps the seal it is handed in the keychain, and sends it with every call the command line makes to that app over https (38.290, 38.291).

`ABIDE_APP_TOKEN` is removed. Migration: run `signin` once against the app instead; an app whose middleware checked its own bearer token reads `principal` instead.
