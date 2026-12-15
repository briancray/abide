---
'@abide/abide': minor
---

A server module can import a public Rust function by its file. Declare a crate at
`src/lib/Cargo.toml`, and `import { relief } from './lib/src/shade.rs'` is a function of the same
name answering a promise, typed by `abide check` from rustdoc's account of the crate (RULEBOOK
38.305, 38.315). Values cross as serde writes them, with `rename_all` and `rename` honored, and
`Vec<u8>` / `&[u8]` as a `Uint8Array` (38.306). Each call runs on a thread of its own, and an `Err` or
a panic rejects with its message (38.307, 38.308). An `impl Iterator` is a `ReadableStream` the
reader pulls one item at a time, and cancelling it drops the iterator (38.311-38.313). Both builds
carry the library inside the executable `abide build` writes, `--target` and `--platforms` included
(38.309, 38.317), and `abide dev` rebuilds the crate when a file of it changes (38.318). It needs a
Rust toolchain (https://rustup.rs); `async fn` is refused for now — call a runtime's `block_on`
inside a function that is not async (38.310).

The Swift bridge's calling convention is now shared with Rust's, so the two libraries read every
answer the same way.
