// 38.302-38.315 — THE APP'S OWN RUST: a crate at `src/lib/Cargo.toml`, described by rustdoc, built
// behind a bridge library, embedded in the executable `abide build` writes and called over `bun:ffi`
// from a handler by import; typed by `abide check`, fenced from the browser, and rebuilt under
// `abide dev` only when the crate moved. One app for every test, so the crate is built from nothing
// once and incrementally after.

import { afterAll, expect, test } from 'bun:test'
import { rename, rm } from 'node:fs/promises' // bun exposes no rename or removal of its own

import { spawned } from '@abide/harness/gate'

import { bridgeWaiting } from '#server/bridgeCall.ts'
import { bridgedFileOf } from '#server/bridgedFileOf.ts'
import { rustCall } from '#server/rustCall.ts'
import { rustLibrary } from '#server/rustLibrary.ts'

import { BIN } from './builtApp.ts'
import { HANG_MILLISECONDS } from './HANG_MILLISECONDS.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

const RUST =
    (await spawned(['cargo', '--version']).catch(() => undefined))?.exitCode ===
    0

afterAll(() => {
    removeTemporaryModules()
})

const APP = temporaryModule({
    'package.json': JSON.stringify({
        name: 'rust-app',
        version: '1.0.0',
        type: 'module',
    }),
    'src/index.abide': '<main>board</main>',
    'src/lib/Cargo.toml': `[package]
name = "shapes"
version = "0.1.0"
edition = "2021"

[dependencies]
serde = { version = "1", features = ["derive"] }
`,
    'src/lib/src/lib.rs':
        'pub mod receipts;\npub mod streams;\npub mod refused;\npub mod target;\n',
    // A module named as cargo's output directory is, which is a source all the same.
    'src/lib/src/target/mod.rs': 'pub fn aimed() -> u8 { 1 }\n',
    // 38.302-38.305 — Rust as written, imported by name.
    'src/lib/src/receipts.rs': `use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fmt;

/// What a receipt reads as.
#[derive(Serialize, Deserialize)]
#[serde(
    rename_all = "camelCase", // its fields as JavaScript names them
)]
pub struct Receipt {
    pub total_due: f64,
    /// Where it was paid in.
    pub currency: Option<String>,
    #[serde(rename = "items")] pub lines: Vec<String>,
    #[serde(skip)]
    pub note: String,
}

#[derive(Debug)]
pub struct EmptyReceipt;

impl fmt::Display for EmptyReceipt {
    fn fmt(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
        write!(formatter, "the receipt is empty")
    }
}

pub fn receipt(text: &str) -> Result<Receipt, EmptyReceipt> {
    let lines: Vec<String> = text.lines().map(String::from).collect();
    if lines.is_empty() {
        return Err(EmptyReceipt);
    }
    Ok(Receipt { total_due: lines.len() as f64 * 1.5, currency: None, lines, note: String::new() })
}

pub fn reversed(bytes: &[u8]) -> Vec<u8> {
    bytes.iter().rev().copied().collect()
}

// Bytes inside a struct, an optional, a map and a vector, as numbers in the JSON, through a struct
// that reaches itself.
#[derive(Serialize, Deserialize)]
pub struct Photo {
    pub name: String,
    pub bytes: Vec<u8>,
    pub thumbnail: Option<Vec<u8>>,
    pub tags: HashMap<String, Vec<u8>>,
    pub children: Vec<Photo>,
}

pub fn flipped(photo: Photo, extra: Vec<Vec<u8>>) -> Photo {
    let mut children: Vec<Photo> = photo.children.into_iter().map(|child| flipped(child, vec![])).collect();
    for bytes in extra {
        children.push(Photo { name: "extra".into(), bytes, thumbnail: None, tags: HashMap::new(), children: vec![] });
    }
    Photo {
        name: photo.name,
        bytes: photo.bytes.into_iter().rev().collect(),
        thumbnail: photo.thumbnail,
        tags: photo.tags.into_iter().map(|(key, value)| (key, value.into_iter().rev().collect())).collect(),
        children,
    }
}

pub fn joined(first: Vec<u8>, separator: String, second: Option<Vec<u8>>) -> Vec<u8> {
    let mut out = first;
    out.extend(separator.into_bytes());
    out.extend(second.unwrap_or_else(|| b"none".to_vec()));
    out
}

pub fn panics(value: u8) -> u8 {
    if value > 0 {
        panic!("boom at {value}");
    }
    value
}

static HELD: std::sync::Mutex<bool> = std::sync::Mutex::new(false);
static RELEASED: std::sync::Condvar = std::sync::Condvar::new();

/// Blocks its thread until \`release\` is called.
pub fn held() -> String {
    let mut released = HELD.lock().unwrap();
    while !*released {
        released = RELEASED.wait(released).unwrap();
    }
    "released".to_string()
}

pub fn release() {
    *HELD.lock().unwrap() = true;
    RELEASED.notify_all();
}

/// Named for a Rust keyword, and answering what no base64 reads as.
pub fn r#type() -> String {
    "not base64!".to_string()
}
`,
    // 38.308-38.310 — iterators, pulled.
    'src/lib/src/streams.rs': `use std::sync::atomic::{AtomicUsize, Ordering};

static MADE: AtomicUsize = AtomicUsize::new(0);
static ENDED: AtomicUsize = AtomicUsize::new(0);

pub fn frames(count: u32) -> impl Iterator<Item = u32> {
    (0..count).inspect(|_| {
        MADE.fetch_add(1, Ordering::SeqCst);
    })
}

pub fn frames_made() -> usize {
    MADE.load(Ordering::SeqCst)
}

struct Endless(u32);

impl Iterator for Endless {
    type Item = u32;
    fn next(&mut self) -> Option<u32> {
        self.0 += 1;
        Some(self.0)
    }
}

impl Drop for Endless {
    fn drop(&mut self) {
        ENDED.fetch_add(1, Ordering::SeqCst);
    }
}

pub fn endless() -> Box<dyn Iterator<Item = u32> + Send> {
    Box::new(Endless(0))
}

pub fn endings() -> usize {
    ENDED.load(Ordering::SeqCst)
}

pub fn ticks() -> impl Iterator<Item = u32> {
    (1..=3).map(|tick| if tick == 3 { panic!("the ticks ran out") } else { tick })
}

pub fn chunks() -> impl Iterator<Item = Vec<u8>> {
    vec![vec![1, 2], vec![3]].into_iter()
}

pub fn counted(count: u32) -> Result<impl Iterator<Item = u32>, String> {
    if count == 0 {
        return Err("nothing to count".to_string());
    }
    Ok(1..=count)
}
`,
    // 38.307 — what no import crosses, in a file nothing imports, so the build stands.
    'src/lib/src/refused.rs': `use serde::{Deserialize, Serialize};

pub async fn later() -> u8 { 1 }

pub fn generic<T: Clone>(value: T) -> T { value }

#[derive(Serialize, Deserialize)]
pub struct Inner { pub a: u8 }

#[derive(Serialize, Deserialize)]
pub struct Flat {
    #[serde(flatten)]
    pub inner: Inner,
}

pub fn flat(value: Flat) -> u8 { value.inner.a }

pub fn borrowed_back(text: &str) -> &str { text }

pub fn counter() -> std::cell::Cell<u8> { std::cell::Cell::new(0) }

pub fn delete(id: u32) -> u32 { id }
`,
    'src/receipts.rpc.ts': `import { rpc } from '@abide/abide/server'

import { flipped, held, joined, panics, receipt, release, reversed } from './lib/src/receipts.rs'
import { chunks, counted, endings, endless, frames, frames_made, ticks } from './lib/src/streams.rs'

const all = async <Item>(stream: ReadableStream<Item>) => {
    const read: Item[] = []
    for await (const each of stream) read.push(each)
    return read
}

export default rpc(async (args: { step: string }) => {
    if (args.step === 'receipt') return receipt('milk\\nbread')
    if (args.step === 'empty') return receipt('').catch((error: Error) => error.message)
    if (args.step === 'bytes') return [...(await reversed(new Uint8Array([1, 2, 3])))]
    if (args.step === 'joined')
        return [
            new TextDecoder().decode(await joined(new TextEncoder().encode('ab'), '-', new TextEncoder().encode('cde'))),
            new TextDecoder().decode(await joined(new TextEncoder().encode('ab'), '+', undefined)),
        ]
    if (args.step === 'photo') {
        const sent = {
            name: 'a',
            bytes: new Uint8Array([1, 2, 3]),
            tags: { x: new Uint8Array([4, 5]) },
            children: [{ name: 'b', bytes: new Uint8Array([6, 7]), tags: {}, children: [] }],
        }
        const photo = await flipped(sent, [new Uint8Array([8])])
        return [
            sent.bytes instanceof Uint8Array,
            photo.bytes instanceof Uint8Array,
            [...photo.bytes],
            photo.thumbnail ?? 'none',
            [...(photo.tags.x ?? [])],
            photo.children.map((child) => [child.name, [...child.bytes]]),
        ]
    }
    if (args.step === 'panic') return panics(1).catch((error: Error) => error.message)
    if (args.step === 'held') return held()
    if (args.step === 'release') return release().then(() => 'signalled')
    if (args.step === 'pulled') {
        const before = await frames_made()
        const reader = frames(1000).getReader()
        await reader.read()
        await Bun.sleep(200)
        const made = (await frames_made()) - before
        await reader.cancel()
        return made
    }
    if (args.step === 'cancel') {
        const before = await endings()
        const reader = endless().getReader()
        await reader.read()
        await reader.cancel()
        for (let attempt = 0; attempt < 50 && (await endings()) === before; attempt++)
            await Bun.sleep(20)
        return (await endings()) - before
    }
    if (args.step === 'ticks') {
        const read: (number | string)[] = []
        try {
            for await (const tick of ticks()) read.push(tick)
        } catch (error) {
            read.push((error as Error).message)
        }
        return read
    }
    if (args.step === 'chunks')
        return (await all(chunks())).map((chunk) => [chunk instanceof Uint8Array, ...chunk])
    if (args.step === 'counted')
        return [await all(counted(3)), await all(counted(0)).catch((error: Error) => error.message)]
    return 'unknown'
})
`,
})

