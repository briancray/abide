// 38.1 — `abide scaffold <name>`: THE LAYOUT EVERY ABIDE APP HAS, written into `<name>`. By default
// the least an app is (38.220): a root layout, a page and the test that mounts it. `--todo` writes a
// small todo app with every kind of file one has instead (38.112): a root layout filing hooks, pages
// and a dynamic one, rpc files over a table in a server file, a component, behaviors on the app's own
// markup, a guarded section and an error page — with a test calling its handlers, and a test that
// mounts the page and counts the work an add does.
// A file that is already there is left as it is and reported skipped, so a scaffold run over a
// half-made project finishes it rather than overwriting it.

import { ABIDE_DIRECTORY } from '#server/ABIDE_DIRECTORY.ts'
import { executableName } from '#server/executableName.ts'
import { withoutTrailingSlash } from '#shared/withoutTrailingSlash.ts'

import abidePackage from '../../package.json' with { type: 'json' }
import { COMPILER_OPTIONS } from './writeDefaultProject.ts'

// THE STARTER'S OWN FILES, as files: a real document, a real page and the agent notes, copied as
// they stand. What depends on the name, or what a packer drops (`filesFor`), is written here.
// 38.220 — the least an app is: a root layout, a page and the test that mounts it.
const STARTER = `${ABIDE_DIRECTORY}scaffold/`
// 38.112 — the todo app.
const TODO_STARTER = `${ABIDE_DIRECTORY}scaffold-todo/`

// THE ABIDE THAT WROTE THE PROJECT is the one it depends on. Installed from a registry, that is its
// version; run from a checkout, no registry has that version, and the only spelling that installs
// is the checkout's own path.
const PACKAGE_ROOT = withoutTrailingSlash(ABIDE_DIRECTORY)
const ABIDE_DEPENDENCY = PACKAGE_ROOT.includes('/node_modules/')
    ? `^${abidePackage.version}`
    : `file:${PACKAGE_ROOT}`

// THE HARNESS BESIDE IT, by the same rule: from a registry its latest, whose peer range on abide is
// what keeps the two in step; from a checkout the checkout's own harness.
const HARNESS_DEPENDENCY = PACKAGE_ROOT.includes('/node_modules/')
    ? 'latest'
    : `file:${PACKAGE_ROOT.slice(0, PACKAGE_ROOT.lastIndexOf('/'))}/harness`

// The `#src` alias, written as the package's `imports` and again as the checker's `paths`.
const SOURCE_ALIAS = { '#src/*': ['./src/*', './src/*.ts'] }

/**
 * 38.109, 38.119 — the starter's `bunfig.toml`: the harness's abide preload, which is a DOM a test
 * can mount into and measure, then abide's own — the app's `.abide` files imported as modules, with
 * nothing booted first. Its test root is `src`, so a browser test under `e2e` is playwright's alone.
 * 38.122 — and no peer installed: `bun-plugin-tailwind` names `bun` as one, and an installed copy
 * lands first on the PATH inside `bun run`, shadowing the bun that runs everything else.
 */
export const BUNFIG =
    '# 38.122 — no peers: an installed `bun` would shadow this one in `bun run`.\n[install]\npeer = false\n\n# 38.43, 38.131 — the plugin building the stylesheet `src/lib/app.css` opens.\n[serve.static]\nplugins = ["bun-plugin-tailwind"]\n\n# 38.109, 38.119 — a DOM to measure in, then the `.abide` files as modules.\n[test]\nroot = "src"\npreload = ["@abide/harness/abide/preload"]\n\n# What `bun fmt` and `abide format` print.\n[fmt]\ntabWidth = 4\nsemi = false\nsingleQuote = true\nsortImports = true\n'

