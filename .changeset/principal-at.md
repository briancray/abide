---
'@abide/abide': minor
---

`principal.at(url?)` is who this Mac app is to another app — its web build at `APP_URL` where no URL is named. Its `authenticated`, `expiresAt`, `error` and `resolved` are each a `Reactive` holding the principal document that app answers with the seal kept for it as the bearer, so `resolved` holds what the web build's own `onPrincipal` made of the claims (26.31). There is one per app for the whole process, so a job and every request read the same one (26.32). `login()` logs in the way the Log In menu item does, and `clear()` forgets the kept seal. Each settles once the members hold the web build's new answer (26.35). A page of the Mac build reads it, logs in and clears through its own server, and reads it again when the Log In item logs in (26.36). Under `abide dev` it reaches the web build `abide dev` serves, and under `bun test` only a web build on this machine (26.33). The web build refuses it with 501 (26.34). Over plain http no seal is sent, so it reads as signed out, and `login()` is refused.

The `login` command, the Log In item and `principal.at` now share one login. The https check and the `login: false` check moved from the command into it, so the item and `principal.at` refuse an http app, or one that offers no login, before they open a browser (38.288).
