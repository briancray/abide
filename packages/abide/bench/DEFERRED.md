# Deferred optimizations

Changes declined because their share of an op was too small to show alone — kept here, grouped by
the op they would speed, so the small ones add up instead of disappearing. CLAUDE.md, "performance
and measurement", is the rule: when one op's lines sum past 5% of it, or 1 ms at the n where it
crosses a frame, apply them together and measure the batch as one change.

Each line: what would change · what it saves at most (the layer measured alone) · share of the op ·
what it adds · measured at · the largest layer the measurement turned up.

Remove a line when it lands, or when the code it measured is gone.

## `abide check` on the docs app

Whole op: median 5.27 s over 7 runs, spread 4.97–6.60 s (`bun run --cwd packages/dogfood check`).

- `readsIn` awaits `reactiveMembers` and `liftedMutators` one after the other; a `Promise.all`
  could hide the second · ≤ 45 ms (wall-clock union of 782 `liftedMutators` calls: 39.7 / 44.5 /
  43.8 ms; the second site, 39 calls, 0.1–0.3 ms) · ≈ 0.8% — the TS 7.1 client does batch requests sent in one tick (1,392 messages carry a
  check's requests) · ~0 LOC · fbd515951 · `reactiveMembers` itself: 4.3–5.7 s summed per run (the calls
  overlap, so its wall-clock share is less) — the layer to measure next
- `appLints` awaits `abideIn`, `ambientPathsIn` and `failedAliasIn` one after another, and
  `readsIn`'s `byValue` and `nodes` likewise; a `Promise.all` each, with the line above, measured
  as one change · inside the noise: 9.61–9.83 s before and 9.47–9.63 s after, interleaved, the same
  machine (8.3 s once warm) · < 2% · ~0 LOC · c2a09ce5c · none taken alone

- fetch less of each source tree: `getSourceFile` is how every walk gets its AST, 1,208 files and
  57 MB of the ~100 MB a check receives — narrowing it means walking fewer files or asking the
  checker positional questions instead of walking · ≤ 3.1 s of 28.8 s with any request in flight
  (wall-clock union of its requests, which overlap the rest, so an upper bound), on a machine at load
  average 21–34 where the whole op read 25–27 s against 5.3 s quiet · ≤ 11% · a restructure of the
  walks, unpriced · cd423f343 · the checker's own diagnostics: `getSemanticDiagnostics` and
  `getSyntacticDiagnostics` each in flight for 11.1–11.6 s, ~40% — the work being asked for, not a
  layer abide adds

Running total: ≈ 0.8% (≤ 45 ms), plus the `Promise.all` batch's under 2%, plus the source-tree
fetch's ≤ 11% bound — which is an upper bound on a loaded machine and must be measured quiet before
it counts toward the 5%. (`ShadowHost.entriesIn`'s
shadow walk left with the function: the shadows reach the checker as a filesystem layer.)

## A keyed list's reconcile (Chromium, click → frame)

Whole op: 17–24 ms at 1k and 10k rows, frame-quantized; the same op's median moves 2–4 ms between runs.

