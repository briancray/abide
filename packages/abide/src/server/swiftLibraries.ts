import { mkdir, realpath, rm } from 'node:fs/promises' // bun exposes no directory creation, realpath or recursive removal of its own

import { MACOS_BUNDLE_DIRECTORY } from '#shared/NATIVE_FILES.ts'

import { bridgedManifestPath } from './bridgedFileOf.ts'
import { buildDirectory } from './buildDirectory.ts'
import { ran } from './ran.ts'
import { SWIFT_BRIDGE_NAME } from './SWIFT_BRIDGE_NAME.ts'
import { EMPTY_BRIDGE, swiftBridge, type SymbolGraph } from './swiftBridge.ts'

/** What `swift package dump-package` says of the app's package, as read here. */
type Described = {
    products: {
        name: string
        type: Record<string, unknown>
        targets: string[]
    }[]
    platforms?: { platformName: string; version: string }[] | undefined
}

// `dump-package` reads `Package.swift` alone, so its answer is kept for the text it read: under
// `abide dev` it is a `swift` start (~0.2 s) of every rebuild after a Swift edit (~3.2 s).
const DESCRIBED = new Map<string, Described>()

// SwiftPM names a package depended on by path after its directory's last name, case folded.
const PACKAGE_IDENTITY = MACOS_BUNDLE_DIRECTORY.slice(
    MACOS_BUNDLE_DIRECTORY.lastIndexOf('/') + 1,
).toLowerCase()

/**
 * 38.234, 38.235, 38.245 — builds the Swift package `src/macos/lib/Package.swift` declares for release,
 * outside the source tree, behind the bridge every `.swift` import calls through, and copies each
 * dynamic library the build writes into `into`, answering the file names written; nothing where the
 * app declares no package. Writes what each file's import is beside the build (`bridgedManifestPath`).
 * Throws the refusal where no Swift toolchain is installed, or where the package does not build.
 *
 * THE BRIDGE IS A PACKAGE OF ITS OWN depending on the app's by path, so nothing is written into the
 * app's source. IT IS BUILT TWICE: once with no functions, which builds the app's modules and has the
 * compiler write their symbol graphs, and once with the functions those graphs declare. One scratch
 * directory and the same flags both times, so the second compiles the bridge alone.
 */
export async function swiftLibraries(
    root: string,
    into: string,
): Promise<string[]> {
    const nativeDirectory = `${root}/${MACOS_BUNDLE_DIRECTORY}`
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
    const native = await realpath(nativeDirectory)
    const swift = `${buildDirectory(root)}/swift`
    const bridge = `${swift}/bridge`
    const scratch = `${swift}/build`
    const graphs = `${swift}/graphs`
    const key = `${native}\0${await Bun.file(manifest).text()}`
    let described = DESCRIBED.get(key)
    if (described === undefined) {
        described = JSON.parse(
            await ran([
                'swift',
                'package',
                '--package-path',
                nativeDirectory,
                // Its own scratch, outside the source: without one it writes `.build` into the app's
                // package, which 38.238 reads as a change to it.
                '--scratch-path',
                `${swift}/describe`,
                'dump-package',
            ]),
        ) as Described
        DESCRIBED.set(key, described)
    }
    const libraries = described.products.filter(
        (product) => 'library' in product.type,
    )
    const modules = new Set(libraries.flatMap((product) => product.targets))
    const macOS =
        described.platforms?.find(
            (platform) => platform.platformName === 'macos',
        )?.version ?? '13.0'
    await Bun.write(
        `${bridge}/Package.swift`,
        `// swift-tools-version:5.9
// Written by abide: the bridge every \`.swift\` import calls through. Not to be edited.
import PackageDescription

let package = Package(
    name: "${SWIFT_BRIDGE_NAME}",
    platforms: [.macOS(${JSON.stringify(Number.parseFloat(macOS) < 13 ? '13.0' : macOS)})],
    products: [.library(name: "${SWIFT_BRIDGE_NAME}", type: .dynamic, targets: ["${SWIFT_BRIDGE_NAME}"])],
    dependencies: [.package(path: ${JSON.stringify(native)})],
    targets: [
        .target(
            name: "${SWIFT_BRIDGE_NAME}",
            dependencies: [${libraries.map((product) => `.product(name: ${JSON.stringify(product.name)}, package: ${JSON.stringify(PACKAGE_IDENTITY)})`).join(', ')}]
        ),
    ]
)
`,
    )
    const source = `${bridge}/Sources/${SWIFT_BRIDGE_NAME}/Bridge.swift`
    const build = [
        'swift',
        'build',
        '-c',
        'release',
        '--package-path',
        bridge,
        '--scratch-path',
        scratch,
        '-Xswiftc',
        '-emit-symbol-graph',
        '-Xswiftc',
        '-emit-symbol-graph-dir',
        '-Xswiftc',
        graphs,
    ]
    // A GRAPH IS WRITTEN WHEN ITS MODULE COMPILES, and a build with nothing to do compiles none, so
    // the graphs are kept beside the build they came from — and where one is missing, that build is
    // thrown away and made again.
    await mkdir(graphs, { recursive: true })
    await Bun.write(source, EMPTY_BRIDGE)
    await ran(build)
    const missing = async () => {
        for (const module of modules)
            if (!(await Bun.file(`${graphs}/${module}.symbols.json`).exists()))
                return true
        return false
    }
    if (await missing()) {
        await rm(scratch, { recursive: true, force: true })
        await ran(build)
    }
    const reading: Promise<SymbolGraph>[] = []
    for await (const file of new Bun.Glob('*.symbols.json').scan(graphs))
        // `Module@Other.symbols.json` holds what a module adds to another's types, never a function.
        if (!file.includes('@'))
            reading.push(Bun.file(`${graphs}/${file}`).json())
    const read = await Promise.all(reading)
    const bridged = swiftBridge(read, modules, native)
    if (bridged.swift !== EMPTY_BRIDGE) {
        await Bun.write(source, bridged.swift)
        await ran(build)
    }
    await Bun.write(
        bridgedManifestPath(root, 'swift'),
        JSON.stringify(bridged.manifest),
    )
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
