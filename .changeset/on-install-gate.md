---
'@abide/abide': minor
---

`onInstall` says who may install and update the native app: the web build answers `/__abide/install`, and the feed and the zip below `/__abide/releases`, only to a caller an `onInstall` answers true for, and a 404 to everyone else — and to everyone, as before, where the app files none (38.331). It is shaped like `onSnapshot` and `onRelease`: handed the caller, and run inside the request, so `request()` reads a pass in the address. The install script fetches the feed and the zip with the query it was asked with, so `curl -fsSL '…/__abide/install?pass=…' | sh` carries the pass to both (38.332). An installed copy sends its kept login with each update check (38.287), and reads a feed answered 401, 403 or 404 as no update, neither reported nor shown as a failure, and checked again an hour later (38.333).

Migration: an app that gated its install script and update feed in its own routes, with tokens of its own, can file `onInstall` and use abide's.
