---
'@abide/abide': minor
---

`Lane` is now exported from `@abide/abide`, beside `Middleware`, so `Middleware<Response, { lane: Lane }>` needs one import. `@abide/abide/server` still exports it (37.19).

`abide check` now holds `url()` to the pages of every build of the app, so shared code can link to a page that only `src/web/` (or only `src/macos/`) has, and it typechecks in each build's pass. A literal no build files a page under is still refused (30.26, 38.328).

New `mounted(address)` from `@abide/abide`: an address below the app's root, resolved against the app's mount the way `url()` resolves one. Use it for an address `url()` cannot type, such as one held as text or one of abide's own under `/__abide` (19.35).
