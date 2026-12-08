// 38.229-38.235 — THE NATIVE APP'S OWN CODE: a Swift package built into the `.app`'s `Frameworks`,
// signed inside out, and called over `bun:ffi` from a handler through `APP_LIBRARY_DIR`; and the same
// directory under `abide dev`, rebuilt only when what it is built from moves. One app for every
// test, so the Swift package is built from nothing once and incrementally after.

import { afterAll, expect, test } from 'bun:test'
import { mkdir, mkdtemp, rm } from 'node:fs/promises' // bun exposes no directory creation, temporary directory or removal of its own
import { tmpdir } from 'node:os' // bun exposes no temporary directory of its own

import { spawned } from '@abide/harness/gate'

import { DevLibraries } from '#server/DevLibraries.ts'
import { newUpdateKey } from '#server/updateFeed.ts'

import { BIN } from './builtApp.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

const SWIFT =
    process.platform === 'darwin' &&
    (await spawned(['xcode-select', '--print-path'])).exitCode === 0

const made: string[] = []
afterAll(async () => {
    for (const directory of made)
        await rm(directory, { recursive: true, force: true })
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
    const library = dlopen(\`\${config.get().APP_LIBRARY_DIR}/libGreeter.dylib\`, {
        greeter_answer: { args: [FFIType.i32], returns: FFIType.i32 },
    })
    return library.symbols.greeter_answer(args.n)
})
`,
    'src/native/Package.swift': `// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "Greeter",
    platforms: [.macOS(.v13)],
    products: [.library(name: "Greeter", type: .dynamic, targets: ["Greeter"])],
    targets: [.target(name: "Greeter")]
)
`,
    'src/native/Sources/Greeter/Greeter.swift': `@_cdecl("greeter_answer")
public func greeterAnswer(_ value: Int32) -> Int32 { value * 2 }
`,
    'src/native/Contents/Resources/notes.txt': 'carried as written',
})

// 38.229, 38.230 — A PREBUILT LIBRARY WITH NO SIGNATURE, as one copied in from elsewhere may come:
// the linker signs what it writes ad hoc, and `codesign` takes a bundle around ad hoc signed code,
// so only an unsigned one shows the bundle's nested code being signed by abide.
if (SWIFT) {
    const plain = `${APP}/src/native/Contents/Frameworks/libPlain.dylib`
    await Bun.write(`${APP}/plain.c`, 'int plain_answer(void) { return 7; }\n')
    await mkdir(`${APP}/src/native/Contents/Frameworks`, { recursive: true })
    await spawned(['clang', '-dynamiclib', `${APP}/plain.c`, '-o', plain])
    await spawned(['codesign', '--remove-signature', plain])
}

async function workspace(): Promise<string> {
    const directory = await mkdtemp(`${tmpdir()}/abide-swift-`)
    made.push(directory)
    return directory
}

async function nativeBuild(
    root: string,
    out: string,
): Promise<{ exitCode: number; stderr: string }> {
    return spawned(
        ['bun', BIN, 'native', '--root', `${root}/src`, '--out', out],
        {
            env: {
                ...process.env,
                ABIDE_UPDATE_KEY: await newUpdateKey(),
                ABIDE_SIGN_IDENTITY: undefined,
                ABIDE_PROVISIONING_PROFILE: undefined,
            },
        },
    )
}

// 38.229, 38.230, 38.231, 38.233 — THE `.app` CALLS ITS OWN SWIFT: the library is in `Frameworks`,
// signed before the bundle, and the handler the executable serves finds it by `APP_LIBRARY_DIR`
// under the hardened runtime; the authored resource is carried as written. THE REVERT: drop the
// `nestedCode` loop; `codesign` refuses the bundle around the unsigned `libPlain.dylib`, exit 1. THE
// REVERT: drop `BUNDLE_LIBRARIES` from `derived`; the path reads `undefined/libGreeter.dylib`.
test.skipIf(!SWIFT)(
    'abide native builds the Swift package into Frameworks, signs it, and the app calls it by APP_LIBRARY_DIR — 38.229, 38.230, 38.231, 38.233',
    async () => {
        const out = `${await workspace()}/Swift App.app`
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
        // The executable serving the app as `abide start` does (38.49), on a port nothing holds.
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
                env: { ...process.env, APP_LIBRARY_DIR: undefined },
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
        } finally {
            served.kill()
            await served.exited
        }
    },
    300_000,
)

// 38.229 — A FILE WHERE abide WRITES THE BUNDLE'S OWN is refused, naming it, before anything is
// compiled. THE REVERT: empty `owned`; the build passes, exit 0, its `Info.plist` the author's.
test.skipIf(process.platform !== 'darwin')(
    'abide native refuses a Contents file standing where abide writes one — 38.229',
    async () => {
        const app = temporaryModule({
            'package.json': JSON.stringify({
                name: 'clash-app',
                version: '1.0.0',
                type: 'module',
            }),
            'src/index.abide': '<main>board</main>',
            'src/native/Contents/Info.plist':
                '<plist version="1.0"><dict/></plist>',
        })
        const out = `${await workspace()}/Clash.app`
        const built = await nativeBuild(app, out)
        expect(built.stderr).toContain(
            'Contents/Info.plist stands where abide writes the bundle',
        )
        expect(built.exitCode).toBe(1)
        expect(await Bun.file(`${out}/Contents/MacOS/clash-app`).exists()).toBe(
            false,
        )
    },
    120_000,
)

// 38.234, 38.235 — UNDER `abide dev` THE SAME LIBRARIES, and a rebuild only when `src/native` moved:
// a second rebuild with nothing changed leaves the library it copied untouched, and a changed Swift
// source rebuilds it; the prebuilt library is beside the built one. THE REVERT: drop the stamp
// comparison; the second rebuild writes the library afresh, under a new inode.
test.skipIf(!SWIFT)(
    'abide dev keeps APP_LIBRARY_DIR built, rebuilding only when src/native moves — 38.234, 38.235',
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
        await Bun.write(
            `${APP}/src/native/Sources/Greeter/Greeter.swift`,
            `@_cdecl("greeter_answer")
public func greeterAnswer(_ value: Int32) -> Int32 { value * 3 }
`,
        )
        await libraries.rebuild()
        expect((await Bun.file(library).stat()).ino).not.toBe(first)
    },
    300_000,
)
