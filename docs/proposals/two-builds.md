# Proposal: two builds of one app

Status: DRAFT. Nothing here holds yet. RULEBOOK format rule 7 admits only what holds today, so these
clauses move into RULEBOOK.md, and the rows into REGISTRY.md, in the change that makes them true —
and this file is deleted in that change. New clauses carry a placeholder number (`23.N1`); deleted
ones close their gaps when they land, and every citation of a moved number is swept then (format
rule 7, `conventions.test.ts`).

## The shape

An app is built into a `native` build (the macOS `.app`, its server on loopback inside it) and a
`web` build (deployed). `src/native/` and `src/web/` hold what one build alone carries; everything
else is in both. An app with neither directory is one app built two ways, as today.

| # | Decision |
| --- | --- |
| 1 | Three kinds of directory: segment, fence (`lib`, `public`), build (`native`, `web`, at the root only). |
| 2 | `--native` / `--web` on `build` and `dev`; none means every build the app has. A build-time `build` value. |
| 3 | `abide build` writes the standalone executable; `--native` wraps it in the `.app`. `compile`, `start` and `native` go. |
| 4 | `clients: { ui, mcp, cli, openapi }` becomes `publish: { mcp, cli, openapi }`. |
| 5 | The target decides the build: the executable run, the source tree's default, or what `--url` reaches. A server reports its build. |
| 6 | The `.app` owns its server. Every command is a client of it, by a credential of its own. |
| 7 | Two menu roles: install the command line, register with Claude Code. |
| 8 | `APP_URL` is the app's public URL in both builds; the native build serves on its own loopback. |
| 9 | A `principal` seal carried as a bearer reads as the cookie does; a sign-in handoff gives the native app one. |
| 10 | The web build keeps and serves the native app's releases, its feed and an install script. |
| 11 | A Develop menu in dev windows; `abide data clear` / `abide data pull`; a snapshot address that refuses until an app opens it. |
| 12 | `handler.at(url)`: the same handler, called on the app at `url` over the wire, carrying the seal kept for it. |
| — | Dev runs under an identity of its own. Build-specific `onConfig`. `createApp({ build })`. |

---

## 1. Directories

**PARTLY LANDED (slice 2a).** In RULEBOOK now: 23.N1 is **23.34**, 23.N2 is **23.35**, what a build
directory carries is **23.36**, 23.N5 is **23.37**, 38.N1 is **38.265** with its refusal **38.266**.
23.N3 needed no clause: 19.1, 36.12 and 35.12 already refuse two files at one address naming both.
The old 23.33 fence is deleted and 23.34 renumbered 23.33. Slice 2b: 23.N4 is **23.38**, read in
the layout every build and `abide check` walk (`refuseCrossBuildImports.ts`); it also covers a native or web
file reaching into the other build's directory. 38.250 is unchanged: its two cases (Swift outside the
package, Swift in the browser) are not 23.38's, and a Swift import from a shared module is 23.38's
already, so folding would state it twice. Two commands fell out of moving the Swift fixtures into
`src/native/`: `abide dev --native --headless` (**38.271**, 38.258 amended) serves the native build
with no window, which a test or CI needs once a build is no longer tied to a window, and `abide
compile --native` (38.268 amended) is the native build's executable without one, the windowless
local helper of step 3. Slice 2c: the layout per build is **35.25** — a `layout.abide` or
`error.abide` under a build directory stands inside the one at its route outside both, rendered
within it and tried before it — with 35.12 narrowed to two in ONE tree, 35.15/35.16's "root
layout" read as the outermost one at `/` (the inner of two that write `<html>` is refused), and 37.7
ordering a shared file's hooks before a build directory's at one route, so a native layout's
`onConfig` merges over the root's (27.N1's first half; `.env.<build>` is still open).

### Terms

| Term | Definition |
| --- | --- |
| fence | A `public` or `lib` directory. |
| build directory | The root's `native` or `web` directory. |
| build | `native` or `web`: what `abide build` makes, and the files it carries. |
| worker file | A file named `<name>.worker.ts` under a `lib` directory, of the app's own or under a directory it mounts. |

### New

- **23.N1** A file under a build directory MUST be placed as the file at its path below that
  directory would be placed below the root, and MUST be carried by that build alone.
- **23.N2** A `native` or `web` directory anywhere but the root MUST be a directory like any other,
  a mounted package's top included (23.19).
- **23.N3** Two pages, two handlers at one method, or two `public` files at one address, one in a
  build directory and one outside both, MUST be a build error naming both.
