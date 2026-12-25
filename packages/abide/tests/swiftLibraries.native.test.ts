// 38.232-38.238 — THE NATIVE APP'S OWN CODE: a Swift package built into the `.app`'s `Frameworks`,
// signed inside out, and called over `bun:ffi` from a handler through `ABIDE_LIBRARY_DIR`; and the same
// directory under `abide dev`, rebuilt only when what it is built from moves. One app for every
// test, so the Swift package is built from nothing once and incrementally after.

import { afterAll, expect, test } from 'bun:test'
import { mkdir, rm } from 'node:fs/promises' // bun exposes no directory creation or removal of its own

import { spawned } from '@abide/harness/gate'

import { DevLibraries } from '#server/DevLibraries.ts'

import { addressOf, BIN, UNBUNDLED_BUILD } from './builtApp.ts'
import { nativeBuild, removeWorkspaces, workspace } from './nativeBuild.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

const SWIFT =
    process.platform === 'darwin' &&
    (await spawned(['xcode-select', '--print-path'])).exitCode === 0

afterAll(async () => {
    await removeWorkspaces()
    removeTemporaryModules()
})

const APP = temporaryModule({
    'package.json': JSON.stringify({
        name: 'swift-app',
        version: '1.0.0',
        type: 'module',
    }),
    'src/index.abide': '<main>board</main>',
    'src/greet.rpc.ts': `import { dlopen, FFIType } from 'bun:ffi'
import { config, rpc } from '@abide/abide/server'

export default rpc((args: { n: number }) => {
    const library = dlopen(\`\${config.get().ABIDE_LIBRARY_DIR}/libGreeter.dylib\`, {
        greeter_answer: { args: [FFIType.i32], returns: FFIType.i32 },
    })
    return library.symbols.greeter_answer(args.n)
})
`,
    'src/macos/lib/Package.swift': `// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "Greeter",
    platforms: [.macOS("15.0")],
    products: [.library(name: "Greeter", type: .dynamic, targets: ["Greeter"])],
    targets: [.target(name: "Greeter")]
)
`,
    'src/macos/lib/Sources/Greeter/Greeter.swift': `@_cdecl("greeter_answer")
public func greeterAnswer(_ value: Int32) -> Int32 { value * 2 }
`,
    'src/macos/lib/Contents/Resources/notes.txt': 'carried as written',
    'src/macos/lib/Info.plist': `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
    <key>NSPhotoLibraryUsageDescription</key>
    <string>Sort the photos.</string>
</dict>
</plist>
`,
    // 38.245-38.248 — Swift as written, imported by name.
    'src/macos/lib/Sources/Greeter/Receipts.swift': `import Foundation

public struct Receipt: Codable {
    public let total: Double
    public let currency: String?
    public let lines: [String]
}

public struct EmptyReceipt: LocalizedError {
    public var errorDescription: String? { "the receipt is empty" }
}

public func receipt(_ text: String) throws -> Receipt {
    let lines = text.split(separator: "\\n").map(String.init)
    if lines.isEmpty { throw EmptyReceipt() }
    return Receipt(total: Double(lines.count) * 1.5, currency: nil, lines: lines)
}

public func reversed(_ bytes: Data) -> Data { Data(bytes.reversed()) }
// A parameter JavaScript reserves the name of, which the module names by its place.
public func kept(_ new: Int) -> Int { new }

// \`Data\` inside a struct, an optional, a dictionary and an array, as base64 in the JSON, through a
// struct that reaches itself.
public struct Photo: Codable {
    public let name: String
    public let bytes: Data
    public let thumbnail: Data?
    public let tags: [String: Data]
    public let children: [Photo]
}

public func flipped(_ photo: Photo, _ extra: [Data]) -> Photo {
    Photo(
        name: photo.name,
        bytes: Data(photo.bytes.reversed()),
        thumbnail: photo.thumbnail,
        tags: photo.tags.mapValues { Data($0.reversed()) },
        children: photo.children.map { flipped($0, []) }
            + extra.map { Photo(name: "extra", bytes: $0, thumbnail: nil, tags: [:], children: []) }
    )
}

public func joined(_ first: Data, _ separator: String, _ second: Data?) -> Data {
    var out = first
    out.append(Data(separator.utf8))
    out.append(second ?? Data("none".utf8))
    return out
}

public func doubled(by factor: Int, _ value: Int) async -> Int { value * factor }

// 38.263 — the bundle the process runs as, the reason it names for Photos, and whether the platform
// reads the process as responsible for itself rather than for whatever started it.
@_silgen_name("responsibility_get_pid_responsible_for_pid")
func responsibleFor(_ pid: pid_t) -> pid_t

public func hostedAs() -> [String] {
    [
        Bundle.main.bundleIdentifier ?? "none",
        Bundle.main.object(forInfoDictionaryKey: "NSPhotoLibraryUsageDescription") as? String ?? "none",
        responsibleFor(getpid()) == getpid() ? "responsible" : "answers to its parent",
    ]
}

let gate = DispatchSemaphore(value: 0)
public func held() -> String { gate.wait(); return "released" }
public func release() { gate.signal() }

// 38.256 — answered on the main thread, as CLGeocoder and PhotoKit answer: the main queue, then the
// main run loop.
public func onMain() async -> Bool {
    await withCheckedContinuation { continuation in
        DispatchQueue.main.async {
            RunLoop.main.perform { continuation.resume(returning: Thread.isMainThread) }
        }
    }
}

// 38.257 — isolated to the main actor, as a wrapper of MapKit or AppKit is: one synchronous, one
// not; and to an actor of the app's own, where the isolation is checked by the actor itself.
@MainActor public func mainActorThread() -> Bool { Thread.isMainThread }
@MainActor public func mainActorLater(_ value: Int) async -> Int { value + 1 }

@globalActor public actor Ledger { public static let shared = Ledger() }
@Ledger var entries = 0
@Ledger public func record() -> Int {
    Ledger.shared.assertIsolated()
    entries += 1
    return entries
}
`,
    // 38.252 — streams, pulled an element at a time and cancelled from the reader.
    'src/macos/lib/Sources/Greeter/Frames.swift': `import Foundation

final class Count: @unchecked Sendable {
    private let lock = NSLock()
    private var value = 0
    func next() -> Int { lock.lock(); defer { lock.unlock() }; value += 1; return value }
    func read() -> Int { lock.lock(); defer { lock.unlock() }; return value }
}

let made = Count()
let ends = Count()

public func frames(_ count: Int) -> AsyncStream<Data> {
    let index = Count()
    return AsyncStream(unfolding: {
        let at = index.next()
        if at > count { return nil }
        _ = made.next()
        return Data([UInt8(at - 1)])
    })
}

public func framesMade() -> Int { made.read() }

struct RanOut: LocalizedError {
    var errorDescription: String? { "the ticks ran out" }
}

public func ticks() -> AsyncThrowingStream<Int, Error> {
    AsyncThrowingStream { continuation in
        continuation.yield(1)
        continuation.yield(2)
        continuation.finish(throwing: RanOut())
    }
}

public func endless() -> AsyncStream<Int> {
    AsyncStream { continuation in
        continuation.onTermination = { _ in _ = ends.next() }
        Task {
            var tick = 0
            while true {
                tick += 1
                if case .terminated = continuation.yield(tick) { return }
                try? await Task.sleep(nanoseconds: 10_000_000)
            }
        }
    }
}

public func endings() -> Int { ends.read() }

// No stream type behind either: what \`map\` answers, and a sequence opened from \`any\`.
public func evens(_ count: Int) -> some AsyncSequence<Int, Never> {
    AsyncStream { continuation in
        for at in 1...count { continuation.yield(at) }
        continuation.finish()
    }.map { $0 * 2 }
}

public func words() -> any AsyncSequence<String, any Error> {
    AsyncThrowingStream { continuation in
        continuation.yield("one")
        continuation.finish(throwing: RanOut())
    }.map { $0.uppercased() }
}
`,
    // 38.249 — what no import crosses, refused only where it is imported.
    'src/macos/lib/Sources/Greeter/Refused.swift': `import Foundation
public func pointer(_ at: UnsafeRawPointer) {}
public func twice(_ value: Int) -> Int { value * 2 }
public func twice(_ value: String) -> String { value + value }
public func delete(_ id: Int) -> Int { id }
public func drain(_ values: AsyncStream<Int>) {}
public func numbers() -> some Sequence<Int> { [1] }
public struct Pinned: Codable { public let at: Date }
public func pinned(_ at: Pinned) {}
public struct Ring: Codable { public let links: [Link]; public let at: Date }
public struct Link: Codable { public let ring: [Ring] }
public func ring(_ value: Ring) {}
public func link(_ value: Link) {}
`,
    'src/lib/Loose.swift': 'public func loose() {}\n',
    'tsconfig.json': JSON.stringify({
        compilerOptions: {
            strict: true,
            target: 'esnext',
            module: 'preserve',
            moduleResolution: 'bundler',
            allowImportingTsExtensions: true,
            types: [],
        },
        include: ['**/*'],
    }),
    'src/macos/receipts.rpc.ts': `import { rpc } from '@abide/abide/server'
import { doubled, flipped, held, hostedAs, joined, kept, mainActorLater, mainActorThread, onMain, receipt, record, release, reversed } from './lib/Sources/Greeter/Receipts.swift'
import { endings, endless, evens, frames, framesMade, ticks, words } from './lib/Sources/Greeter/Frames.swift'

export default rpc(async (args: { step: string }) => {
    if (args.step === 'frames') {
        const stream: ReadableStream<Uint8Array> = frames(3)
        return new Response(stream)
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
    if (args.step === 'sequences') {
        const read: (number | string)[] = []
        const doubled: ReadableStream<number> = evens(3)
        for await (const even of doubled) read.push(even)
        try {
            for await (const word of words()) read.push(word)
        } catch (error) {
            read.push((error as Error).message)
        }
        return read
    }
    if (args.step === 'pulled') {
        const before = await framesMade()
        const reader = frames(1000).getReader()
        await reader.read()
        await Bun.sleep(200)
        const made = (await framesMade()) - before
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
    if (args.step === 'receipt') return receipt('milk\\nbread')
    if (args.step === 'empty') return receipt('').catch((error: Error) => error.message)
    if (args.step === 'bytes') return [...(await reversed(new Uint8Array([1, 2, 3])))]
    if (args.step === 'kept') return kept(4)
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
    if (args.step === 'doubled') return doubled(2, 21)
    if (args.step === 'host') return hostedAs()
    if (args.step === 'held') return held()
    if (args.step === 'main') return onMain()
    if (args.step === 'actor') return [await mainActorThread(), await mainActorLater(41), await record()]
    await release()
    return 'signalled'
})
`,
})

