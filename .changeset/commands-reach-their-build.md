---
'@abide/abide': minor
---

Commands reach the right build. `abide call`, `watch`, `openapi`, `mcp` and the shell talk to the
app `--url` names, else (in the native app's executable) the one its window connected to, else the
build booted in the process — `call` and `watch` no longer guess `localhost:$PORT`. `--url` given no
value names `APP_URL`. An app whose builds differ refuses to talk to the other build's server, read
off `/__abide/health`, which now carries `build`.

Migration: `ABIDE_APP_URL` is gone — pass `--url <origin>`, or set `APP_URL` and pass `--url` alone.
A `call` or `watch` aimed at a dev server on this machine names it: `--url http://localhost:3000`.