- **23.N4** An import from a module outside a build directory of a module under it MUST be a build
  error naming both.
- **23.N5** `src/native/launcher.abide` and `src/native/menubar.abide` MUST NOT be pages.
- **35.N1** A `layout.abide` or an `error.abide` in a build directory MUST stand inside the one at the
  same route outside both, and MUST NOT be refused by 35.12.
- **38.N1** `abide build --native` MUST read the native app's bundle files under `src/native/lib/`:
  `Info.plist`, `entitlements.plist`, `Contents/` and `Package.swift`.

### Amended

- **16.70** … named by its file's path below the root, *a build directory dropped*, a segment's
  brackets and dots dropped, …
- **23.14** A route MUST be the path of its file below the app's `--root`, *a build directory
  dropped (23.N1)*, without its extension, …
- **23.15** A file under a fence MUST NOT have a route. *(the menubar "save" goes)*
- **23.19** … a specifier naming no directory MUST be a build error; *a directory named from within a
  build directory MUST be carried by that build alone.*
- **35.15 / 35.16** "the root `layout.abide`" becomes "the outermost `layout.abide`", so a build
  directory's `layout.abide` at `/` MUST NOT write `<html>`.
- **36.10** … at that directory's path below the app's `--root`, *a build directory dropped*, …
- **37.1** … at the route of the directory holding that one, *a build directory dropped*, …
- **37.7** … by route depth, then by route, *then the hook outside a build directory before the one
  in it*, then in the order called …
- **38.225, 38.227, 38.232, 38.234, 38.235, 38.237, 38.238, 38.245** — every `src/native/X` naming a
  bundle file becomes `src/native/lib/X`. 38.238's "any file under `src/native` but a `.abide`"
  becomes "any file under `src/native/lib`".
- **38.250** becomes a case of 23.N4: an import of a `.swift` file from a module outside
  `src/native/`, or from code that runs in the browser, MUST be a build error naming the file.

### Deleted

- **23.33** — 23.N1 and 23.N2 state the root's `native` directory.
- **23.16, 23.18, 23.34** stand, now over `lib` and `public` alone; `src/native/lib` is no longer a
  fence under a fence.

### REGISTRY — Files

| Path | Meaning | Rules |
| --- | --- | --- |
| `src/native/` | What the native build alone carries, placed as if one directory up. | 23.N1, 23.N4 |
| `src/web/` | What the web build alone carries, placed as if one directory up. | 23.N1, 23.N4 |
| `src/native/launcher.abide` | *(unchanged meaning)* | 38.80, 38.82, 38.84, 38.85, 38.107, 23.N5 |
| `src/native/menubar.abide` | *(unchanged meaning)* | 38.167, 38.168, 38.169, 38.171, 38.176, 23.N5 |
| `src/native/lib/Info.plist` | *(was `src/native/Info.plist`)* | 38.225, 38.226, 38.227, 38.264, 38.N1 |
| `src/native/lib/entitlements.plist` | *(moved)* | 38.227, 38.228, 38.N1 |
| `src/native/lib/Contents/**` | *(moved)* | 38.232, 38.233, 38.237, 38.N1 |
| `src/native/lib/Package.swift` | *(moved)* | 38.234, 38.235, 38.237, 38.238, 38.N1 |
| `src/native/lib/**/*.swift` | *(moved)* | 38.245 … 38.257 |

---

## 2. Choosing builds

**PARTLY LANDED (slices 2a, 2d).** The app 38.53 serves is the build a flag names, else 42.23's
(**38.268**); `abide build` makes every build the app has (**38.272**, step 3); `abide dev` web,
`--native` native (**38.269**); 42.N1 is **42.23**. Each build is written to a directory of the
output named for it, `.abide/web/` and `.abide/native/` (**38.270**), so neither overwrites the
other. Slice 2d: 38.N5 is **38.276** — `build()`, a FUNCTION as `isServer()` and `isNative()` are,
since a module can be evaluated before the app it is in is entered; a server reads the build it
entered (the compilation carries it), a thread inherits it, and a browser bundle has it written in.
38.N7 is **38.267** amended (every build 38.272 makes, a shared finding once — the web build types a
shared file against defaults the native one files, so the covering builds missed its findings) and
**38.277** (routes, run, openapi, the preload). Slice 2e: 38.N2 for `dev` is **38.269** amended,
38.N6 is **38.278** (a worker and port per build, the native one above the web one's, a save under
one build's directory reloading that build alone), 38.N28 is **38.279** (` Dev` after the shown
name, `APP_DATA_DIR` from it, a dev bundle named apart), and 27.N1's second half is **27.17**
(`.env.<build>` over `.env`, never over what the process started with). 38.N4 holds for `dev`
(**38.263** amended: naming `--web`); for `build` it is still the platform's refusal of `.app`.

