import { mkdir, rm } from 'node:fs/promises' // bun exposes no directory creation or recursive removal of its own

import { MACOS_BUNDLE_DIRECTORY } from '#shared/NATIVE_FILES.ts'

import { buildDirectory } from './buildDirectory.ts'
import { isDirectory } from './isDirectory.ts'
import { ran } from './ran.ts'
import { modulesStamp, sourceStamp } from './sourceStamp.ts'
import { swiftLibraries } from './swiftLibraries.ts'

const SWIFT_SOURCE = /\.(?:swift|h|m|mm|c|cpp|modulemap)$/

// The modules what this writes is decided by, beside the package's own sources.
const BRIDGE_MODULES = [
    new URL('./swiftLibraries.ts', import.meta.url),
    new URL('./swiftBridge.ts', import.meta.url),
    new URL('./bridgeFiles.ts', import.meta.url),
    new URL('./BRIDGE_REPLY.ts', import.meta.url),
]

/**
 * 38.237, 38.238 — the directory `abide dev` hands its app as `ABIDE_LIBRARY_DIR`: the libraries
 * `src/macos/lib/Contents/Frameworks` holds and those the Swift package builds, as the `.app` carries
 * them (38.232, 38.234).
 *
 * REBUILT ONLY WHEN THE PACKAGE OR A LIBRARY UNDER `src/macos/lib` MOVED: `swift build` takes seconds to
 * start even with nothing to do, and every save of the app compiles it again.
 */
export class DevLibraries {
    /** Where the libraries are, or `undefined` where the app has none. */
    directory: string | undefined = undefined
    readonly root: string

    constructor(root: string) {
        this.root = root
    }

    /** Brings `directory` up to date; throws what the Swift package's build refused. */
    async rebuild(): Promise<void> {
        if (process.platform !== 'darwin') return
        const native = `${this.root}/${MACOS_BUNDLE_DIRECTORY}`
        const prebuilt = `${native}/Contents/Frameworks`
        const hasPrebuilt = await isDirectory(prebuilt)
        if (!(await hasBundledLibraries(this.root))) {
            this.directory = undefined
            return
        }
        // The package's sources and the libraries carried as built — not the Mac build's own
        // modules beside them.
        const { stamp } = sourceStamp(
            this.root,
            MACOS_BUNDLE_DIRECTORY,
            (file) =>
                file.startsWith('Contents/Frameworks/') ||
                file === 'Package.swift' ||
                file === 'Package.resolved' ||
                SWIFT_SOURCE.test(file),
        )
        const into = `${buildDirectory(this.root)}/macos/Frameworks`
        // Kept beside the directory, so `abide check` and `abide dev` each find a build the other
        // left; abide's own bridge-writing modules are part of it.
        const built = `${await modulesStamp(...BRIDGE_MODULES)}${stamp}`
        const stamped = Bun.file(`${into}.stamp`)
        if (
            (await isDirectory(into)) &&
            (await stamped.exists()) &&
            (await stamped.text()) === built
        ) {
            this.directory = into
            return
        }
        await rm(into, { recursive: true, force: true })
        await mkdir(into, { recursive: true })
        if (hasPrebuilt) await ran(['ditto', prebuilt, into])
        await swiftLibraries(this.root, into)
        await Bun.write(stamped, built)
        this.directory = into
    }
}

/**
 * 38.237 — whether the Mac build under `root` carries libraries of its own: a Swift package
 * `src/macos/lib/Package.swift` builds, or a `src/macos/lib/Contents/Frameworks` built elsewhere.
 */
export async function hasBundledLibraries(root: string): Promise<boolean> {
    const native = `${root}/${MACOS_BUNDLE_DIRECTORY}`
    return (
        (await isDirectory(`${native}/Contents/Frameworks`)) ||
        (await Bun.file(`${native}/Package.swift`).exists())
    )
}