// 38.232, 38.233 — A PREBUILT LIBRARY WITH NO SIGNATURE, as one copied in from elsewhere may come:
// the linker signs what it writes ad hoc, and `codesign` takes a bundle around ad hoc signed code,
// so only an unsigned one shows the bundle's nested code being signed by abide.
if (SWIFT) {
    const plain = `${APP}/src/macos/lib/Contents/Frameworks/libPlain.dylib`
    await Bun.write(`${APP}/plain.c`, 'int plain_answer(void) { return 7; }\n')
    await mkdir(`${APP}/src/macos/lib/Contents/Frameworks`, {
        recursive: true,
    })
    await spawned(['clang', '-dynamiclib', `${APP}/plain.c`, '-o', plain])
    await spawned(['codesign', '--remove-signature', plain])
}

// 38.249, 38.250, 38.251 — A `.swift` IMPORT IS TYPED by what its file declares, and A FILE NO IMPORT
// CROSSES IS REFUSED where it is imported: a type with no crossing and a name declared twice name the
// function, and a file outside the package names the package. THE REVERT: answer `undefined` from
// the `.swift.d.ts` stand-in; the check reports the import has no declaration rather than the
// argument's type. THE REVERT: drop the `refusal` throw; `compile` builds the refused import. THE
// REVERT: drop the reserved-name check in `claimedName`; `delete` is exported, and the build fails
// on the module's syntax rather than naming the function. THE
// REVERT: roll back nothing when a struct is refused; `Link`, finished while `Ring` was being walked,
// keeps crossing and `link` is built. THE
// REVERT: drop `.swift` from `fenceServer`'s filter; the page fails on `bun:ffi` in a browser bundle, naming
// neither the file nor where Swift runs.
test.skipIf(!SWIFT)(
    'abide check types a .swift import, and the build refuses a file no import crosses — 38.249, 38.250, 38.251',
    async () => {
        // Nothing built: the check builds the package itself. THE FIRST TEST OF THE FILE, so the build
        // from nothing it needs is the one the tests after it build on — run later, it is a second. THE REVERT: drop the build from
        // `check`; the import is a module not found rather than the argument's type.
        await rm(`${APP}/.abide/swift`, { recursive: true, force: true })
        await rm(`${APP}/.abide/macos/Frameworks.stamp`, { force: true })
        const wrong = `${APP}/src/macos/wrong.rpc.ts`
        await Bun.write(
            wrong,
            `import { rpc } from '@abide/abide/server'
import { doubled } from './lib/Sources/Greeter/Receipts.swift'

export default rpc(() => doubled(2, 'twenty-one'))
`,
        )
        try {
            const checked = await spawned(
                ['bun', BIN, 'check', '--root', `${APP}/src`],
                { cwd: APP },
            )
            expect(checked.stdout).toContain('wrong.rpc.ts')
            expect(checked.stdout).toContain(
                "Argument of type 'string' is not assignable to parameter of type 'number'",
            )
            expect(checked.stdout).not.toContain('receipts.rpc.ts')
            expect(checked.exitCode).toBe(1)
        } finally {
            await rm(wrong)
        }
        const cases: [string, string, string[]][] = [
            [
                './lib/Sources/Greeter/Refused.swift',
                'pointer',
                [
                    'the public function pointer(_:) takes UnsafeRawPointer, which no import crosses',
                    'declares more than one public function named twice',
                    'the public function delete(_:) is named for a word JavaScript reserves',
                    'the public function drain(_:) takes AsyncStream<Int>',
                    'the public function numbers() answers some Sequence<Int>',
                    'the public function pinned(_:) takes Pinned, whose field Pinned.at is Date, which no import crosses',
                    // Whichever is walked first, the struct reaching a refused one is refused too.
                    'the public function ring(_:) takes Ring, whose field Ring.at is Date',
                    'the public function link(_:) takes Link, whose field Link.ring is [Ring], whose field Ring.at is Date',
                ],
            ],
            [
                '../lib/Loose.swift',
                'loose',
                ["is Swift outside src/macos/lib/Package.swift's package"],
            ],
        ]
        for (const [file, name, says] of cases) {
            const importing = `${APP}/src/macos/refused.rpc.ts`
            await Bun.write(
                importing,
                `import { rpc } from '@abide/abide/server'
import { ${name} } from '${file}'

export default rpc(() => String(${name}))
`,
            )
            try {
                // The `.app`, whose executable bundles the app's server code, where the unbundled
                // build leaves it to load; `--unsigned`, so nothing waits on an identity.
                const built = await spawned(
                    [
                        'bun',
                        BIN,
                        'build',
                        '--macos',
                        '--unsigned',
                        '--root',
                        `${APP}/src`,
                        '--out',
                        `${await workspace()}/refused`,
                    ],
                    { cwd: APP },
                )
                for (const said of says)
                    expect(`${built.stdout}${built.stderr}`).toContain(said)
                expect(built.exitCode).toBe(1)
            } finally {
                await rm(importing)
            }
        }
        // A page's script runs in the browser too, where no Swift is.
        const page = `${APP}/src/macos/swifty/index.abide`
        await Bun.write(
            page,
            `<script>
import { doubled } from '../lib/Sources/Greeter/Receipts.swift'
</script>

<main>{String(doubled)}</main>
`,
        )
        try {
            const built = await spawned(
                [
                    'bun',
                    UNBUNDLED_BUILD,
                    '--macos',
                    '--root',
                    `${APP}/src`,
                    '--out',
                    await workspace(),
                ],
                { cwd: APP },
            )
            expect(`${built.stdout}${built.stderr}`).toContain(
                'Receipts.swift is Swift, which runs on the server',
            )
            expect(built.exitCode).toBe(1)
        } finally {
            await rm(`${APP}/src/macos/swifty`, { recursive: true })
        }
    },
    300_000,
)