### New

- **38.N2** `abide build` and `abide dev` MUST make each build a flag names, `--native` and `--web`,
  and every build the app has where neither is given.
- **38.N3** An app MUST have the native build where `src/native/` holds a file, and the web build
  where any route stands outside `src/native/`.
- **38.N4** `abide build` and `abide dev` asked for the native build on a platform other than macOS
  MUST refuse, naming `--web` — whether the build was named or implied by 38.N2.
- **38.N5** `build` MUST be the name of the build the work running was made for, in a server and in
  a browser alike.
- **38.N6** `abide dev` making both builds MUST serve each from its own worker, on its own port, and
  MUST open the native window on the native build's alone.
- **42.N1** `createApp` given `build` MUST boot that build, and given none MUST boot the native build
  where the app has one and the web build where it has not.
- **38.N7** `abide check` MUST check every build the app has; `abide routes`, `abide run`, `abide
  openapi` and the test preload MUST read the build 42.N1 boots.
- **27.N1** An `onConfig` filed from a build directory MUST compose over the root's (37.7), and a
  `.env.<build>` MUST be read over `.env` in that build.

### Amended

- **38.63 / 38.64** — "a port" becomes "a port per build", the native build's taken from the web
  build's plus one where no `PORT` names it.
- **38.258–38.262** — "`abide dev --native`" becomes "`abide dev` making the native build". The
  `--native` flag of `dev` keeps its spelling and now means 38.N2.
- **38.263** — deleted; 38.N4 states it. **38.77** — deleted; 38.N4 states it.

### REGISTRY

| Name | Type | Meaning | Rules |
| --- | --- | --- | --- |
| `build` | `() => 'native' \| 'web'` | The build the work running was made for. | 38.276 |
| `abide dev [--native] [--web] [--port <n>] [--hostname <host>]` | — | Watches the project and keeps each build up, the native one in its window. | … , 38.N2, 38.N4, 38.N6 |
| `createApp` | `(options?: { build?: 'native' \| 'web' }) => Promise<App>` | *(unchanged)* | … , 42.N1 |

---

## 3. `abide build` writes the executable — LANDED

Landed as: **38.10** (each build a standalone executable), **38.46** (`--out` defaults to `dist` in
the app's package), **38.272** (no flag: native where `src/native/` holds a file, web where a file
stands outside it — 38.N2's `build` half and 38.N3), **38.273** (`web/<name>`, `native/<Name>.app`
with `updates`, `--headless` as `native/<name>`), **38.274** (`--target` / `--platforms` refused
where the `.app` is made — the open question below, decided), **38.275** (`compile`, `native` and
`start` refused as unknown, naming the replacement), and **38.77** amended to name `--web` rather
than merged with 38.263, which is about `dev` and stays. A term, **served build**, carries what
`abide start` named (the executable's `start`, and 38.53's app); 38.6 is amended rather than
deleted, and 38.268 now says only what 38.53 serves. Nothing renumbered. The test gate and
`createApp` keep the unbundled build, spawned as `src/compiler/unbundledBuild.ts`: a compile costs
~0.4 s and ~100 MB per fixture against ~0.16 s for the unbundled build. `--publish` waits for 10.

The docs app is NOT served as an executable: `Example.abide` reads `src/lib/examples.css` and the
example sources off disk at render, which 38.44 forbids an executable, so every page 500s from one.
`scripts/front.ts` and the sub-path e2e server serve it with `abide` and no command, over the
unbundled build `bun run build` writes through `unbundledBuild.ts`; the starters run as executables.
The docs `.app` (`bun run bundle`) has the same gap, which it had under `abide native` too — it
blocks item 6 of the earlier plan (the docs as a native app) until the pages read their sources
through an import rather than the disk.


### New / amended

- **38.5** `abide build` MUST write, per build (38.N2), one standalone executable carrying the app's
  code as bytecode (38.93) and its client as content-hashed chunks and a manifest, minified and
  precompressed.
- **38.6** — deleted. The executable's own `start` (38.49, 38.50) boots it.
- **38.10** — deleted; 38.5 states it.
- **38.N8** `abide build --native` MUST write the native build's executable inside a `.app`, as
  `abide native` did (38.70 onward).
