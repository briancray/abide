import { mkdir, realpath, rm } from 'node:fs/promises' // bun exposes no directory creation, realpath or recursive removal of its own

import { bridgedManifestPath } from './bridgedFileOf.ts'
import { buildDirectory } from './buildDirectory.ts'
import { ran, ranAnyway } from './ran.ts'
import {
    RUST_CRATE_DIRECTORY,
    RUST_LIBRARY_FILE,
    RUST_LIBRARY_NAME,
} from './RUST_CRATE.ts'
import { rustBridge, type RustDoc } from './rustBridge.ts'
import { sourceStamp } from './sourceStamp.ts'

/** The Rust target each platform `--target` names builds for. 38.317. */
const TARGETS: Record<string, string> = {
    'linux-x64': 'x86_64-unknown-linux-gnu',
    'linux-arm64': 'aarch64-unknown-linux-gnu',
    'linux-x64-musl': 'x86_64-unknown-linux-musl',
    'linux-arm64-musl': 'aarch64-unknown-linux-musl',
    'darwin-x64': 'x86_64-apple-darwin',
    'darwin-arm64': 'aarch64-apple-darwin',
    'windows-x64': 'x86_64-pc-windows-msvc',
    'windows-arm64': 'aarch64-pc-windows-msvc',
}

// What each crate was last built from, by its directory and target: under `abide dev` every save
// compiles the app, and cargo takes a fraction of a second to find nothing to do.
const BUILT = new Map<string, string>()

/**
 * 38.305, 38.309, 38.316, 38.317 — builds the crate `src/lib/Cargo.toml` declares for release, outside
 * the source tree, behind the bridge every `.rs` import calls through, for `platform` (one
 * `--target` names) or this machine; answers where the library is staged, `undefined` where the app
 * declares no crate. Writes what each file's import is beside the build (`bridgedManifestPath`). Throws
 * the refusal where no Rust toolchain or no target for the platform is installed, or where the crate
 * does not build.
 *
 * THE BRIDGE IS A CRATE OF ITS OWN depending on the app's by path, so nothing is written into the
 * app's source. Rustdoc describes the app's crate first, and the bridge is written from what it says.
 */
export function rustLibrary(
    root: string,
    platform?: string,
): Promise<string | undefined> {
    // ONE BUILD AT A TIME per crate and platform: both builds served by one `abide dev` compile on
    // every save, and two cargo runs staging one file each remove it under the other. The one after
    // finds the stamp it left and returns.
    const key = `${root}\0${platform ?? ''}`
    const after = (RUNNING.get(key) ?? Promise.resolve()).then(
        () => builtLibrary(root, platform),
        () => builtLibrary(root, platform),
    )
    RUNNING.set(key, after)
    const settled = () => {
        if (RUNNING.get(key) === after) RUNNING.delete(key)
    }
    after.then(settled, settled)
    return after
}

const RUNNING = new Map<string, Promise<string | undefined>>()