/** `abide <command>` on the app, from its package. */
function abide(command: string[]) {
    return spawned(['bun', BIN, ...command, '--root', `${APP}/src`], {
        cwd: APP,
        // A crate built from nothing compiles serde first, which takes most of a minute beside the
        // rest of the gate.
        deadline: 240_000,
    })
}

// 38.311, 38.312 — A `.rs` IMPORT IS TYPED by the declaration the crate's build wrote, and refused to
// the browser's bundle. THE REVERT: drop the `.rs.d.ts` stand-in from `ShadowHost`; the check
// reports the module as not found rather than the two type errors. THE REVERT: drop `rs` from
// `fenceServer`'s filter; the browser's bundle reaches `bun:ffi` through the module and fails there,
// naming neither the file nor the clause.
test.skipIf(!RUST)(
    'abide check types a .rs import, and the browser bundle refuses one — 38.311, 38.312',
    async () => {
        // Nothing built: the check builds the crate itself. THE FIRST TEST OF THE FILE, so the build
        // from nothing it needs is the one the tests after it build on — run later, it is a second. THE REVERT: drop the build from
        // `check`; the import is a module not found, and neither type error is reported.
        await rm(`${APP}/.abide/rust`, { recursive: true, force: true })
        const typed = `${APP}/src/typed.rpc.ts`
        await Bun.write(
            typed,
            `import { rpc } from '@abide/abide/server'

import { receipt, reversed } from './lib/src/receipts.rs'

export const kept = rpc(async () => new Blob([await reversed(new Uint8Array([1]))]))

export default rpc(async () => {
    const read = await receipt(42)
    const due: string = read.totalDue
    return due
})
`,
        )
        try {
            const checked = await abide(['check'])
            const said = `${checked.stdout}${checked.stderr}`
            expect(said).toContain(
                "Argument of type 'number' is not assignable to parameter of type 'string'",
            )
            expect(said).toContain(
                "Type 'number' is not assignable to type 'string'",
            )
            // THE REVERT: declare bytes as a bare `Uint8Array`, a view of any buffer, which no
            // `Blob` takes.
            expect(said).not.toContain('BlobPart')
        } finally {
            await rm(typed, { force: true })
        }
        const leak = `${APP}/src/leak.abide`
        await Bun.write(
            leak,
            `<script>
import { reversed } from './lib/src/receipts.rs'
const shown = reversed
</script>
<main>{String(shown)}</main>
`,
        )
        try {
            const built = await abide(['build', '--web'])
            expect(built.stderr).toContain(
                "lib/src/receipts.rs is Rust, which runs on the server, and the browser's bundle imports it",
            )
            expect(built.exitCode).not.toBe(0)
        } finally {
            await rm(leak, { force: true })
        }
    },
    300_000,
)