- **38.N9** `abide build` given `--target` or `--platforms` MUST apply them to the web build alone.
- **38.27 / 38.46 / 38.78** — `--out` names the directory every build is written into, each under its
  build's name: `<out>/web/<name>`, `<out>/native/<Name>.app` and `<out>/native/updates/`.

Every clause saying "`abide compile`'s executable" says "the executable `abide build` writes"; every
"`abide native`" says "`abide build --native`"; every "`abide start`" says "the executable's
`start`". That sweep touches 36.15, 37.3, 37.8, 37.10–37.12, 38.13, 38.20–38.23, 38.28, 38.29,
38.44–38.52, 38.58, 38.67, 38.70–38.264, 38.93, 38.95, 38.97, 38.100, 38.110, 38.136, 38.181, the
34.x and 55.x clauses naming `compile`, 44.77 and 48.4.

The unbundled build under `.abide/` (`appOnDisk`, `writeBuild`) stays as the build 38.53, 38.100,
38.110 and `createApp` boot; it stops being a command.

### REGISTRY — Commands

- `abide build [--native] [--web] [--out] [--target] [--platforms] [--required] [--notes <file>] [--unsigned] [--publish]`
  — "Builds each build into a standalone executable, the native one inside its `.app`."
- Rows deleted: `abide start`, `abide compile`, `abide native`.

---

## 4. `publish` — LANDED

In RULEBOOK (16.37, 20.1-20.3, 38.62), REGISTRY and BRAND. 20.4 was deleted and 20.5-20.24 closed
the gap, so every 20.x this file cited past 20.3 was swept down by one.

---

## 5. The target decides the build — LANDED

25.N1 is **25.6**; 38.N10–38.N12 are **38.280–38.282**. 36.6, 38.7, 38.9, 38.53 and 38.209 are
amended; `ABIDE_APP_URL` is deleted. Decided in landing:

- **What "split" is (38.281).** The app has both builds and a page or an rpc file stands in either
  build directory; the native app's own two pages, its bundle and its components are none
  (`isSplit`). `abide build` writes it into the executable; the source tree reads it off disk. An
  unsplit app's command line, and its launcher's connect, reach either build without asking.
- **Which build a server is** is read off `/__abide/health` (25.6), and only where the app is split.
  A server that keeps the account from the command, or is older than 25.6, is not refused for what
  it did not say.
- **The source tree boots the build** where nothing is reached (38.280): `call` and `watch` no longer
  guess `localhost:$PORT`. The native executable reads its launcher's last connect; the server its
  window serves is 38.N13's, still to land.
- **`--url` with no value** is the last word or one before another flag; anything else after it is its
  value (38.282). It reads `APP_URL` from the environment for now; section 8 makes `APP_URL` the
  public URL in both builds.
- **`ABIDE_APP_TOKEN` stayed** until the bearer seal (9) replaced it.

## 6. The `.app` owns its server — LANDED

38.N13 is **38.283**, 38.N15 is **38.284**; 38.N16 is folded into **38.75**, amended in place rather
than added and 38.75 deleted (which would renumber every clause after it). 38.280 is amended to reach
the server 38.283 keeps. Decided in landing:

- **No command credential (38.N14)** — deferred here, then dropped in section 9.
- **38.283 keeps the process too.** `server.json` holds the address and the pid serving it; an
  address whose process has ended — the app crashed without forgetting — is no server.
- **38.284 waits 30 seconds** for the opened app to serve, then refuses naming the clause: an app
  whose launcher asks for values before it starts serves nothing until someone starts it. A native
  executable outside a `.app` opens nothing and boots its build in the process.
- **38.N17 is not a clause.** A shell or `mcp` reaching the app over http never owned it, and 38.54
  already stops only the app the shell itself served.
- **38.13 and 38.175 stand.** The command opens the same `.app`, which seals with the secret it keeps.

## 7. Menu roles — LANDED

38.N18 is **38.285**, 38.N19 is **38.286**, 44.N1 is **44.126**; **38.287** puts both roles in the
default application menu. Decided in landing:

- **What "a link abide made" is (38.285).** A symlink into a `.app`: anything else at the name is
  the person's, and refused. The item says where the link went, and that `~/.local/bin` is not on
  the `PATH` where it is not.
- **Claude Code is told through `claude mcp add` (38.286)**, never by writing `~/.claude.json`:
  Claude Code rewrites that file while it runs. A server of the name whose command is this executable
  is already registered; any other of that name is refused, naming `claude mcp remove`.