- a common prefix/suffix trim before the general path · ≤ 0.5 ms at 10k (only the `held` Map work;
  every kept row's `Object.is` still runs), nothing for a swap at the ends or a full reverse · the
  whole reconcile layer is 2.5–3% at 1k, ~6% at 10k on append / remove-last / replace-middle · a
  guard derived from a summary of the input · fbd515951 · reconcile already skips `longestRun`
  where nothing moved

Running total: ≤ 0.5 ms at 10k.

## A spread rerun across every row (Chromium, a selection moving)

Whole op: 16.4–16.9 ms click → frame, frame-quantized; the spread machinery over plain attributes
is ~0.2 ms per 1k rows (~1.3%), crossing a frame near 60k rows.

- `bindSpread` skips the listener reconcile and its `seen` Set where neither side holds a listener
  · ≤ 30 µs per 1k rows (237–277 µs before, 237–252 µs after — the ranges overlap) · ≤ 0.2% · ~+2
  LOC · fbd515951 · the baseline alone moves ~40 µs between runs

Running total: ≤ 30 µs per 1k rows.

## A pie's value changing (Chromium)

Whole op: ~0.3% of a frame at a realistic slice count.

- `tipAgainst` takes the plain text it was given rather than rendering the hint's markdown again
  · inside the noise (10 slices 52–54 → 52–56 µs; 100 slices 391–420 → 388–400 µs) · — · ~−1 LOC,
  an internal signature · fbd515951 · once per value change, not per easing step (52.63, 52.80)

## An OTLP export batch

- splice the exported records off rather than copying · 0.41 µs a record against a ~57 µs request
  · under 1% · — · fbd515951

## A `Data` crossing a `.swift` import (a result, or a stream's element)

Whole op: not measured as one — the reply's hop through bun's thread-safe callback has not been
timed apart. The bound used is the frame it would have to fit: 33 ms at 30 fps.

- Swift copies the `Data` into a buffer it allocates (`abideReply`) and `swiftCall` copies it again
  before freeing that buffer; handing `done` the `Data`'s own bytes, kept alive by a retained box
  `abide_swift_free` releases, removes the first · ≤ one copy: 2.4 µs at 64 KiB, 31 µs at 1 MiB,
  448 µs at 8 MiB (`Uint8Array.slice` in bun, batched) · ≈ 1.4% of a 30 fps frame at 8 MiB, ≈ 0.1%
  at 1 MiB · ~+10 LOC of Swift, an `Unmanaged` lifetime across the FFI · 69f1d2a75 · the JS copy stays
  either way: bun's `toArrayBuffer` takes no deallocator, so the bytes cannot be handed over

Running total: ≤ 0.45 ms per 8 MiB element.

## A `.swift` call (one answer, or a stream's elements)

Whole op: what the Apple API inside it takes — milliseconds to seconds for geocoding, PhotoKit or
Vision — over a fixed 5.4 µs a call (a bare thread hop and thread-safe callback alone: 2.1 µs). The
case that grows is a large `Codable` answer: 10.2 ms for 10,000 three-field structs, crossing the
~100 ms a server answer has at ~75k rows. Measured in bun with a scratch harness calling `swiftCall`
over a `DevLibraries` build, 5 rounds, median.

- encode a `Codable` answer with something faster than Foundation's `JSONEncoder` (a hand-written
  `Encoder` writing JSON straight into the reply buffer, or a binary format the JS side reads) ·
  ≤ 9.3 ms of the 10.2 ms at 10k rows (`JSONEncoder` alone, timed inside Swift) · ≈ 91% of a large
  answer, ≪ 1% of a call whose API takes milliseconds · a few hundred LOC of Swift `Encoder`, or a
  second wire format in both halves · f4ca143fa + the raw-bytes change · after it, `JSON.parse`
  at 0.6 ms is the next layer
- dispatch by an integer the generated module passes rather than a `switch` over the name's
  `String`, and keep one `JSONDecoder` / `JSONEncoder` per thread rather than one per call · ≤ 3.3 µs
  a call (5.4 against the 2.1 µs floor, all of it together) · < 1% of a call whose API takes 1 ms ·
  ~+20 LOC and a thread-local · f4ca143fa + the raw-bytes change · the thread hop itself, which
  38.247 requires
