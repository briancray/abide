# Proposal: two builds of one app

Status: LANDED on branch `two-builds`, save what "Still open" lists. RULEBOOK format rule 7 admits
only what holds today, so every clause below is in RULEBOOK.md and every name in REGISTRY.md; this
file keeps the decisions taken on the way and what is left. It is deleted once "Still open" is
empty or moved to proposals of their own.

## The shape

An app is built for each platform directory it has. `src/web/` holds what the website alone carries,
`src/macos/` what the Mac app alone carries (its own server on loopback, in its own window), and
everything else in `src/` is in both. `src/visionos/` holds a visionOS app's packaging, a window on
the web build that serves nothing. An app with no platform directory is one website, as before.

| # | Decision | RULEBOOK |
| --- | --- | --- |
| 1 | Platform directories at the root: `web`, `macos`, `visionos`; `windows` and `linux` reserved. A file under one is in that platform's build alone. | 23.34–23.37, 23.41, 38.264, 38.265 |
| 2 | An import across a platform directory is a build error, save an rpc file of `src/web/` imported from `src/macos/`, which is a stand-in calling the web build. Swift only from `src/macos/`. | 23.38–23.40, 16.137–16.140 |
| 3 | A platform directory's layout and error page stand inside the shared ones at their route; its hooks run after theirs. | 35.25, 35.12, 37.7 |
| 4 | One flag per platform directory on `build` and `dev` (`--web`, `--macos`, `--visionos`); none means every platform the app has that this machine can make. `--target` names the executable's OS and architecture, several comma-separated. | 38.47, 38.48, 38.77, 38.268, 38.270, 38.272 |
| 5 | `abide build` writes each build as one executable, the Mac one inside its `.app`; `compile`, `native` and `start` are refused. | 38.10, 38.46, 38.271, 38.273 |
| 6 | `build()` answers `'macos'` or `'web'`; `abide check` checks every build; `createApp({ build })`. | 38.266, 38.267, 38.274, 42.23 |
| 7 | `abide dev` serves every build, the Mac one as an app of its own (` Dev`, its own data); `.env.macos` / `.env.web`. | 38.275, 38.276, 27.17 |
| 8 | `clients: { ui, mcp, cli, openapi }` became `publish: { mcp, cli, openapi }`. | 16.37, 20.1–20.3 |
| 9 | Commands reach the right build: `--url`, else the native app's server or connect, else the build booted here. A split app refuses the other build's server; `/__abide/health` reports `build`. | 25.6, 38.277–38.279 |
| 10 | The `.app` owns its server (`server.json`); a command finding none opens the app in the background. | 38.280, 38.281, 38.75 |
| 11 | Menu roles: Install Command Line Tool, Add to Claude Code, Log In. | 38.282–38.284, 38.294, 44.126 |
| 12 | `APP_URL` is the public URL in both builds; the Mac build serves on its own loopback. | 36.25, 38.285, 38.286 |
| 13 | A `principal` seal carried as a bearer; `/__abide/login/native` hands one to `login`, kept in the keychain; `APP_LOGIN_URL` names the login page. `ABIDE_APP_TOKEN` and `ABIDE_APP_URL` are gone. | 25.7, 26.28–26.30, 36.26, 38.287, 38.288 |
| 14 | The web build keeps the Mac app's releases: `abide build --macos --publish`, `/__abide/releases`, `/__abide/install`. | 38.289–38.293 |
| 15 | The Develop menu in dev windows; `abide data clear` / `pull`; `/__abide/snapshot` behind `allowSnapshot`. | 38.295–38.301 |
| 16 | `handler.at(url)`: the same handler, called on another app over the wire, carrying the seal kept for it. | 16.134–16.136 |
| 17 | `abide build --visionos`: a SwiftUI window on `APP_URL`, run in the Simulator by `abide dev --visionos`. | 38.316–38.320, 38.278 |
| 18 | `principal.at(url?)`: who the Mac app is to its web build, read with the seal kept for it, and the Log In item's login and a logout, from a page or the server. | 26.31–26.36 |

## Decisions taken on the way

- **Platforms, not "native".** The split is where the server and the data live. `web` is the website;
  the Mac app's directory, flag, build value and env file are all `macos`. "Native app" stays the
  prose for an app in its own window. A visionOS app is a native app that can only connect, so it
  needs no web-side "window app" and no `native/<platform>` nesting.
- **What "split" is (38.278).** Both builds exist and a page or an rpc file stands in either
  platform directory. Only a split app refuses the other build's server, and a server that does not
  report its build is not refused.
- **No command credential.** Every process that could read one beside `server.json` runs as the same
  user and can already read `native.json` and the data folder.
- **Seals over https alone**, kept by `Bun.secrets` under the app's URL (service `abide`).
- **No login is only `login: false`.** A redirect or an error from `/__abide/health` says nothing,
  because a proxy that asks for a login first is exactly an app that has one; such an app sets
  `APP_LOGIN_URL=/`.
- **The relay is the stand-in mounted**, not a byte proxy, and only for the web rpc files the Mac
  build imports. A followed `GET` through it is sent again at each read: the Mac app never hears the
  web build change.
- **Pull from Installed App reads the installed folder from disk**; databases are copied with
  `VACUUM INTO`, other files as they are read. Pull from Production stands only where the app is not
  split.
- **The docs app runs from a checkout**, not as an executable: its pages read their own sources at
  render (38.44). The docs `.app` (`bun run bundle`) has the same gap.
- **`Build` stays `'macos' | 'web'`.** A visionOS app shows a server's pages, whose bundle is that
  server's build.

## Never run by hand

Every piece below is tested through plain functions against temporary folders, stubs or a second app
in the same process, never end to end:

- the Log In, Install Command Line Tool, Add to Claude Code and Develop menu items in a real window,
  and the Log In item telling the window's pages to read `principal.at` again (26.36);
- `login` in a real browser, and a seal written to the real keychain;
- a command opening the `.app` in the background (38.281);
- `abide build --macos --publish` to a deployed web build, and the install script;
- `handler.at` and the relay against a real https `APP_URL`;
- the visionOS app in a Simulator (no visionOS runtime is installed here) or on a device.

## Still open

- **The apps.** health, restoration, finances and media still use the old shapes: `clients:`, bundle
  files in `src/native/`, `abide compile` in Dockerfiles, and hand-written `fetch` to their web
  builds. Each moves its Mac-only code to `src/macos/` and its web-only code to `src/web/`;
  restoration's `sendToWeb` and health's publish become imports of the web rpc files; health's
  `src/updates/`, `src/install/` and most of `release.ts` give way to `--publish`; both set
  `APP_LOGIN_URL=/`.
- **An outbox on the Mac**, so a call to the web build survives the app quitting or the network
  dropping.
- **The page-to-Swift bridge**, which a visionOS app needs to call Swift from its page (23.41 refuses
  Swift under `src/visionos/` until then), and a shared Apple Swift package in `src/lib/` with it.
- **Windows and Linux windows.** `src/windows/` and `src/linux/` are reserved and hold nothing.
- **Test names** still say "build directory" where the clauses now say "platform directory".
- **An intermittent hang** of the parallel gate under load, never traced to a file.