- **44.126 is enforced in `mcp`, not in the bridge.** A bridge run `--full` (44.78) lets Claude Code
  read the user scope itself, so the bridge cannot leave the server out. The app's own bridge runs
  Claude Code with `ABIDE_OWN_BRIDGE_APP` naming the app, and the app's `mcp` that Claude Code
  spawns under it relays nothing and says so — the bridge's own relayed server already carries the
  app's tools.
- **Outside a `.app`, and in `abide dev`'s window,** both items say the command line is the
  installed app's, rather than linking an executable that moves.

## 8. `APP_URL` — LANDED

36.N1 is **36.25**; 38.N20 is **38.288**, 38.N21 is **38.289**; 38.282 is amended. Decided in landing:

- **What a bare `--url` reads (38.282).** `APP_URL` as the app configures it: its `onConfig` defaults
  under the environment. The native executable enters the app it holds to read them; the source tree
  builds the app and enters it; with no app where the command runs, the environment alone.
- **`APP_ORIGINS` still applies in the native build.** Only `APP_URL` stops naming the build's own
  origin and mount (36.25); a list of origins the native window is reached from is still the app's to
  give.
- **The connect form offers what it connected to last, else `APP_URL` (38.288)**, so a person who
  pointed the app elsewhere keeps their own choice.

---

## 9. A seal carried as a bearer — LANDED

26.N1–26.N3 are **26.28–26.30**; 38.N22 is **38.290**, and `login` (first landed as `signin`, renamed) is **38.291**. 36.6
(`ABIDE_APP_TOKEN`) is deleted and the clauses after it close the gap. Decided in
landing:

- **Who logs in: a command, `login`.** Something has to open the browser and listen for the seal;
  a command does it for the source tree and the native executable alike (`abide login`,
  `<app> login`), and the native app's menu runs the same flow (38.297). It logs in to `--url`, else
  `APP_URL`.
- **Kept under the app's URL, not under `APP_URL` alone.** A command reaching any https app sends
  the seal kept for that app's URL, so `--url https://…` and a bare `--url` read the same entry. The
  keychain is Bun's (`Bun.secrets`), service `abide`; tests swap it for a map.
- **Over https alone (38.290).** A seal is never sent over http, so `login` refuses an http app.
- **The command credential (38.N14) is dropped.** Every process that could read it from beside
  `server.json` runs as the same user and can already read `native.json`'s principal secret and the
  app's data folder, and a page of another site is refused by the origin gates (36.2) — so it would
  guard nothing the file permissions do not.
- **~~`/__abide/signin/native` answers 401 to a caller it does not authenticate~~** — superseded
  by section 13: an app naming its login page (`APP_LOGIN_URL`) has the browser sent there first.

---

## 10. Releases — LANDED

38.N23–38.N27 are **38.292–38.296**; 38.142, 38.149 and 38.290 are amended. Decided in landing:

- **The upload is an rpc form**: `feed`, the feed's text, and `zip`, the file, as any rpc taking a
  file is sent. The server checks the feed's shape, the zip's digest and that the version moves
  forward; the feed's signature is the native app's to check (38.143), since the server holds no
  key.
- **`--publish` with `--unsigned` is refused**: an unsigned build writes no update to send.
- **The install script installs and opens the app**, as health's does, but saves nothing: the app
  finds its updates at `APP_URL` (38.295) rather than at an address the script writes down.
- **The update check carries the seal** only where its address is below `APP_URL`, the app the seal
  was kept for.
- **No per-person update tokens.** Who may read the feed, the zip and the script is the app's
  middleware's (20.7); an app that wants a token in the path keeps its own handlers for it.

---

## 11. Develop — LANDED

38.N28 landed earlier as **38.279**. 38.N29–38.N34 are **38.298–38.304**: `abide data` and the folder
it works on (38.298), clear and the one backup (38.299), `/__abide/snapshot` and `onSnapshot`
(38.300), keeping a snapshot (38.301), `abide data pull` (38.302), the build refused (38.303), and the
Develop menu (38.304); 38.290 is amended to name the Develop menu. Decided in landing:

- **Pull from Installed App reads the installed app's folder from disk** rather than asking its
  server: 38.N33 needed the command credential (38.N14), which section 9 dropped, and a process run
  as the same user reads the folder anyway. A database is copied with `VACUUM INTO` whether the
  installed app is running or not, so its copy is consistent either way.
- **Files outside a database are copied as they are read** (the "still open" question): consistent
  for a database alone. A file the app rewrites while a snapshot is taken is the app's to keep in a
  database if it has to be.
