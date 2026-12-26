import { setDefaultTimeout } from 'bun:test'

// THE ONE DEADLINE every test and hook of the gate runs under, preloaded by the root `bunfig.toml`.
// It is there to end a HANG, never to time the work: a passing test costs nothing by it, and a
// loaded machine stretches a 200 ms build past bun's own 5 s. A test cut off there keeps running
// beside the tests after it, so one slow build was a whole file red. A test names a deadline of its
// own only where it needs LONGER than this.
//
// A preload, since `timeout` is no key `bunfig.toml` reads — and bun carries a preload's past the first
// file only under `--parallel` or `--isolate`, so every script naming more than one file passes one.
setDefaultTimeout(120_000)
