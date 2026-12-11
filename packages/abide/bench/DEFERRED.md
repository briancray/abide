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
  43.8 ms; the second site, 39 calls, 0.1–0.3 ms) · ≈ 0.8%, and only if the TS7 client pipelines
  requests · ~0 LOC · fbd515951 · `reactiveMembers` itself: 4.3–5.7 s summed per run (the calls
  overlap, so its wall-clock share is less) — the layer to measure next
- `ShadowHost.entriesIn` walks every shadow and runs `dirname` on each per directory listed; a
  directory → shadow names map makes it one lookup · ≤ 115 ms (the walk alone: 107.9 / 119.9 /
  114.4 ms; 1188 calls × 1573 shadows ≈ 1.87M `dirname`) · ≈ 2.2% · ~+10 LOC · fbd515951 · grows
  as directories × shadows, so near a second at 10× the shadows

Running total: ≈ 3% (≤ 160 ms).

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