- **A snapshot is a form** (`multipart/form-data`), a field per file named by its path: a standard
  body `formData()` parses, with no archive format of abide's own. A path outside the folder is
  refused (38.301).
- **The folder replaced is kept as one backup, `<folder>.backup`**, for clear as well as pull, each
  replacing the backup before it.
- **Never the installed app's folder.** Where `APP_DATA_DIR` is set so the ` Dev` app and the
  installed one share a folder, clear and pull refuse (38.299).
- **The Develop menu's actions are the listener's** — the process that holds the app — asked by the
  window's process over loopback with the window's credential in an `abide-dev-window` header. The
  pull's snapshot is taken first, then the app is stopped, the folder replaced, and the app started
  again; a pull that fails leaves the app running on the folder as it was.
- **Its roles are no `MenuRole`** (`DevelopRole`, like `closeWindow`): no page can put one in a built
  app's menu.
- **`abide data` works on the folder `abide dev` runs the build with**: the native build's is the
  ` Dev` app's (38.279), the web build's its own derived folder; the executable refuses it (38.51), so
  a deployed server is never cleared from its own command line.
- **Pull from Production stands only where the app's builds answer alike**, since a split app's web
  build keeps other data than its native one; `abide data pull --from` refuses another build's
  snapshot by its `abide-build` header (38.303).
- **Not covered by a test:** the Develop menu in a real window, and its listener endpoint; the
  pull, clear and refusal they run (`developed`) are tested over folders of the test's own.

### REGISTRY

- `onSnapshot`, `abide data clear`, `abide data pull`, `/__abide/snapshot` and the `abide-build`
  header.

---

## 12. `handler.at` — LANDED

In RULEBOOK: 16.N1 is **16.134**, 16.N2 **16.135**, 16.N3 **16.136**; 38.290 amended. Decided on
the way: the transport is the server's `RPC_SERVER.sendTo` slot, filled with the command line's
`sendTo` (38.290's seal over https, a refreshed one kept), so a browser, where the slot is empty, is
refused — a page's call to another origin would also meet its origin gate (36.2) with no seal; the
copy is the handler's own `declare` over a body that sends, one copy per URL; a `GET` through it
is `ttl: 0`, since no mux follows another app; the type is the read face (`ReadRpc`), so `set` and
`patch` are not offered. The docs show it as code on the `rpc` page: the docs app has no second app
to call.

### New

- **16.N1** `handler.at(url)` MUST answer the handler as the app at `url` answers it: each call, `raw`
  and `url` sent to `url` and the handler's address below it, over the wire on a server too (16.42
  aside), answered and refused as a browser's call is (16.3, 16.8).
- **16.N2** `handler.at` MUST be refused in a browser, naming this clause: the seal it carries is the
  server's (38.290), and a page reaches another app through a handler of its own.
- **16.N3** What `handler.at` answers MUST carry no owner write (11.76), and a `GET` through it MUST
  be sent at each call, holding no answer from one call to the next.

### Amended

- **38.290** — names `handler.at` among the callers that send the seal.

### REGISTRY

- `handler.at` — `(url: string) => ReadRpc<…>`, "The handler, as the app at that URL answers it."

---

## 13. Login — LANDED

`signin` is renamed `login`, and `/__abide/signin/native` is `/__abide/login/native`, before any
release. New: **25.7** (`Health.login`), **36.26** (`APP_LOGIN_URL` read as a URL, or a path below
the mount); **26.30** and **38.291** amended; **38.297** the `login` menu role. Decided in landing:

- **`APP_LOGIN_URL` says whether an app can be logged in to.** abide cannot tell from the code: an
  app logs people in from a page only it knows, or a proxy logs them in before the app sees the
  request (health and restoration, `trustedIdentity`). Such an app sets it to any page behind the
  proxy, `/` for one: the proxy asks for the login on the way to `/__abide/login/native`, so the app
  sees a caller already logged in and hands the seal at once.
- **The login page is sent `return`**, the address of `/__abide/login/native` on the app's own
  origin with the loopback `return` and `returned=1` in it — built from the app's origin, never from
  the request, so the page can only send the browser back to this app. Sending the browser on to
  `return` once it has logged them in is the login page's job.
- **Back anonymous still is a 401, not another trip** (`returned`), so a login page that does not
  log the browser in cannot loop it.
- **What reads as no login is only an answer saying so.** `login` and the menu item read `login` off
  the target's `/__abide/health`; a redirect, an error or a health from before 25.7 says nothing, and
  both go ahead — a proxy that asks for a login before `/__abide/health` is exactly the app that has
  one. `login` refuses at once only on `login: false`.