async function builtLibrary(
    root: string,
    platform: string | undefined,
): Promise<string | undefined> {
    const crateDirectory = `${root}/${RUST_CRATE_DIRECTORY}`
    const manifest = `${crateDirectory}/Cargo.toml`
    if (!(await Bun.file(manifest).exists())) return undefined
    let target: string | undefined
    if (platform !== undefined) {
        // `-baseline` and `-modern` name an x64 CPU bun builds for, which Rust's target does not.
        target = TARGETS[platform.replace(/-(?:baseline|modern)/, '')]
        if (target === undefined)
            throw new Error(
                `${manifest} is a Rust crate, and abide knows no Rust target for the platform ${platform}. It builds the crate for ${Object.keys(TARGETS).join(', ')}.`,
            )
    }
    const staged = stagedLibrary(root, target)
    const crate = await realpath(crateDirectory)
    // 38.318 — nothing is spawned for a save that moved nothing in the crate.
    const { stamp, files } = await sourceStamp(
        crate,
        '**/*.{rs,toml}',
        (file) => file.startsWith('target/'),
    )
    const key = `${crate}\0${target ?? ''}`
    if (BUILT.get(key) === stamp && (await Bun.file(staged).exists()))
        return staged
    try {
        await ran(['cargo', '--version'])
    } catch {
        throw new Error(
            `${manifest} is a Rust crate, and no Rust toolchain is installed. https://rustup.rs installs one.`,
        )
    }
    if (target !== undefined) {
        const installed = await ranAnyway([
            'rustup',
            'target',
            'list',
            '--installed',
        ])
        // Without rustup there is no list to read, and cargo says what it lacks.
        if (
            installed.code === 0 &&
            !installed.written.split('\n').includes(target)
        )
            throw new Error(
                `${manifest} is a Rust crate, and its target for ${platform} is not installed. \`rustup target add ${target}\` installs it.`,
            )
    }
    const sources = new Map<string, string>()
    for (const file of files)
        if (file.endsWith('.rs'))
            sources.set(
                `${crate}/${file}`,
                await Bun.file(`${crate}/${file}`).text(),
            )
    const rust = `${buildDirectory(root)}/rust`
    const targetDirectory = `${rust}/target`
    const described = JSON.parse(
        await ran([
            'cargo',
            'metadata',
            '--no-deps',
            '--format-version',
            '1',
            '--manifest-path',
            manifest,
        ]),
    ) as {
        workspace_root: string
        packages: {
            name: string
            manifest_path: string
            targets: { name: string; kind: string[] }[]
        }[]
    }
    // The crate's own, where it is one member of a workspace — named as cargo names paths, which a
    // symlinked directory can make other than the real path.
    let own = described.packages[0]
    for (const each of described.packages)
        if ((await realpath(each.manifest_path)) === `${crate}/Cargo.toml`)
            own = each
    const library = own?.targets.find((each) =>
        each.kind.some((kind) => kind === 'lib' || kind === 'rlib'),
    )
    if (own === undefined || library === undefined)
        throw new Error(
            `${manifest} declares no library, and a .rs import calls into the crate's library.`,
        )
    // 38.305 — RUSTDOC'S JSON is unstable, so it is asked for as the compiler's own tools ask.
    await ran(
        [
            'cargo',
            'rustdoc',
            '--lib',
            '--manifest-path',
            manifest,
            '--target-dir',
            targetDirectory,
            '--',
            '-Z',
            'unstable-options',
            '--output-format',
            'json',
            '--document-private-items',
        ],
        { RUSTC_BOOTSTRAP: '1' },
    )
    const doc = (await Bun.file(
        `${targetDirectory}/doc/${library.name.replaceAll('-', '_')}.json`,
    ).json()) as RustDoc
    const bridged = rustBridge(
        doc,
        crate,
        await realpath(described.workspace_root),
        (file) => sources.get(file),
        stagedLibrary(root, undefined),
    )
    const bridge = `${rust}/bridge`
    await writeChanged(
        `${bridge}/Cargo.toml`,
        `# Written by abide: the bridge every \`.rs\` import calls through. Not to be edited.
[package]
name = "${RUST_LIBRARY_NAME}"
version = "0.0.0"
edition = "2021"
publish = false

[lib]
crate-type = ["cdylib"]
path = "lib.rs"

[dependencies]
abide_app = { package = ${JSON.stringify(own.name)}, path = ${JSON.stringify(crate)} }
serde_json = "1"

# 38.308 — a panic is caught where it happens and answered as a failure.
[profile.release]
panic = "unwind"

[workspace]
`,
    )
    await writeChanged(`${bridge}/lib.rs`, bridged.rust)
    const command = [
        'cargo',
        'build',
        '--release',
        '--manifest-path',
        `${bridge}/Cargo.toml`,
        '--target-dir',
        targetDirectory,
    ]
    const env: Record<string, string> = {}
    if (target !== undefined) {
        command.push('--target', target)
        // A musl target links its C runtime statically by default, and then writes no dynamic library.
        if (target.endsWith('-musl')) {
            const variable = `CARGO_TARGET_${target.toUpperCase().replaceAll('-', '_')}_RUSTFLAGS`
            env[variable] =
                `${process.env[variable] ?? ''} -C target-feature=-crt-static`.trim()
        }
    }
    await ran(command, env)
    const system = target ?? process.platform
    // Cargo names a library for its package, with `_` for `-`.
    const built = RUST_LIBRARY_NAME.replaceAll('-', '_')
    const file =
        system.includes('windows') || system === 'win32'
            ? `${built}.dll`
            : system.includes('darwin')
              ? `lib${built}.dylib`
              : `lib${built}.so`
    // A NEW FILE rather than the old one rewritten: a process `abide dev` replaced may still have the
    // last one mapped, and a signed page changing under it is a crash.
    await rm(staged, { force: true })
    await mkdir(staged.slice(0, staged.lastIndexOf('/')), { recursive: true })
    await Bun.write(
        staged,
        Bun.file(
            `${targetDirectory}/${target === undefined ? '' : `${target}/`}release/${file}`,
        ),
    )
    await Bun.write(
        bridgedManifestPath(root, 'rust'),
        JSON.stringify(bridged.manifest),
    )
    BUILT.set(key, stamp)
    return staged
}

/** Writes `text` to `path` where it differs, so cargo sees no change where there is none. */
async function writeChanged(path: string, text: string): Promise<void> {
    const file = Bun.file(path)
    if ((await file.exists()) && (await file.text()) === text) return
    await Bun.write(path, text)
}

/** Where the build of the crate for `target`, or for this machine, is staged under `root`'s build. */
function stagedLibrary(root: string, target: string | undefined): string {
    const library = `${buildDirectory(root)}/rust/library`
    return target === undefined
        ? `${library}/${RUST_LIBRARY_FILE}`
        : `${library}/${target}/${RUST_LIBRARY_FILE}`
}
