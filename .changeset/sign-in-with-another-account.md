---
'@abide/abide': minor
---

People can sign in with an account they hold elsewhere, or with a passkey.

- **`login.oidc` and `login.oauth`**, from `@abide/abide/server`: `start` sends the browser to Google, Apple or any other OpenID Connect or OAuth service, and `finish` answers who came back, checked, for your handler to hand to `principal.set`. A login that signs nobody in is refused `LoginRefused`, whose `reason` says why.
- **`passkey.create` and `passkey.sign`** in a page, and **`passkey.verify`** on the server. Your app keeps each `Passkey` where it likes. `ABIDE_PASSKEY_DOMAIN` names the domain passkeys are for, where that is not the app's own host.