- **The menu item stands for an https `APP_URL` alone**, since 38.290 sends a seal over https only,
  and is labelled for its host (`Log In to briancray.com…`). It is asked for once the app is up, so a
  slow health answer never holds the window. `abide dev`'s window has no item: its launcher's
  thread does not ask.
- **`menuBar` takes what stands beside the app's name as one record** (`MenuStanding`) rather than a
  fifth positional argument.
- **Not covered by a test: the `login` command's own refusal** — `loginOffered`, which it reads, is;
  the command needs an https app, and a test has none.

## Code sites (from the review)

- Directories: `shared/NATIVE_FILES.ts`, `server/RESERVED_DIRECTORIES.ts`, `server/placement.ts`
  (place `'native'`, menubar cases at :55-65), `compiler/appFiles.ts:96-183`, `compiler/appLayout.ts:505-600`,
  `compiler/mountsOf.ts`, `server/answerRequest.ts:311-321`, `ADDRESSES.ts:31`.
- Swift: `server/swiftFileOf.ts:32-42` (one fixed path), `server/swiftLibraries.ts:40-41,98` (package
  identity), `server/DevLibraries.ts:31-36`, `bin/abide.ts:632-660`.
- Commands: `bin/abide.ts:122-423, 1076-1105`, `server/commands.ts`, `server/remote.ts:26-42`,
  `compiler/scaffold.ts:59,71-73`.
- Native: `runNative.ts:70-79, 238-345, 425-439`, `NativeSession.ts`, `nativeWindow.ts`, `keepLogFile.ts`,
  `serveDev.ts`, `devWindow.ts`, `devHost.ts`, `config.ts:161, 204-217`.
- Updates: `updateFeed.ts:85-145`, `NativeUpdater.ts:63-80, 140-250`.
- `publish`: `rpc.ts:235-240, 961, 1328`, `declaredExports.ts`, `handlersUnder.ts:160`,
  `rpcFileMount.ts`, `compileApp.ts:428, 739`, `mountHandlers.ts:38-39, 99-108, 169`, `faceOf.ts:112-118`,
  `generatedSurfaces.ts`, `surfaceOf.ts:46`, the `NO_SURFACE` constants.
- Tests: `tests/builtApp.ts`, `tests/nativeBuild.ts`, and the compile, cliCommands, launcher, layout
  and swiftLibraries suites.

## Apps

| App | Moves | Deleted | Left to the app |
| --- | --- | --- | --- |
| health | ~300 files to `src/native/`, ~24 to `src/web/`, `index.abide` split | `COPY`, `onComputer`, `onThisComputer` (96 uses), `githubPublisher`, `githubReleaser`, `src/updates/`, `src/install/`, most of `release.ts` and `scripts/dev.ts` | `allowedLogin` / `onlyThisPerson` as middleware; `dayTurnJob` moves to `src/native/layout.abide`; Omnibar and AskShortcut move into that layout's markup |
| restoration | `src/studio` (243) to `src/native/studio`, Swift to `src/native/lib`, `sync/` to `src/web` | `.dockerignore` lines, the Dockerfile's `cp web/index.abide`, `scripts/dev.ts` and `devServer/`, `sendToWeb`'s fetch and `gh auth token`, `publisher.server.ts`'s GitHub lookup | `PUBLISHERS` as middleware |
| docs app | `src/native/` gains the REPL and native Ask home | `scripts/front.ts`'s `abide start` | Ask branches on `build` (paired on web, local on native) |
| finances, media | — | `abide compile` becomes `abide build --web` | `clients` renamed `publish` |

## 14. The native build calls the web build's handlers — LANDED

An rpc file of `src/web/` imported from `src/native/` is a stand-in reaching the web build at
`APP_URL`, so a native app needs no wrapper handler per web handler.

