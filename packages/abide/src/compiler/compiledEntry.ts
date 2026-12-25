import { ABIDE_DIRECTORY } from '#server/ABIDE_DIRECTORY.ts'
import { tablePath } from '#server/abideModules.ts'
import type { AppPackage } from '#server/config.ts'
import type { SourceMaps } from '#server/installSourceMaps.ts'
import type { LauncherParts } from '#server/runNative.ts'
import { SERVER_TABLE } from '#server/TABLES.ts'
import type { Build } from '#shared/BUILDS.ts'

import abidePackage from '../../package.json' with { type: 'json' }

// What the executable starts from: the executable `abide build` writes, and the native app's window over it (38.70).
const INSTALL_SOURCE_MAPS = `${ABIDE_DIRECTORY}src/server/installSourceMaps.ts`

// 44.125 — the bridge's module that becomes the agent it starts, where the executable is run to.
const DISCLAIMED_EXEC = Bun.fileURLToPath(
    import.meta.resolve('@abide/bridge/disclaimedExec'),
)

const REPLACED_EXECUTABLE = `${ABIDE_DIRECTORY}src/server/replacedExecutable.ts`

/**
 * The name the entry reads the executable's target by, written in as each is compiled: one entry is
 * compiled for every `--target`. 38.364.
 */
export const EXECUTABLE_TARGET = 'ABIDE_EXECUTABLE_TARGET'

const RUNNERS = {
    compiled: {
        name: 'runCompiled',
        path: `${ABIDE_DIRECTORY}src/server/runCompiled.ts`,
    },
    native: {
        name: 'runNative',
        path: `${ABIDE_DIRECTORY}src/server/runNative.ts`,
    },
}

/**
 * Abide's own package entries, by the specifier an app imports each with, to the module behind it.
 *
 * 38.56 — the compiler is not among them: the executable does not hold it.
 */
function abideEntries(): Map<string, string> {
    const specifiers = new Map<string, string>()
    for (const [entry, path] of Object.entries(abidePackage.exports)) {
        // The compiler, and the preload a test run builds the app with (38.109), are no part of an
        // app that is already built.
        if (
            entry === './compiler' ||
            entry === './test' ||
            !path.endsWith('.ts')
        )
            continue
        specifiers.set(
            entry === '.'
                ? abidePackage.name
                : `${abidePackage.name}/${entry.slice(2)}`,
            `${ABIDE_DIRECTORY}${path.slice(2)}`,
        )
    }
    return specifiers
}

/**
 * The source of the module a compiled app starts from, written into the build beside `server.ts`.
 *
 * 38.10 — every part `runCompiled` boots over, named by a static import the bundler follows into
 * the executable. 38.44 — NOTHING IN IT IS FOUND AT RUN TIME — a file this module does not name is
 * a file the executable does not hold, which is what makes the artifact a property of the build
 * rather than of the machine it lands on.
 *
 * A file the app SERVES is imported as a `file`, so its bytes are embedded as they are and it is
 * answered through a path like any other; a module the app RUNS is imported as code. Every path is
 * absolute, so the entry means the same thing wherever `--out` put it.
 */
export function compiledEntry(app: {
    /**
     * 38.70 — what `abide build` read of the launcher's files: `launch` the path of its
     * `launcher.abide` where that file has markup of its own; `undefined` for `abide build`.
     */
    native:
        | (Omit<LauncherParts, 'launch'> & { launch: string | undefined })
        | undefined
    /** 38.365 — the key a headless executable's updates are signed with; `undefined` for the web build's. */
    updateKey: string | undefined
    /** The app's root, below which the server's table is served (`abideModules`). */
    root: string
    /** 38.97 — each server module's map, by the `.abide` it is served at. */
    sourceMaps: SourceMaps
    package: AppPackage
    /** 38.274 — the build the executable holds. */
    build: Build
    /** 38.278 — whether the app's builds answer differently. */
    split: boolean
    manifest: unknown
    /** Every file under the build's `client/`, by name to the file. */
    client: Map<string, string>
    /** Every file under the build's `public/`, by name to the file. */
    published: Map<string, string>
}): string {
    const runner = RUNNERS[app.native === undefined ? 'compiled' : 'native']
    // 38.368 — ahead even of the bridge's: what puts a build that will not start back.
    const replaced =
        app.updateKey === undefined
            ? ''
            : `import ${JSON.stringify(REPLACED_EXECUTABLE)}\n`
    // FIRST, so a process started to become an agent does before a module of the app's is evaluated.
    let imports = `${replaced}import ${JSON.stringify(DISCLAIMED_EXEC)}
import { ${runner.name} } from ${JSON.stringify(runner.path)}
import { installSourceMaps } from ${JSON.stringify(INSTALL_SOURCE_MAPS)}
import * as table from ${JSON.stringify(tablePath(app.root, app.build, SERVER_TABLE))}
`
    const files = (kind: string, paths: Map<string, string>): string => {
        let entries = ''
        let index = 0
        for (const [name, path] of paths) {
            imports += `import ${kind}${index} from ${JSON.stringify(path)} with { type: 'file' }\n`
            entries += `\n        [${JSON.stringify(name)}, ${kind}${index}],`
            index += 1
        }
        return `new Map([${entries}\n    ])`
    }
    const client = files('client', app.client)
    const published = files('published', app.published)
    let specifiers = ''
    for (const [specifier, path] of abideEntries())
        specifiers += `\n    ${JSON.stringify(specifier)}: () => import(${JSON.stringify(path)}),`
    // `runCompiled`'s last argument is whether it is the native app's; `runNative`'s, what it read.
    const native =
        app.native === undefined
            ? `
    false,
    ${
        app.updateKey === undefined
            ? 'undefined'
            : `{ target: ${EXECUTABLE_TARGET}, publicKey: ${JSON.stringify(app.updateKey)} }`
    },`
            : `
    {
        name: ${JSON.stringify(app.native.name)},
        launch: ${app.native.launch === undefined ? 'undefined' : `() => import(${JSON.stringify(app.native.launch)})`},
        document: ${JSON.stringify(app.native.document)},
        icon: ${JSON.stringify(app.native.icon)},
        accent: ${JSON.stringify(app.native.accent)},
        publicKey: ${JSON.stringify(app.native.publicKey)},
    },`
    return `// Written by \`abide build\`. The whole app, as what one executable holds.
${imports}
// 38.56 — a file declaring handlers as a script names it through the app's one alias:
// \`#src/invoices/getInvoice.server.ts\`, to the module it is.
const declared = {}
for (const row of table.handlers) declared[\`#src/\${row.source}\`] = row.load

// 38.97 — before anything runs, a script \`run\` included: the executable's frames name each
// \`.abide\` as it was bundled.
installSourceMaps(${JSON.stringify(app.sourceMaps)}, undefined)

await ${runner.name}(
    // 37.1 — every server block, imported before the boot.
    {
        hooks: () => Promise.all(table.servers.map((load) => load())),
        package: ${JSON.stringify(app.package)},
        build: ${JSON.stringify(app.build)},
        split: ${JSON.stringify(app.split)},
    },
    {
        table,
        handlers: table.handlers,
        manifest: ${JSON.stringify(app.manifest)},
        client: ${client},
        published: ${published},
    },
    {${specifiers}
        ...declared,
    },${native}
)
`
}