// 38.302-38.306, 38.308-38.310 — THE EXECUTABLE CALLS ITS OWN RUST, with the library the build left
// beside it moved away: what it calls is the copy embedded in it. THE REVERT: drop the embedded
// entrypoint from `compileExecutable`; the library does not open, and every step answers 500.
// THE REVERT: call `abide_answer`'s body where it is called rather than on a thread of its own;
// `held` holds the server's own thread, the release is never answered, and the fetch times out.
// THE REVERT: answer an `Err` as `null`; `empty` reads `undefined`. THE REVERT: drop the
// `catch_unwind` around a call; the panic crosses `extern "C"`, which aborts the server.
// THE REVERT: loop on `items.next()` without `stream.asked()`; `pulled` reads 1000 made for one read.
// THE REVERT: drop `bridgeStream`'s `opened?.cancel(id)`; `cancel` reads 0 endings.
test.skipIf(!RUST)(
    'abide build embeds the crate and the executable calls it by import — 38.302, 38.303, 38.304, 38.305, 38.306, 38.308, 38.309, 38.310',
    async () => {
        const built = await abide(['build', '--web'])
        expect(built.stderr).not.toContain('error')
        expect(built.exitCode).toBe(0)
        const library = `${APP}/.abide/rust/library`
        await rename(library, `${library}-moved`)
        const free = Bun.serve({ port: 0, fetch: () => new Response() })
        const port = free.port
        free.stop(true)
        const served = Bun.spawn(
            [`${APP}/dist/web/rust-app`, 'start', '--port', String(port)],
            { cwd: '/', stdout: 'ignore', stderr: 'ignore' },
        )
        try {
            let answer: Response | undefined
            for (
                let attempt = 0;
                attempt < 300 && answer === undefined;
                attempt++
            )
                answer = await fetch(`http://127.0.0.1:${port}/`).catch(() =>
                    Bun.sleep(100).then(() => undefined),
                )
            const step = (name: string) =>
                fetch(`http://127.0.0.1:${port}/receipts?step=${name}`, {
                    signal: AbortSignal.timeout(20_000),
                }).then((response) => response.json())
            // serde's own names: `rename_all`, a field's `rename`, and a `skip`ped field left out.
            expect(await step('receipt')).toEqual({
                totalDue: 3,
                items: ['milk', 'bread'],
            })
            expect(await step('empty')).toBe('the receipt is empty')
            expect(await step('panic')).toBe('boom at 1')
            expect(await step('bytes')).toEqual([3, 2, 1])
            // Bytes parameters as their bytes, after the JSON: each where it lies, an absent one `None`.
            expect(await step('joined')).toEqual(['ab-cde', 'ab+none'])
            // Bytes inside what crosses as JSON, as numbers there, and the caller's value left as it was.
            expect(await step('photo')).toEqual([
                true,
                true,
                [3, 2, 1],
                'none',
                [5, 4],
                [
                    ['b', [7, 6]],
                    ['extra', [8]],
                ],
            ])
            // 38.304 — `held` blocks its thread until `release` signals: run on the thread JS runs
            // on, it would hold the server too, and the release would never be answered.
            const holding = step('held')
            await Bun.sleep(200)
            expect(await step('release')).toBe('signalled')
            expect(await holding).toBe('released')
            // 38.308-38.310 — no more made than the reader asked for (one read, one queued), a cancel
            // that drops the iterator, a panic after its items, an `Err` before any, and bytes as items.
            expect(await step('pulled')).toBeLessThanOrEqual(2)
            expect(await step('cancel')).toBe(1)
            expect(await step('ticks')).toEqual([1, 2, 'the ticks ran out'])
            expect(await step('counted')).toEqual([
                [1, 2, 3],
                'nothing to count',
            ])
            expect(await step('chunks')).toEqual([
                [true, 1, 2],
                [true, 3],
            ])
        } finally {
            served.kill()
            await served.exited
            await rename(`${library}-moved`, library)
        }
    },
    300_000,
)

