import { existsSync, realpathSync } from 'node:fs' // bun exposes no sync existence check or realpath of its own, and a checker's stand-in is answered synchronously
import { dirname } from 'node:path' // bun exposes no path helpers of its own

import { MACOS_BUNDLE_DIRECTORY } from '#shared/NATIVE_FILES.ts'

import type { BridgedFile, BridgedManifest } from './bridgeFiles.ts'
import { buildDirectory } from './buildDirectory.ts'
import { keptManifest } from './keptManifest.ts'
import { RUST_CRATE_DIRECTORY } from './RUST_CRATE.ts'

// EVERY LANGUAGE A SERVER MODULE IMPORTS BY FILE, read once by the loader (`abideModules`), the
// checker (`ShadowHost`) and the browser's fence (`fenceServer`), so a third is one more row.

/** A language whose source files a server module imports, through a library abide builds from them. */
export type BridgedLanguage = {
    name: 'Swift' | 'Rust'
    /** Its directory in the build directory, where its build writes. */
    built: 'swift' | 'rust'
    /** What holds the files, as a refusal names it, and the word for it. */
    holder: string
    kind: 'package' | 'crate'
    /** The clause refusing a file of it to the browser's bundle. */
    fenced: string
    /** The clause refusing a file of it to a module of another platform, where one platform holds it. */
    carried: string | undefined
    /** The commands that build it. */
    builtBy: string
    /** The directory below the app's source root holding its package. */
    directory: string
    /** What its toolchain writes inside `directory` when run there, which no build reads. */
    outputs: readonly string[]
    /** The directory holding the package a file at `real` is of, and the app source root above it. */
    packageOf: (real: string) => { directory: string; root: string } | undefined
}

/** Each bridged language, by its files' extension. */
export const BRIDGED_LANGUAGES = {
    // 38.245, 38.250, 38.264 — the package `src/macos/lib/Package.swift` declares, at that path alone.
    swift: {
        name: 'Swift',
        built: 'swift',
        holder: `src/${MACOS_BUNDLE_DIRECTORY}/Package.swift's package`,
        kind: 'package',
        fenced: '38.250',
        carried: '23.40',
        builtBy: '`abide dev` and `abide build --macos`',
        directory: MACOS_BUNDLE_DIRECTORY,
        outputs: ['.build', '.swiftpm'],
        packageOf(real) {
            const at = real.lastIndexOf(`/${MACOS_BUNDLE_DIRECTORY}/`)
            if (at === -1) return undefined
            const directory = real.slice(
                0,
                at + MACOS_BUNDLE_DIRECTORY.length + 1,
            )
            return existsSync(`${directory}/Package.swift`)
                ? { directory, root: dirname(dirname(directory)) }
                : undefined
        },
    },
    // 38.302, 38.311 — the crate `src/lib/Cargo.toml` declares: the nearest `Cargo.toml` above the
    // file, in the root's `lib`.
    rs: {
        name: 'Rust',
        built: 'rust',
        holder: `src/${RUST_CRATE_DIRECTORY}/Cargo.toml's crate`,
        kind: 'crate',
        fenced: '38.311',
        carried: undefined,
        builtBy: '`abide dev` and `abide build`',
        directory: RUST_CRATE_DIRECTORY,
        outputs: ['target'],
        packageOf(real) {
            for (
                let directory = dirname(real);
                directory !== dirname(directory);
                directory = dirname(directory)
            )
                if (existsSync(`${directory}/Cargo.toml`))
                    return directory.endsWith(`/${RUST_CRATE_DIRECTORY}`)
                        ? { directory, root: dirname(directory) }
                        : undefined
            return undefined
        },
    },
} satisfies Record<string, BridgedLanguage>

/** A file whose import a native library answers. */
export const BRIDGED_FILE = new RegExp(
    `\\.(?:${Object.keys(BRIDGED_LANGUAGES).join('|')})$`,
)

/** The language of the file at `path`, by its extension; `undefined` where none is bridged. */
export function bridgedLanguageOf(path: string): BridgedLanguage | undefined {
    return (BRIDGED_LANGUAGES as Record<string, BridgedLanguage>)[
        path.slice(path.lastIndexOf('.') + 1)
    ]
}

/** Where a native build writes what each file's import is, for the app under `root`. */
export function bridgedManifestPath(
    root: string,
    built: BridgedLanguage['built'],
): string {
    return `${buildDirectory(root)}/${built}/bridge.json`
}

/**
 * 38.245, 38.249, 38.302, 38.307, 38.311 — what an import of the `.swift` or `.rs` file at `path` is,
 * read off the last build of the package holding it; the refusal where no package holds it, or where
 * the package was never built.
 */
export function bridgedFileOf(path: string): BridgedFile | Error {
    const language = bridgedLanguageOf(path)
    if (language === undefined)
        return new Error(`${path} is no file a native library answers.`)
    let real: string
    try {
        // `native`, so a path the checker case-folded reads as the disk spells it.
        real = realpathSync.native(path)
    } catch {
        return new Error(`${path}: there is no such file.`)
    }
    const found = language.packageOf(real)
    if (found === undefined)
        return new Error(
            `${path} is ${language.name} outside ${language.holder}, and only a file of that ${language.kind} is imported.`,
        )
    let manifest: BridgedManifest
    try {
        manifest = keptManifest<BridgedManifest>(
            bridgedManifestPath(found.root, language.built),
        )
    } catch {
        return new Error(
            `${path} is ${language.name}, and the app's ${language.name} ${language.kind} has not been built: ${language.builtBy} build it.`,
        )
    }
    return (
        manifest.files[real.slice(found.directory.length + 1)] ?? {
            module: 'export {}\n',
            declaration: 'export {}\n',
            refusal: undefined,
        }
    )
}

/**
 * 38.245, 38.302, 55.18 — the module an import of the `.swift` or `.rs` file at `path` loads as,
 * wherever a runtime plugin answers one: the server's own thread, and a thread it starts.
 */
export function bridgedModuleOf(path: string): {
    contents: string
    loader: 'js'
} {
    const file = bridgedFileOf(path)
    if (file instanceof Error) throw file
    if (file.refusal !== undefined) throw new Error(file.refusal)
    return { contents: file.module, loader: 'js' }
}
