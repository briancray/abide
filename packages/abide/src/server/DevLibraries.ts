import { mkdir, rm } from 'node:fs/promises' // bun exposes no directory creation or recursive removal of its own

import { NATIVE_BUNDLE_DIRECTORY } from '#shared/NATIVE_FILES.ts'

import { buildDirectory } from './buildDirectory.ts'
import { isDirectory } from './isDirectory.ts'
import { ran } from './ran.ts'
import { swiftLibraries } from './swiftLibraries.ts'

/**
 * 38.237, 38.238 — the directory `abide dev` hands its app as `APP_LIBRARY_DIR`: the libraries
 * `src/native/lib/Contents/Frameworks` holds and those the Swift package builds, as the `.app` carries
 * them (38.232, 38.234).
 *
 * REBUILT ONLY WHEN SOMETHING UNDER `src/native/lib` MOVED: `swift build` takes seconds to
 * start even with nothing to do, and every save of the app compiles it again.
 */
export class DevLibraries {
    /** Where the libraries are, or `undefined` where the app has none. */
    directory: string | undefined = undefined
    #stamp: string | undefined = undefined
    readonly root: string

    constructor(root: string) {
        this.root = root
    }

    /** Brings `directory` up to date; throws what the Swift package's build refused. */
    async rebuild(): Promise<void> {
        if (process.platform !== 'darwin') return
        const native = `${this.root}/${NATIVE_BUNDLE_DIRECTORY}`
        const prebuilt = `${native}/Contents/Frameworks`
        const hasPrebuilt = await isDirectory(prebuilt)
        if (
            !hasPrebuilt &&
            !(await Bun.file(`${native}/Package.swift`).exists())
        ) {
            this.directory = undefined
            this.#stamp = undefined
            return
        }
        const entries: string[] = []
        for await (const file of new Bun.Glob('**/*').scan({
            cwd: native,
            dot: true,
        }))
            // A page, and what Xcode or `swift build` run in place write there.
            if (
                !file.endsWith('.abide') &&
                !file.startsWith('.build/') &&
                !file.startsWith('.swiftpm/')
            )
                entries.push(
                    `${file}:${Bun.file(`${native}/${file}`).lastModified}`,
                )
        const stamp = entries.sort().join('\n')
        if (stamp === this.#stamp) return
        const into = `${buildDirectory(this.root)}/native/Frameworks`
        await rm(into, { recursive: true, force: true })
        await mkdir(into, { recursive: true })
        if (hasPrebuilt) await ran(['ditto', prebuilt, into])
        await swiftLibraries(this.root, into)
        this.#stamp = stamp
        this.directory = into
    }
}