- a stream's elements: send what the reader's queue has room for in one reply rather than one
  `abide_swift_pull` and one callback per element · ≤ ~2 µs an element (4 µs an element over 1,000,
  the floor's hop 2.1 µs) · ≪ 1% of a stream whose elements are frames or chunks, ~50% of one of
  bare integers · a credit count on both sides and a batch reply kind · f4ca143fa + the raw-bytes
  change · the per-element thread-safe callback

Running total: ≈ 91% of a large `Codable` answer, nearly all of it one line (`JSONEncoder`).

## A call to the app's Rust (`rustCall`, one awaited call from a handler)

Whole op: a request whose handler awaits one Rust function that answers its `u32` argument —
49.0 / 49.3 µs over 5,000 requests to a bare `Bun.serve`, against 28.4 µs for the same request with
no call. The call alone, awaited one after another: 10.3 / 10.5 µs; 20,000 in flight at once:
6.2 / 6.3 µs each.

- run each call on a pool of threads rather than one `std::thread::spawn` per call, and dispatch by
  an integer the module passes rather than a `match` over the name's `&str`, with the name's
  `Buffer` made once per function rather than per call · ≤ ~8 µs a call (10.3 against the ~2 µs hop
  the Swift bridge measured as its floor; a bare spawn and join alone measured 13.6 / 20.4 µs, so the
  spawn is most of it) · ≈ 40% of a bare `Bun.serve` request, less of an rpc's, and a handler
  crosses a 16 ms frame only past ~1,600 calls awaited one after another · a pool sized and kept
  alive across calls, and a name → index table in both halves (~+40 LOC) · da9a22f88 + the bridge
  table change · the thread spawn itself; writing one integer's JSON measured 0.05 µs

## `abide dev` on an app with both builds (a save of a shared file)

Whole op: not yet measured — time a save of a shared `.abide` to both builds' reload, and the
startup to both windows, on the docs app.

- each build's `serveDev` keeps its own `KeptChecker` and its own recursive watcher over the one
  root, so a save of a shared file is type-checked and laid out twice and two checker processes are
  held for the session; one kept checker (its layouts are already keyed by build, `openChecker`) and
  one watcher dispatching each move to the builds that hold its path would do it once · ≤ one
  compile of the shared tree per save and one checker's memory · share unmeasured · `serveDev`
  split into a host owning the checker and watcher and a per-build server (~+80 LOC, a shared path
  in `serveDev` and `devWorker`) · 500542010 · `abide build` and `abide check` already share one
  checker across builds; the dev compile's own layers are the ones to time first
- `dev` awaits the web build's `serveDev` before starting the Mac build's, though only the Mac
  build's port depends on it; binding the web port first and compiling both at once hides one
  compile from startup · ≤ one compile with its checker spawn, once per `abide dev` · share
  unmeasured · ~+10 LOC · 500542010 · as above

## `abide dev --macos`, a save

Whole op: not yet measured — time a save of a page to the window's reload, on the docs app run with
`--macos`.

- each worker the save opens walks the tree again in `isSplit` (`devWorker`'s Develop menu), though
  which builds the app has moves only when a platform directory comes or goes; the listener could
  hand the worker the answer its own walk already reached · ≤ one `buildsOf` walk and one `holds`
  walk per build per save · share unmeasured · ~+5 LOC and a field on the worker's start message ·
  c1711503a · the compile itself

## A served app's requests

Whole op: an rpc call answered, at any n — measured nowhere yet.

- `build()` reads `process.env.ABIDE_BUILD` on every call, and ten modules call it, some per
  request (`abideModules`, `format/cached`); the build never changes under a running process, so
  it could be read once · ≤ one env lookup per call (bun's `process.env` is a getter onto the
  environment) · share unmeasured, and an env read is sub-microsecond against a request's
  hundreds · ~+2 LOC, but a test that sets `ABIDE_BUILD` after import then reads the first value ·
  c1711503a · the handler's own work

## A snapshot taken (38.300's pull, the Develop menu)

Whole op: one `GET` of the data folder, on an app whose database is ~100 MB — measured nowhere yet.

- `VACUUM INTO` runs on the event loop, so every request the app answers waits on the copy; a
  worker could run it · ≤ the copy's whole duration, off every other request's latency · share
  unmeasured · ~+30 LOC, and a framework worker is not carried by a compiled executable unless it is
  its own entry (`runNative` starts its thread on `Bun.main` for that reason), so the worker would
  need the same trick · c1711503a · the copy itself, which grows with the database

## A table's change read (`readable`, one change pulled)

Whole op: one change written to a table and read off its `readable` — measured nowhere yet.

- `prepare` (by way of `preparedConnection`) rebuilds the logged-column list and joins it into a
  signature on every `connection()` call, only to find it matches the one `PREPARED` holds; and
  `readable`'s pull reaches `connection()` once per change, beside every read and write through the
  table · ≤ one `describe` map hit, one `Set` or array of the columns and one `join` per call ·
  share unmeasured · ~+5 LOC, a signature kept per database and table and dropped where 47.40 logs
  more or a migration moves the columns · 5271fe428 · the SQLite read itself

## An executable's start, to its first answer

Whole op: median 18.4 ms over 7 runs, spread 18–21 ms (the scaffolded starter, `hello start`, first
`GET /` answered), Bun 1.5.0, bytecode as `abide build` compiles it.

- compile with `aot: true` in place of `bytecode` · at most the 18 ms the op is, and bun's own
  figure for a server is 78 → 22 ms, which bytecode has already taken most of · ≤ 18 ms of an op
  far under any frame a person waits on · the compiled program must type-check strictly: the
  emitted entry and each lowered `.abide` do not yet (`__built` implicitly `any`, `children` and
  `#src/…` indexed on `{}`, `private` outside `AppPackage`), and the checker would refuse an app's
  own type error at build time · 78dc21469 · none: the op is all start-up