// 38.307 — WHAT NO IMPORT CROSSES is refused, naming the function and why, for the file declaring
// it. THE REVERT: drop the `is_async` check; `later` is bridged, and the bridge fails to compile the
// future it hands serde — exit 1 for every build of the crate.
test.skipIf(!RUST)(
    'an import of a file declaring what no import crosses is refused, naming each function — 38.307',
    async () => {
        expect(await rustLibrary(`${APP}/src`)).toBeDefined()
        const file = bridgedFileOf(`${APP}/src/lib/src/refused.rs`)
        expect(file).not.toBeInstanceOf(Error)
        const refusal = (file as { refusal: string }).refusal
        expect(refusal).toContain(
            "refused::later is async, which no import runs: call a runtime's block_on",
        )
        expect(refusal).toContain('refused::generic is generic')
        expect(refusal).toContain(
            'refused::flat takes Flat, whose field Flat.inner carries #[serde(flatten)]',
        )
        expect(refusal).toContain('refused::borrowed_back answers &str')
        expect(refusal).toContain('Cell<u8>, which no import crosses')
        // THE REVERT: drop the reserved-name check; the module exports `const delete`, a syntax error
        // naming no Rust.
        expect(refusal).toContain(
            'refused::delete is named for a word JavaScript reserves',
        )
    },
    240_000,
)