// WRITTEN, NOT COPIED, beside the manifests: a packer drops a `bunfig.toml` or a `.gitignore` from
// the tarball (`bun pm pack` both, `npm pack` the second), so neither survives as a starter file —
// and the Dockerfile names the bun that is running, which no file can.
function filesFor(name: string): Record<string, string> {
    // 38.46, 38.271 — where `abide build` writes the web build's executable.
    const executable = `dist/web/${executableName(name)}`
    return {
        'bunfig.toml': BUNFIG,
        '.gitignore': 'node_modules\n.abide\ndist\n',
        // 38.132 — the build stage on the bun that scaffolded the project, the image on nothing but
        // the executable it compiles.
        Dockerfile: `FROM oven/bun:${Bun.version} AS build\nWORKDIR /app\nCOPY package.json bun.lock bunfig.toml ./\nRUN bun install --frozen-lockfile\nCOPY . .\nRUN bun x abide build --web\n\nFROM gcr.io/distroless/cc-debian12\nCOPY --from=build /app/${executable} /server\nENV NODE_ENV=production\nEXPOSE 3000\nCMD ["/server", "start"]\n`,
        '.dockerignore': 'node_modules\n.abide\ndist\n.git\n.env\n.env.*\n',
        'package.json': `${JSON.stringify(
            {
                name,
                private: true,
                type: 'module',
                scripts: {
                    // 38.103 — the checker over `.abide`, and abide's own rules beside the types.
                    check: 'abide check',
                    // 38.348 — stock TypeScript over the same files, `.abide` through abide's
                    // content mapper (38.346).
                    typecheck: 'tsc -p tsconfig.tsc.json --runExternalCode',
                    // 38.125 — every `.abide`, then every other file `bun fmt` reads.
                    format: 'abide format && bun fmt',
                    dev: 'abide dev',
                    build: 'abide build',
                    // 38.49 — the executable `build` wrote, serving.
                    start: `./${executable} start`,
                    // 38.108 — every address, and the file answering it.
                    routes: 'abide routes',
                    // 38.112 — the starter's own test, under the 38.109 preload.
                    test: 'bun test',
                    // 38.124 — every `*.bench.ts` under `src`, timed, and failed over its `CEILINGS`.
                    bench: 'harness-bench',
                },
                // ONE ALIAS FOR THE SOURCE, and two targets for it, because an extensionless
                // specifier is how an import is written and only bun probes for the extension:
                // TypeScript takes an `imports` target as the exact file, so `#src/media/lib/db.server`
                // alone left every name it imports `any` and the checker could not type one of
                // them (31.3). The first target is what bun resolves, and the one a `.ts` or
                // `.abide` specifier needs. Which side a module is on is its name's to say (36.9),
                // not its alias's.
                imports: SOURCE_ALIAS,
                dependencies: { '@abide/abide': ABIDE_DEPENDENCY },
                // `Bun`, `bun:sqlite` and the rest of the runtime a server module reaches for are
                // typed by these, and `abide check` reports every one untyped without them. The
                // harness is what the starter's tests measure the work a click does with (38.119), and
                // what `bench` runs (38.124). The stylesheet is tailwind's, built by its bun plugin (38.131).
                devDependencies: {
                    '@abide/harness': HARNESS_DEPENDENCY,
                    '@types/bun': 'latest',
                    'bun-plugin-tailwind': '^0.1.2',
                    tailwindcss: '^4.3.5',
                    // 38.348 — the `tsc` the `typecheck` script runs, in the range abide itself
                    // is checked by: a dependency's own bin is not on a script's path
                    typescript: abidePackage.dependencies.typescript,
                },
            },
            null,
            4,
        )}\n`,
        'tsconfig.json': `${JSON.stringify(
            // TypeScript 7 includes no `@types` package it is not named, so the runtime's is named.
            // 34.21 — the alias as a path too: the checker resolves a text import's declaration
            // beside the file a path names, and takes an `imports` target as the exact file.
            // 27.13 — and what `abide check` writes of `Config`, for an editor's own checker.
            {
                compilerOptions: {
                    ...COMPILER_OPTIONS,
                    types: ['bun'],
                    paths: SOURCE_ALIAS,
                },
                include: ['src', '.abide/types'],
            },
            null,
            4,
        )}\n`,
        // 38.348 — a config of its own: a `tsconfig.json` naming a content mapper is refused by every
        // `tsc` and editor not run with `--runExternalCode`.
        'tsconfig.tsc.json': `${JSON.stringify(
            {
                extends: './tsconfig.json',
                contentMappers: [{ package: '@abide/abide' }],
            },
            null,
            4,
        )}\n`,
    }
}

/**
 * Writes the least an app is into `into` — or, `todo`, the todo app — reporting which files it
 * wrote and which it skipped.
 */
export async function scaffold(
    name: string,
    into: string,
    { todo = false }: { todo?: boolean | undefined } = {},
): Promise<{ written: string[]; skipped: string[] }> {
    const starter = todo ? TODO_STARTER : STARTER
    const written: string[] = []
    const skipped: string[] = []
    const files: [string, string | Blob][] = Object.entries(filesFor(name))
    for (const path of new Bun.Glob('**/*').scanSync({
        cwd: starter,
        dot: true,
    }))
        files.push([path, Bun.file(`${starter}${path}`)])
    for (const [path, contents] of files) {
        const file = Bun.file(`${into}/${path}`)
        if (await file.exists()) {
            skipped.push(path)
            continue
        }
        // READ, THEN WRITTEN. A `BunFile` handed to `Bun.write` as the source landed as an empty
        // file when the command exited straight after — the copy had not reached the disk.
        await Bun.write(
            file,
            typeof contents === 'string' ? contents : await contents.bytes(),
        )
        written.push(path)
    }
    return { written, skipped }
}
