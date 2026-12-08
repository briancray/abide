import { NATIVE_DIRECTORY } from '#shared/NATIVE_FILES.ts'

import { buildDirectory } from './buildDirectory.ts'
import { ran } from './ran.ts'

/**
 * 38.231, 38.232 — builds the Swift package `src/native/Package.swift` declares for release, outside
 * the source tree, and copies each dynamic library it builds into `into`, answering the file
 * names written; nothing where the app declares no package. Throws the refusal where no Swift
 * toolchain is installed, or where the package does not build.
 */
export async function swiftLibraries(
    root: string,
    into: string,
): Promise<string[]> {
    const nativeDirectory = `${root}/${NATIVE_DIRECTORY}`
    const manifest = `${nativeDirectory}/Package.swift`
    if (!(await Bun.file(manifest).exists())) return []
    // `/usr/bin/swift` stands on every Mac, and without the Command Line Tools it is a stub that
    // fails, so the developer directory is asked for rather than the PATH — and rather than `swift`
    // itself, whose every start costs seconds.
    try {
        await ran(['xcode-select', '--print-path'])
    } catch {
        throw new Error(
            `${manifest} is a Swift package, and no Swift toolchain is installed. \`xcode-select --install\` installs one.`,
        )
    }
    const scratch = `${buildDirectory(root)}/swift`
    await ran([
        'swift',
        'build',
        '-c',
        'release',
        '--package-path',
        nativeDirectory,
        '--scratch-path',
        scratch,
    ])
    // Every dynamic library the build left, a dependency's a product links to included.
    const written: string[] = []
    for await (const file of new Bun.Glob('*.dylib').scan(
        `${scratch}/release`,
    )) {
        await Bun.write(
            `${into}/${file}`,
            Bun.file(`${scratch}/release/${file}`),
        )
        written.push(file)
    }
    return written
}