// 38.232, 38.233, 38.234, 38.236 — THE `.app` CALLS ITS OWN SWIFT: the library is in `Frameworks`,
// signed before the bundle, and the handler the executable serves finds it by `ABIDE_LIBRARY_DIR`
// under the hardened runtime; the authored resource is carried as written. THE REVERT: drop the
// `nestedCode` loop; `codesign` refuses the bundle around the unsigned `libPlain.dylib`, exit 1. THE
// REVERT: drop `BUNDLE_LIBRARIES` from `derived`; the path reads `undefined/libGreeter.dylib`. And
// 38.245-38.248 — the same Swift imported by name. THE REVERT: call `abideAnswer`'s body where it is
// called rather than on a global queue; `held` holds the server's own thread, the release is never
// answered, and the fetch times out. THE REVERT: answer a thrown error as `null`; `empty` reads
// `undefined`.
// 38.252-38.254 — STREAMS. THE REVERT: loop on `!Task.isCancelled` rather than `stream.asked()`;
// `pulled` reads 257 made for one read. THE REVERT: drop `swiftStream`'s `opened?.cancel(id)`;
// `cancel` reads 0 endings. THE REVERT: answer a stream's failure as its end; `ticks` reads [1, 2].
// THE REVERT: drop `ASYNC_SEQUENCE` from `crossingOf`'s stream branch; the build refuses `evens` as
// answering `some AsyncSequence<Int, Never>`, exit 1. THE REVERT: bind the sequence by `abideStream`'s
// closure result rather than pass it to `abideDrain`; the bridge fails to compile `words`, whose
// `any AsyncSequence` conforms to nothing until it is opened.
// 38.256 — THE REVERT: drop `serveMainWhileWaiting` from `called`; `start` runs the app on the main
// thread, nothing serves its run loop, and `main` times out.
// 38.257 — THE REVERT: drop `globalActors`' conformance loop; the bridge calls `record` from a
// synchronous closure, which Swift refuses, and the whole build fails, exit 1.
test.skipIf(!SWIFT)(
    'abide build builds the Swift package into Frameworks, signs it, and the app calls it by ABIDE_LIBRARY_DIR and by import — 38.232, 38.233, 38.234, 38.236, 38.245, 38.246, 38.247, 38.248, 38.252, 38.253, 38.254, 38.256, 38.257',
    async () => {
        const out = `${await workspace()}/macos/swift-app.app`
        const built = await nativeBuild(APP, out)
        expect(built.stderr).not.toContain('error')
        expect(built.exitCode).toBe(0)
        expect(
            await Bun.file(`${out}/Contents/Resources/notes.txt`).text(),
        ).toBe('carried as written')
        for (const library of ['libGreeter.dylib', 'libPlain.dylib'])
            expect(
                (
                    await spawned([
                        'codesign',
                        '--verify',
                        `${out}/Contents/Frameworks/${library}`,
                    ])
                ).exitCode,
            ).toBe(0)
        expect(
            (await spawned(['codesign', '--verify', '--strict', out])).exitCode,
        ).toBe(0)
        // The executable serving the app (38.49), on a port nothing holds.
        const free = Bun.serve({ port: 0, fetch: () => new Response() })
        const port = free.port
        free.stop(true)
        const served = Bun.spawn(
            [
                `${out}/Contents/MacOS/swift-app`,
                'start',
                '--port',
                String(port),
            ],
            {
                env: { ...process.env, ABIDE_LIBRARY_DIR: undefined },
                stdout: 'ignore',
                stderr: 'ignore',
            },
        )
        try {
            let answer: Response | undefined
            for (
                let attempt = 0;
                attempt < 300 && answer === undefined;
                attempt++
            )
                answer = await fetch(
                    `http://127.0.0.1:${port}/greet?n=21`,
                ).catch(() => Bun.sleep(100).then(() => undefined))
            expect(answer?.status).toBe(200)
            expect(await answer?.json()).toBe(42)
            const step = (name: string) =>
                fetch(`http://127.0.0.1:${port}/receipts?step=${name}`, {
                    signal: AbortSignal.timeout(20_000),
                }).then((response) => response.json())
            expect(await step('receipt')).toEqual({
                total: 3,
                lines: ['milk', 'bread'],
            })
            expect(await step('empty')).toBe('the receipt is empty')
            expect(await step('bytes')).toEqual([3, 2, 1])
            // THE REVERT: name a parameter as Swift does; `(new) =>` fails the module's syntax.
            expect(await step('kept')).toBe(4)
            // `Data` parameters as their bytes, after the JSON: each where it lies, an absent one `nil`.
            expect(await step('joined')).toEqual(['ab-cde', 'ab+none'])
            // `Data` inside what crosses as JSON, as base64 there, and the caller's value left as it was.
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
            expect(await step('doubled')).toBe(42)
            // 38.247 — `held` blocks its thread until `release` signals: run on the thread JS
            // runs on, it would hold the server too, and the release would never be answered.
            const holding = step('held')
            await Bun.sleep(200)
            await step('release')
            expect(await holding).toBe('released')
            expect(await step('main')).toBe(true)
            expect(await step('actor')).toEqual([true, 42, 1])
            // 38.252 — a stream's bytes as they are, a failure after its elements, no more made
            // than the reader asked for (one read, one queued), and a cancel that ends the stream.
            const streamed = await fetch(
                `http://127.0.0.1:${port}/receipts?step=frames`,
            )
            expect([...(await streamed.bytes())]).toEqual([0, 1, 2])
            expect(await step('ticks')).toEqual([1, 2, 'the ticks ran out'])
            expect(await step('sequences')).toEqual([
                2,
                4,
                6,
                'ONE',
                'the ticks ran out',
            ])
            expect(await step('pulled')).toBeLessThanOrEqual(2)
            expect(await step('cancel')).toBe(1)
        } finally {
            served.kill()
            await served.exited
        }
    },
    300_000,
)

