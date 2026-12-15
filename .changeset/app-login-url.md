---
'@abide/abide': minor
---

`APP_LOGIN_URL` names the app's login page (a path below the app's mount, or a URL). Where it is set, `/__abide/health` reports `login: true` (25.7), and `/__abide/login/native` sends a browser that is not logged in there with a `return` back to itself, handing the seal once it comes back logged in (26.30, 36.26) — the login page sends the browser to `return` once it has logged them in. `login` refuses at once an app whose health reports `login: false` (38.288), and the native app's application menu gains **Log In to <host>…** where `APP_URL` is https and does not report `login: false`, which logs in as `login` does (38.294).

Migration: an app the native app or the command line logs in to sets `APP_LOGIN_URL`. An app whose proxy logs people in before the request reaches it (`trustedIdentity`) sets it to any page behind the proxy, `/` for one.
