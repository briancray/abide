---
'@abide/abide': patch
---

Fixes found migrating two apps onto the native and web builds:

- An executable serves its stylesheet to a request that takes no encoding; it answered 500, the server-side stylesheet plugin having emptied the file it embeds.
- An `authorization` a caller names on `handler.at`, a relayed stand-in or any call a kept login carries is sent as named, rather than replaced by the login's seal (38.287).
- Under `abide dev` every build is an app of its own: the web build keeps its data in `<name> Web Dev` beside the Mac build's `<name> Dev`, and neither opens the installed app's folder (38.276). `abide data` works on the web build's folder too.
- Under `bun test` a relayed stand-in of a `src/web` rpc file refuses where `APP_URL` is not on this machine, so a test never calls the deployed web build (16.140).