// 38.232 — A FILE WHERE abide WRITES THE BUNDLE'S OWN is refused, naming it, before anything is
// compiled. THE REVERT: empty `owned`; the build passes, exit 0, its `Info.plist` the author's.
test.skipIf(process.platform !== 'darwin')(
    'abide build refuses a Contents file standing where abide writes one — 38.232',
    async () => {
        const app = temporaryModule({
            'package.json': JSON.stringify({
                name: 'clash-app',
                version: '1.0.0',
                type: 'module',
            }),
            'src/index.abide': '<main>board</main>',
            'src/macos/lib/Contents/Info.plist':
                '<plist version="1.0"><dict/></plist>',
        })
        const out = `${await workspace()}/macos/clash-app.app`
        const built = await nativeBuild(app, out)
        expect(built.stderr).toContain(
            'Contents/Info.plist stands where abide writes the bundle',
        )
        expect(built.exitCode).toBe(1)
        expect(await Bun.file(`${out}/Contents/MacOS/clash-app`).exists()).toBe(
            false,
        )
    },
)

// 38.237, 38.238 — UNDER `abide dev` THE SAME LIBRARIES, and a rebuild only when `src/macos/lib` moved:
// a second rebuild with nothing changed leaves the library it copied untouched, and a changed Swift
// source rebuilds it; the prebuilt library is beside the built one. THE REVERT: drop the stamp
// comparison; the second rebuild writes the library afresh, under a new inode. THE REVERT: drop
// `dump-package`'s `--scratch-path`; it writes `.build` into `src/macos/lib`, and the second rebuild
// reads that as a change. THE REVERT: stamp every file under `src/macos/lib`; a module of the Mac
// build saved there rebuilds the package.
test.skipIf(!SWIFT)(
    'abide dev keeps ABIDE_LIBRARY_DIR built, rebuilding only when src/macos/lib moves — 38.237, 38.238',
    async () => {
        const libraries = new DevLibraries(`${APP}/src`)
        await libraries.rebuild()
        const library = `${libraries.directory}/libGreeter.dylib`
        // The inode, since a copy is a clone that keeps the modification time it was cloned from.
        const first = (await Bun.file(library).stat()).ino
        expect(
            await Bun.file(`${libraries.directory}/libPlain.dylib`).exists(),
        ).toBe(true)
        await libraries.rebuild()
        expect((await Bun.file(library).stat()).ino).toBe(first)
        const module = `${APP}/src/macos/lib/shown.ts`
        await Bun.write(module, 'export const shown = 1\n')
        try {
            await libraries.rebuild()
        } finally {
            await rm(module)
        }
        expect((await Bun.file(library).stat()).ino).toBe(first)
        await Bun.write(
            `${APP}/src/macos/lib/Sources/Greeter/Greeter.swift`,
            `@_cdecl("greeter_answer")
public func greeterAnswer(_ value: Int32) -> Int32 { value * 3 }
`,
        )
        await libraries.rebuild()
        expect((await Bun.file(library).stat()).ino).not.toBe(first)
    },
    300_000,
)

