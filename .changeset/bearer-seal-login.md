---
'@abide/abide': minor
---

A `principal` seal can be carried as a bearer: a request whose `authorization` is `Bearer <seal>` is logged in as the cookie would log it in, the cookie winning where both are sent (26.28), and a seal refreshed for it comes back in an `abide-seal` header rather than a cookie (26.29). `GET /__abide/login/native?return=<loopback address>` hands a logged-in browser's seal to that address (26.30), and the new `login` command — `abide login` or `<app> login`, on `--url` or `APP_URL` — opens it in the browser, keeps the seal it is handed in the keychain, and sends it with every call the command line makes to that app over https (38.290, 38.291).

`ABIDE_APP_TOKEN` is removed. Migration: run `login` once against the app instead; an app whose middleware checked its own bearer token reads `principal` instead.