// 38.313, 38.315 — A SAVE THAT MOVED NOTHING IN THE CRATE runs no cargo: the staged library is the
// same file, found with no Rust toolchain on the path, and an edit to a `.rs` file builds a new one.
// THE REVERT: drop the stamp comparison; the second build stages the library afresh, a new file.
// A NEW FILE IS ITS INODE AND ITS CHANGE TIME TOGETHER: Linux hands a file staged afresh the inode
// the one it replaced just freed, so the inode alone reads the same across a rebuild. THE REVERT: ask cargo for its version ahead of the stamp; the build with no toolchain on
// the path is refused. THE REVERT: skip a directory named `target` at any depth; the edit to the
// module `src/target` builds nothing.
test.skipIf(!RUST)(
    'the crate is rebuilt only when a file of it moved — 38.313, 38.315',
    async () => {
        const staged = (await rustLibrary(`${APP}/src`)) as string
        const fileOf = async () => {
            const { ino, ctimeMs } = await Bun.file(staged).stat()
            return `${ino}:${ctimeMs}`
        }
        const first = await fileOf()
        const path = process.env.PATH
        process.env.PATH = ''
        try {
            expect(await rustLibrary(`${APP}/src`)).toBe(staged)
        } finally {
            process.env.PATH = path
        }
        expect(await fileOf()).toBe(first)
        const nested = `${APP}/src/lib/src/target/mod.rs`
        await Bun.write(nested, `${await Bun.file(nested).text()}\n`)
        await rustLibrary(`${APP}/src`)
        const second = await fileOf()
        expect(second).not.toBe(first)
        const source = `${APP}/src/lib/src/streams.rs`
        await Bun.write(source, `${await Bun.file(source).text()}\n`)
        await rustLibrary(`${APP}/src`)
        expect(await fileOf()).not.toBe(second)
    },
    240_000,
)