// 38.237, 38.245 — UNDER `abide dev` THE SAME IMPORT, loaded by the worker's own plugin rather than
// bundled: the worker reads the module the library's build wrote, and calls the library it built.
// THE REVERT: drop the `.swift` `onLoad`; the worker loads the Swift source as JavaScript and the
// rpc answers 500. 38.263 — AND AS THE BUNDLE `devHost` WRITES. THE REVERT: answer `[execPath, path]`
// from `hosted` whatever `host` holds; the worker is bun, `Bundle.main` names no identifier, and the
// process answers to the one that started it.
test.skipIf(!SWIFT)(
    'abide dev serves a .swift import from the library it builds, as the bundle it writes — 38.237, 38.245, 38.263',
    async () => {
        const dev = Bun.spawn(
            [
                'bun',
                BIN,
                'dev',
                '--root',
                `${APP}/src`,
                '--macos',
                '--headless',
                '--port',
                '0',
            ],
            {
                env: { ...process.env, ABIDE_LIBRARY_DIR: undefined },
                stdout: 'pipe',
                stderr: 'pipe',
            },
        )
        try {
            const base = await addressOf(dev)
            const answer = await fetch(`${base}/receipts?step=doubled`)
            expect(answer.status).toBe(200)
            expect(await answer.json()).toBe(42)
            // 38.263 — run as the bundle `abide build` would write, its own keys included, and
            // responsible for itself, so the platform asks with the reason that bundle names —
            // 38.276, under an identifier of its own rather than the installed app's.
            const hosted = await fetch(`${base}/receipts?step=host`)
            expect(await hosted.json()).toEqual([
                'abide.app.swift-app-dev',
                'Sort the photos.',
                'responsible',
            ])
        } finally {
            dev.kill()
            await dev.exited
        }
    },
    300_000,
)