- **23.38** amended (save 23.39's); **23.39**: a module under one build directory may import an rpc
  file under the other, handed a stand-in and none of the file's code, which the build answers at
  the file's address.
- **16.137**: in the native build the stand-in answers as `handler.at(APP_URL)`, called on a server
  and, relayed, by a page through its own origin; listed on no surface. **16.138**: refused 503 with
  no `APP_URL`. **16.139**: in the web build a native rpc file's stand-in refuses each call, 501.

Decisions:
- **From a build directory only.** A shared module importing either build's rpc file stays 23.38's:
  the shared tree means the same thing in both builds.
- **Only what is imported is relayed,** not every rpc file of `src/web/`: the relay's address list is
  the imports the native build's files make, read off the same scan 23.38 is. A web handler nothing
  native imports is not answered at the native app's origin.
- **The relay is the stand-in mounted,** not a byte proxy: a page's call over http and its read over
  the mux both reach a handler, so one mechanism covers both. The answer is decoded and answered
  again, so a refusal (a 401 among them, for the page to offer Log In), a framed stream and an upload
  pass through as the web build answered them.
- **A followed `GET` is sent at each read (16.136).** The native server hears nothing of the web
  build changing, so a page following a relayed value sees it change when it reads again — a
  refresh, an invalidate, a revalidation — not when the web build changes it.
- **Listed on no surface** (`publish` all off, `cli`/`mcp` off in its row): the web build lists its
  own handlers, and the native app's MCP and command line do not offer them twice.
- **The native app's own middleware runs** over a relayed call, at the web file's route, as over any
  handler the native app answers.
- **An address both builds answer** where the native one also imports the web one is 19.1's refusal:
  the native app would answer it twice.
- **The other direction is one rule:** the web build's stand-in exists and refuses, rather than the
  import being refused, so 23.39 reads the same from either side.

## 15. Platforms

Supersedes the `native/<platform>` nesting and the web build's "window apps" discussed before it.

- **Platform directories at the root:** `src/web/`, `src/macos/`, `src/visionos/`, with `windows`
  and `linux` reserved. A file under one is in that platform's build alone; everything else in
  `src/` is in every platform's. `src/native/` is `src/macos/`; a `native` directory in the root is
  refused naming it (38.266).
- **A build is a platform that serves:** `web` and `macos`. `Build` stays `'macos' | 'web'`, and
  `build()` answers one of the two — a visionOS app shows a server's pages, whose bundle is that
  server's build.
- **`native` reads as `macos` wherever it named the Mac build:** `--macos`, `build()`, `.env.macos`,
  `createApp({ build: 'macos' })`, health's `build`, `.abide/macos`, `dist/macos/`. "Native app"
  stays the prose for the app in its own window.
- **Packaging:** `src/macos/lib/` holds `Info.plist`, `entitlements.plist`, `Contents/`,
  `Package.swift` and `Sources/`; `launcher.abide` and `menubar.abide` stand in `src/macos/`.
- **Swift (23.40):** imported only by a module every platform carrying it has Swift on — today a
  module under `src/macos/`. One Swift package, `src/macos/lib/Package.swift`: a shared Apple package
  in `src/lib/` waits for its second consumer, the page-to-Swift bridge visionOS would need.
- **Platforms no build serves (23.41):** `src/visionos/` holds its packaging under `lib` alone — a
  page, an rpc file or Swift there is refused; `src/windows/` and `src/linux/` hold nothing yet.
- **Imports (23.38, 23.39):** unchanged in shape, between platform directories: only an rpc file of
  a build's directory is reachable from the other build's, as its stand-in.

- **Flags (38.47, 38.48, 38.77, 38.272):** one per platform directory on build and dev — `--web`,
  `--macos`, `--visionos`. No flag is every platform the app has that this machine can make, the
  rest passed over with a warning; a flag naming one it cannot make is refused, naming why.
  `--target <os-arch>` keeps Bun's names and takes several comma-separated; `--platforms` is refused
  naming it.
- **visionOS (38.319-38.323):** connect-only — a SwiftUI window holding a WKWebView on the web
  build's `APP_URL`, built by `swiftc` with no Xcode project. Unsigned for the Simulator, or for the
  device where `ABIDE_SIGN_IDENTITY` and `ABIDE_PROVISIONING_PROFILE` are both set. `abide dev
  --visionos` points it at the dev server in the first visionOS Simulator, and refuses where none is
  installed.

## Order

1. ~~`publish` (4)~~ — landed.
2. ~~Directories and build choice (1, 2), with dev identity (38.N28)~~ — landed; health and restoration still to move.
3. ~~Executable (3)~~ — landed.
4. ~~Target (5), ownership (6), menu roles (7)~~ — landed.
5. `APP_URL`, the bearer seal and releases (8, 9, 10).
6. ~~Develop (11)~~ — landed.

## Still open

- ~~The name of `build` (38.N5)~~ — `build()`, a function (38.276).
- ~~Whether `/__abide/snapshot` copies files outside a database consistently~~ — databases alone
  (section 11).
- ~~Whether `abide build` with `--target` and no `--web` refuses on an app with a native build~~ —
  it does (38.274).