// 38.313 — TWO BUILDS AT ONCE, as `abide dev` serving both builds starts on every save, build the
// crate once: the second waits for the first and finds its stamp. THE REVERT: call `builtLibrary`
// directly; both run cargo and stage the library, and the second's is a new inode under the first's.
test.skipIf(!RUST)(
    'two builds of one crate at once build it once — 38.313',
    async () => {
        const source = `${APP}/src/lib/src/streams.rs`
        await Bun.write(source, `${await Bun.file(source).text()}\n`)
        const builds = [rustLibrary(`${APP}/src`), rustLibrary(`${APP}/src`)]
        const staged = (await Promise.race(builds)) as string
        const first = (await Bun.file(staged).stat()).ino
        await Promise.all(builds)
        expect((await Bun.file(staged).stat()).ino).toBe(first)
    },
    240_000,
)

// 38.302, 38.304 — AN ANSWER THAT DOES NOT READ as its type rejects its call, and the buffer is
// freed. THE REVERT: drop the try around the decode; the throw escapes the callback and the call
// never settles.
// `r#type` is named by a keyword, which the bridge writes back raw — without it the crate fails to
// build. A library that did not open is opened again on the next call. THE REVERT: keep the
// failure as the bridge; the call to the library that is there is refused as the first was.
test.skipIf(!RUST)(
    'an answer that fails to decode rejects its call; a keyword-named function is called — 38.302, 38.304',
    async () => {
        const staged = (await rustLibrary(`${APP}/src`)) as string
        expect(
            await rustCall(
                `${APP}/nowhere.library`,
                'receipts::type',
                [],
                'json',
            ).catch((error: Error) => error.message),
        ).toContain("the app's Rust library did not open")
        expect(await rustCall(staged, 'receipts::type', [], 'json')).toBe(
            'not base64!',
        )
        const settled = await Promise.race([
            rustCall(staged, 'receipts::type', [], 1).then(
                () => 'resolved',
                (error: Error) => error.name,
            ),
            Bun.sleep(HANG_MILLISECONDS).then(() => 'still waiting'),
        ])
        expect(settled).toBe('SyntaxError')
        expect(bridgeWaiting()).toBe(false)
    },
    240_000,
)

// 38.314 — A PLATFORM WHOSE TARGET IS NOT THERE is refused before anything is written, naming the
// command that installs it. THE REVERT: drop the installed-targets check; cargo fails on the missing
// standard library instead, naming nothing to run.
test.skipIf(!RUST)(
    'abide build refuses a platform whose Rust target is not installed — 38.314',
    async () => {
        const installed = await spawned([
            'rustup',
            'target',
            'list',
            '--installed',
        ]).catch(() => undefined)
        const missing = [
            'x86_64-unknown-linux-gnu',
            'aarch64-unknown-linux-gnu',
        ]
        const platform = ['linux-x64', 'linux-arm64'][
            missing.findIndex(
                (target) => !installed?.stdout.split('\n').includes(target),
            )
        ]
        if (installed?.exitCode !== 0 || platform === undefined) return
        const built = await abide(['build', '--web', '--target', platform])
        expect(built.stderr).toContain(
            `its target for ${platform} is not installed`,
        )
        expect(built.stderr).toContain('rustup target add')
        expect(built.exitCode).toBe(1)
    },
)
