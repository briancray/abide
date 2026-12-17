---
"@abide/abide": minor
---

The native app can serve its network as well as its window: `onLauncher`'s `network` opens a second listener on every interface, guarded so the window's credential never crosses it, a host this machine does not answer to is refused, and under `network: true` no login travels plain http. `App.listen` takes `tls` (certificate and key files, renewed without a restart) and binds a listener per call, and a served build reads `APP_TLS_CERT` and `APP_TLS_KEY` — 38.340-38.344, 42.26, 42.27, 44.127
