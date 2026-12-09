#!/usr/bin/env bun
// The `abide` CLI: `commands.ts`'s list over the app on disk, and the commands that need the source
// and the compiler, which a compiled app's executable does not hold.

import { lstat, mkdir, rename, rm } from 'node:fs/promises' // bun exposes no symlink stat, directory creation, rename or recursive directory removal of its own
import { dirname, relative, resolve } from 'node:path' // bun exposes no path helpers of its own

import { agentNoteFindings } from '#compiler/agentNotes.ts'
import { paints } from '#compiler/appLayout.ts'
import { appMap, mapText } from '#compiler/appMap.ts'
import { BuildRefusal } from '#compiler/BuildRefusal.ts'
import { checkApp } from '#compiler/checkApp.ts'
import {
    compilationOf,
    compileApp,
    type CompiledApp,
} from '#compiler/compileApp.ts'
import { compiledEntry } from '#compiler/compiledEntry.ts'
import { type Diagnosis, printDiagnoses } from '#compiler/Diagnostics.ts'
import { formatAbide } from '#compiler/formatAbide.ts'
import { parseAbide } from '#compiler/parseAbide.ts'
import { scaffold } from '#compiler/scaffold.ts'
import { serveLanguage } from '#compiler/serveLanguage.ts'
import {
    abideModules,
    type Compilation,
    serverMapsOf,
    workerFilesOf,
    workerFilesPlugin,
} from '#server/abideModules.ts'
import {
    type BuildFiles,
    buildFiles,
    builtFiles,
    markBuild,
    servedBuild,
    unmarkedBuild,
    writeWhole,
} from '#server/appBuild.ts'
import { banner } from '#server/banner.ts'
import { buildDirectory } from '#server/buildDirectory.ts'
import { ENCODING_SUFFIX } from '#server/CLIENT_BUILD.ts'
import { type ClientBundle, clientBundle } from '#server/clientBundle.ts'
import { type Given, type Host, runCommands } from '#server/commands.ts'
import { BROTLI_MAX_QUALITY, brotliOffLoop } from '#server/compressAnswer.ts'
import { type AppPackage, packageUnder, shownName } from '#server/config.ts'
import { appOnDisk, appRoot, enterApp, noAppHere } from '#server/createApp.ts'
import { executableName } from '#server/executableName.ts'
import { iconAccent } from '#server/iconAccent.ts'
import { isDirectory } from '#server/isDirectory.ts'
import { mergedPlist } from '#server/mergedPlist.ts'
import { namesUnder } from '#server/namesUnder.ts'
import { notarizedApp } from '#server/notarizedApp.ts'
import { packageDirectory } from '#server/packageDirectory.ts'
import { skipped } from '#server/placement.ts'
import { ran } from '#server/ran.ts'
import { realOrAsGiven } from '#server/realOrAsGiven.ts'
import { DEFAULT_DOCUMENT, intoHead } from '#server/render.ts'
import { runtimeRefusal } from '#server/runtimeRefusal.ts'
import { serveDev } from '#server/serveDev.ts'
import { swiftLibraries } from '#server/swiftLibraries.ts'
import { UNVERSIONED } from '#server/UNVERSIONED.ts'
import { publicKeyOf, publishUpdate, updateKey } from '#server/updateFeed.ts'
import { workerBundles } from '#server/workerBundles.ts'
import { escapeText } from '#shared/escapeText.ts'
import { messageOf } from '#shared/messageOf.ts'
import {
    ENTITLEMENTS_PLIST,
    ICON_ADDRESSES,
    INFO_PLIST,
    LAUNCHER_PAGE,
    NATIVE_DIRECTORY,
} from '#shared/NATIVE_FILES.ts'

import abidePackage from '../package.json' with { type: 'json' }

// 38.123 — the bun this process runs on, held to abide's `engines.bun` before anything is built or
// booted. A compiled app carries the bun `abide compile` ran on, which this held already.
const RUNTIME_REFUSAL = runtimeRefusal(Bun.version, abidePackage.engines.bun)

/** How many files `abide format` formats at once, each spawning `bun fmt` for its pieces. */
const FILES_AT_ONCE = 8

/** Where the app a command builds or serves is, and where its build goes — both absolute. */
type AppDirectories = { root: string; out: string }

/**
 * `abide`'s host: the app on disk, found by `--root` (38.25), and every command that needs the
 * source and the compiler.
 */
const DISK: Host = {
    name: 'abide',
    version: abidePackage.version,
    // 38.100 — built in this process rather than a child, where nobody built it, and said on
    // stderr: the command's stdout is its own — `openapi`'s document, `mcp`'s messages.
    app: ({ values }) => {
        const handle = appOnDisk(directoriesOf(values), (root, out) =>
            writeBuild({ root, out }, console.error),
        )
        return RUNTIME_REFUSAL === undefined
            ? handle
            : { ...handle, boot: async () => RUNTIME_REFUSAL }
    },
    source: {
        scaffold: scaffoldCommand,
        dev: inApp(dev),
        build: inApp(build),
        check: inApp(check),
        format: (given) =>
            given.positionals.length > 1
                ? format(namedPaths(given.positionals), given)
                : inApp(({ root }) => format([root], given))(given),
        routes: inApp(routes),
        compile: inApp(compile),
        native: inApp(nativeApp),
        lsp,
    },
}

/** `abide build`: compiles the app, bundles its client and copies its public files into `out`. */
async function build(directories: AppDirectories): Promise<number> {
    await writeBuild(directories)
    return 0
}

/**
 * `build`'s work; answers the app it built, or `undefined` where there was nothing under `root`.
 * `say` is where its summary goes.
 */
async function writeBuild(
    { root, out }: AppDirectories,
    say: (line: string) => void = console.log,
): Promise<CompiledApp | undefined> {
    process.env.NODE_ENV ??= 'production'
    // 38.66 — what this build may remove is only what was written before it began.
    const began = Date.now()
    // 38.100 — before anything can fail, so a build that fails leaves no build.
    const files = await unmarkedBuild(out)
    const app = await compileApp(root)
    printDiagnoses(app.warnings, console.warn)
    if (
        Object.keys(app.files).length === 0 &&
        Object.keys(app.rpcFiles).length === 0
    ) {
        say(`abide build: no .abide sources or rpc files under ${root}`)
        return undefined
    }
    // 38.6 — THE COMPILATION, KEPT WHOLE: `abide start` serves every `.abide` out of it at the
    // file's own path, with no compiler, and a module's imports resolve from the source they name.
    const compilation = compilationOf(app)
    // 36.11 — the directories above `public` and the path below it ARE the address.
    // `src/public/favicon.ico` answers at `/favicon.ico`, and nothing declares that anywhere.
    await writeClient(
        files,
        await clientBundle(root, compilation, app.published, 'build'),
        began,
    )
    // An app's static files are its own whether or not it has a page yet.
    const copied = await copyPublic(root, files, app.published, began)
    await markBuild(files, compilation)
    say(
        `abide build: ${app.sources} source(s), ${copied} public file(s) -> ${out}`,
    )
    return app
}

/**
 * A plugin that loads every stylesheet a server module imports as nothing.
 *
 * A STYLESHEET A SERVER MODULE IMPORTS IS THE CLIENT BUNDLE'S. The page's markup runs on both sides
 * and imports its stylesheet for the side that paints; the server's half has nothing to apply it to,
 * and bundling it anyway resolves every `url()` in it against a filesystem the executable will not
 * have.
 */
const SERVER_STYLESHEETS: Bun.BunPlugin = {
    name: 'abide:server-stylesheets',
    setup(build) {
        build.onLoad({ filter: /\.css$/ }, () => ({
            contents: '',
            loader: 'js',
        }))
    },
}

/**
 * `abide compile`: builds the app, then one executable per target platform.
 *
 * 38.10 — THE BUILD, AND THEN ONE EXECUTABLE PER TARGET with all of it inside (`compiledEntry`).
 * `--out` is the executable rather than the build, which goes where `abide build` puts it; with no
 * `--out` the executable is the app's own name, in the directory the command was run from (38.46).
 */
async function compile(
    { root }: AppDirectories,
    { values }: Given,
): Promise<number> {
    // 38.48.
    if (values.target !== undefined && values.platforms !== undefined) {
        console.error(
            'abide compile: --target is one platform and --platforms is several; give one of them.',
        )
        return 1
    }
    const written = await writtenEntry(root, undefined)
    if (written === undefined) {
        console.error(`abide compile: nothing under ${root} to compile.`)
        return 1
    }
    const named = resolve(values.out ?? executableName(packageUnder(root).name))
    const platforms =
        values.platforms?.split(',') ??
        (values.target === undefined ? [undefined] : [values.target])
    for (const platform of platforms) {
        // 38.47.
        const outfile =
            values.platforms === undefined ? named : `${named}-${platform}`
        await compileExecutable(root, written, platform, outfile)
        console.log(`abide compile: ${outfile}`)
    }
    return 0
}

/**
 * `abide native`: builds the app, then a native app for this platform around its executable.
 *
 * 38.10, 38.70 — `compile`'s executable, started from `runNative`, inside a `.app` named after the
 * app where the command was run, or at `--out`.
 */
async function nativeApp(
    { root }: AppDirectories,
    { values }: Given,
): Promise<number> {
    // 38.77.
    if (process.platform !== 'darwin') {
        console.error(
            `abide native: a native app is built for macOS, and this is ${process.platform}. \`abide compile\` builds an executable for any platform.`,
        )
        return 1
    }
    const identity = packageUnder(root)
    const executable = executableName(identity.name)
    if (values.out !== undefined && !values.out.endsWith('.app')) {
        console.error(
            `abide native: --out names the .app to write, and ${resolve(values.out)} is not one.`,
        )
        return 1
    }
    const signer = process.env.ABIDE_SIGN_IDENTITY?.trim() || undefined
    const notary = process.env.ABIDE_NOTARY_PROFILE?.trim() || undefined
    // 38.237, 38.241 — refused before the build: neither can happen once it is written.
    if (values.unsigned === true) {
        const named =
            signer !== undefined
                ? 'ABIDE_SIGN_IDENTITY'
                : notary !== undefined
                  ? 'ABIDE_NOTARY_PROFILE'
                  : undefined
        if (named !== undefined) {
            console.error(
                `abide native: --unsigned writes the .app for a signer of your own, and ${named} names what abide would sign or notarize it with. Unset one of the two.`,
            )
            return 1
        }
    } else if (notary !== undefined && signer === undefined) {
        console.error(
            `abide native: ABIDE_NOTARY_PROFILE names ${notary}, and the notary service takes no app signed ad hoc. Set ABIDE_SIGN_IDENTITY to a Developer ID Application identity.`,
        )
        return 1
    }
    // 38.146 — read before the build, so a mistyped path costs nothing.
    let notes: string | null = null
    if (values.notes !== undefined) {
        const file = Bun.file(resolve(values.notes))
        if (!(await file.exists())) {
            console.error(
                `abide native: --notes names ${resolve(values.notes)}, and there is no such file.`,
            )
            return 1
        }
        notes = (await file.text()).trim()
    }
    // 38.231, 38.242 — the Swift package is built before the app, whose `.swift` imports are the
    // modules its build writes; its libraries wait beside the build for the bundle.
    const staged = `${buildDirectory(root)}/swift/libraries`
    await rm(staged, { recursive: true, force: true })
    let libraries: string[]
    try {
        libraries = await swiftLibraries(root, staged)
    } catch (thrown) {
        console.error(`abide native: ${messageOf(thrown)}`)
        return 1
    }
    // 38.147 — the key is the build's: its public half is built into the executable.
    const key = await updateKey(executable)
    const publicKey = await publicKeyOf(key.privateKey)
    let name = executable
    const entry = await writtenEntry(root, async (app) => {
        const launcherPath = `${root}/${LAUNCHER_PAGE}`
        const hasLauncher = app.files[LAUNCHER_PAGE] !== undefined
        const art = await launcherIcon(root)
        name = await nativeName(root)
        return {
            name,
            // 38.82 — the page, where it paints: a `launcher.abide` of its script blocks alone keeps
            // the built-in page, and what its `onLauncher` answers is filed by the boot (37.1).
            launch:
                hasLauncher &&
                paints(parseAbide(await Bun.file(launcherPath).text()))
                    ? launcherPath
                    : undefined,
            document: launchDocument(app),
            icon: art?.icon,
            accent: art?.accent,
            publicKey,
        }
    })
    if (entry === undefined) {
        console.error(`abide native: nothing under ${root} to build.`)
        return 1
    }
    // 38.78 — named as the app shows itself, with the one character a file name cannot hold.
    const out = resolve(values.out ?? `${name.replaceAll('/', '-')}.app`)
    // 38.222-38.228 — what the author supplies is checked before the executable is compiled.
    const icon = await writeIcon(root, `${out}/Contents/Resources`)
    const plistPath = `${out}/Contents/Info.plist`
    const entitlements = `${out}.entitlements`
    const refusal =
        (await mergedPlist(
            plistPath,
            infoPlist(executable, name, identity, icon),
            `${root}/${INFO_PLIST}`,
            RESERVED_PLIST_KEYS,
        )) ??
        (await mergedPlist(
            entitlements,
            plistOf(BASELINE_ENTITLEMENTS),
            `${root}/${ENTITLEMENTS_PLIST}`,
            [],
        )) ??
        (await embeddedProfile(out, plistPath)) ??
        (await bundledContents(root, out, executable, staged, libraries))
    if (refusal !== undefined) {
        await rm(entitlements, { force: true })
        console.error(`abide native: ${refusal}`)
        return 1
    }
    await compileExecutable(
        root,
        entry,
        undefined,
        `${out}/Contents/MacOS/${executable}`,
    )
    // 38.240 — the .app as it would be signed, and the entitlements it would be signed with beside
    // it, for a signer of the author's own; no update, since 38.146 zips the build that is signed.
    if (values.unsigned === true) {
        console.log(`abide native: ${out}, unsigned`)
        console.log(
            `abide native: ${entitlements} — the entitlements to sign it with, nested code first (38.230)`,
        )
        return 0
    }
    // SIGNED WHOLE: the executable bun wrote is signed on its own, and a bundle around a signed
    // executable that is not itself signed is one Gatekeeper reads as damaged. 38.218 — an ad hoc
    // signature's designated requirement is its cdhash, so a privacy grant holds for one build; an
    // identity's is the bundle id and the certificate, which every build after carries. 38.225 —
    // the bundle's signature is its executable's, so the entitlements given here are the process's.
    // 38.230 — INSIDE OUT: `codesign` refuses a bundle holding code that is not signed, and signing a
    // nested bundle re-signs what it holds, so the deepest is signed first. 38.239 — the notary
    // service takes no signature without a secure timestamp, and an ad hoc one has nothing to stamp.
    const signing = ['--force', '--options', 'runtime']
    if (signer !== undefined) signing.push('--timestamp')
    for (const nested of await nestedCode(`${out}/Contents`, executable))
        if (
            !(await spawnedTool('codesign', [
                ...signing,
                '--sign',
                signer ?? '-',
                nested,
            ]))
        ) {
            await rm(entitlements, { force: true })
            return 1
        }
    const signed = await spawnedTool('codesign', [
        ...signing,
        '--entitlements',
        entitlements,
        '--sign',
        signer ?? '-',
        out,
    ])
    await rm(entitlements, { force: true })
    if (!signed) return 1
    // 38.236 — stapled before the zip, so the update carries the ticket a Mac offline checks.
    if (notary !== undefined) {
        const refused = await notarizedApp(out, notary)
        if (refused !== undefined) {
            console.error(`abide native: ${refused}`)
            return 1
        }
    }
    // 38.146 — zipped AFTER signing, so the update is the build this command just wrote.
    const updates = `${dirname(out)}/updates`
    const feed = await publishUpdate(
        out,
        updates,
        {
            version: identity.version ?? UNVERSIONED,
            required: values.required === true,
            notes,
        },
        key.privateKey,
    )
    console.log(`abide native: ${out}`)
    console.log(
        `abide native: ${updates} — ${feed.file} and latest.json, for the address onLauncher's update names`,
    )
    if (identity.version === undefined)
        console.warn(
            `abide native: package.json names no version, so the update reads 0.0.0, and no copy of the app installs it over its own. Set one, and raise it for each update.`,
        )
    // 38.219.
    if (signer === undefined)
        console.warn(
            `abide native: signed ad hoc, so macOS asks again after each update for what the person granted the app before (Desktop, Documents, Downloads). Set ABIDE_SIGN_IDENTITY to a code signing identity in this Mac's keychain — \`security find-identity -v -p codesigning\` lists them — and use the same one on every Mac that builds the app.`,
        )
    if (key.made !== undefined)
        console.log(
            `abide native: made the key this app's updates are signed with, at ${key.made}. Keep a copy: every copy of the app installed trusts it and no other. To build the native app anywhere else, set ABIDE_UPDATE_KEY to what it holds.`,
        )
    return 0
}

/**
 * 38.87 — the name the native app shows, read from the configuration the app's own server blocks
 * file, as the launcher would read it at launch: the build is entered once here, as `abide openapi`
 * enters it, since the bundle's name is fixed before the app ever runs.
 */
async function nativeName(root: string): Promise<string> {
    const served = await servedBuild(root, buildDirectory(root), undefined)
    if (served !== undefined) await enterApp(served.origin)
    return shownName()
}

/**
 * Builds the app and writes the entry an executable starts from; `undefined` where there is no app.
 *
 * `native` is `abide native`'s, read once the build it reads from exists.
 */
async function writtenEntry(
    root: string,
    native:
        | ((
              app: CompiledApp,
          ) => Promise<Parameters<typeof compiledEntry>[0]['native']>)
        | undefined,
): Promise<{ entry: string; compilation: Compilation } | undefined> {
    const out = buildDirectory(root)
    const app = await writeBuild({ root, out })
    if (app === undefined) return undefined
    const entry = `${out}/compiled.ts`
    await Bun.write(
        entry,
        compiledEntry({
            native: await native?.(app),
            root,
            sourceMaps: serverMapsOf(app, root),
            package: packageUnder(root),
            ...(await builtFiles(out)),
        }),
    )
    return { entry, compilation: app }
}

/** One executable from `written`'s entry, for `platform` or this one, written to `outfile`. */
async function compileExecutable(
    root: string,
    written: { entry: string; compilation: Compilation },
    platform: string | undefined,
    outfile: string,
): Promise<void> {
    // 34.16 — every `.abide` the app imports, as `abide start` serves it.
    const plugins = [
        SERVER_STYLESHEETS,
        abideModules(root, written.compilation),
    ]
    // 55.1 — EVERY WORKER FILE, BUILT FIRST AND EMBEDDED AS AN ENTRY OF ITS OWN, at its path below
    // the build's root: the directory the executable's entry is written to, which the executable
    // holds its entry at.
    const out = dirname(written.entry)
    const workers = workerFilesOf(root, written.compilation)
    const threads = await workerBundles(root, [...workers.keys()], {
        target: 'bun',
        format: 'esm',
        plugins,
        sourcemap: 'inline',
        outdir: `${out}/workers`,
    })
    const compiled = await Bun.build({
        entrypoints: [
            written.entry,
            ...threads.outputs.map((output) => output.path),
        ],
        root: out,
        target: 'bun',
        plugins: [
            ...plugins,
            workerFilesPlugin(
                root,
                workers,
                (path) =>
                    // Against the executable's entry, which every module the build bundled is
                    // part of — whatever the platform spells the embedded root as.
                    `() => new Worker(new URL(${JSON.stringify(`./workers/${threads.names.get(path)}`)}, import.meta.url).href)`,
            ),
        ],
        // UNMINIFIED, AND MAPPED: the executable is a server, and an error it logs is read by
        // whoever operates it — a minified line prints as the whole page module it sits in. The
        // map is embedded in the executable, which reads it from there.
        sourcemap: 'inline',
        // 38.93 — parsed at build time rather than on every boot. ESM because the entry awaits at
        // its top level, and bun's bytecode default is CommonJS, which refuses that. Nothing in the
        // executable or the build's outputs says bytecode is inside, so no test can see this.
        bytecode: true,
        format: 'esm',
        compile: {
            ...(platform === undefined
                ? {}
                : { target: `bun-${platform}` as Bun.Build.CompileTarget }),
            outfile,
            // 38.45 — THE EXECUTABLE IS THE BUILD'S, not the machine's: a `bunfig.toml`
            // wherever it is started must not change what it runs. `.env` is still read, as
            // `abide start` reads it — configuration is the environment's (27.8).
            autoloadBunfig: false,
            // 38.181 — bun's fetch trusts only its own roots unless started with this, and an app
            // opened from the Finder has no `NODE_EXTRA_CA_CERTS` to stand in for it.
            execArgv: ['--use-system-ca'],
        },
    })
    // ONE FILE: bun writes the embedded map out beside the executable as well, whatever the
    // `sourcemap` mode, and nothing reads that copy.
    for (const output of compiled.outputs)
        if (output.kind === 'sourcemap') await rm(output.path, { force: true })
}

/**
 * The document `src/native/launcher.abide` renders into: abide's own, which the page writes its
 * `<html>` onto (35.15).
 *
 * 38.84 — THE PAGE'S OWN `<style>` IS IN ITS HEAD. A component's stylesheet reaches a browser with
 * its client module, and a launch page has none: it is rendered before the app it would load from
 * is served.
 */
function launchDocument(app: CompiledApp): string {
    const sheet = app.files[LAUNCHER_PAGE]?.sheet
    return sheet === undefined
        ? DEFAULT_DOCUMENT
        : intoHead(DEFAULT_DOCUMENT, `<style>\n${sheet}</style>`)
}

/**
 * The icon the launcher page shows, as a data URL, and the accent it takes from it — or nothing
 * where the app has no icon.
 *
 * 38.101 — drawn small by `sips` first: the accent is a fact about the picture, not its pixels.
 */
async function launcherIcon(
    root: string,
): Promise<{ icon: string; accent: string | undefined } | undefined> {
    const source = await publishedIcon(root)
    if (source === undefined) return undefined
    const drawn = async (size: number): Promise<Uint8Array | undefined> => {
        const path = `${buildDirectory(root)}/icon-${size}.png`
        const wasDrawn = await spawnedTool('sips', [
            '-s',
            'format',
            'png',
            '-z',
            String(size),
            String(size),
            source,
            '--out',
            path,
        ])
        return wasDrawn ? await Bun.file(path).bytes() : undefined
    }
    const [shown, sampled] = await Promise.all([drawn(256), drawn(64)])
    if (shown === undefined) return undefined
    return {
        icon: `data:image/png;base64,${shown.toBase64()}`,
        accent: sampled === undefined ? undefined : iconAccent(sampled),
    }
}

/**
 * Writes the bundle's icon from the public files the build copied, and answers whether there was one.
 *
 * 38.79 — the file at `/icon.icns` as it is, or the one at `/icon.png` drawn at every size an
 * `.icns` holds.
 */
async function writeIcon(root: string, resources: string): Promise<boolean> {
    const source = await publishedIcon(root)
    if (source === undefined) return false
    if (source.endsWith(ICON_ADDRESSES.icns)) {
        await Bun.write(`${resources}/icon.icns`, Bun.file(source))
        return true
    }
    const iconset = `${buildDirectory(root)}/icon.iconset`
    await rm(iconset, { recursive: true, force: true })
    await mkdir(iconset, { recursive: true })
    await mkdir(resources, { recursive: true })
    const drawn: Promise<boolean>[] = []
    for (const size of [16, 32, 128, 256, 512])
        for (const scale of [1, 2])
            drawn.push(
                spawnedTool('sips', [
                    '-z',
                    String(size * scale),
                    String(size * scale),
                    source,
                    '--out',
                    `${iconset}/icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`,
                ]),
            )
    if (!(await Promise.all(drawn)).every(Boolean)) return false
    return await spawnedTool('iconutil', [
        '-c',
        'icns',
        iconset,
        '-o',
        `${resources}/icon.icns`,
    ])
}

/** 38.79 — the public file the app's icon is drawn from: `/icon.icns`, else `/icon.png`. */
async function publishedIcon(root: string): Promise<string | undefined> {
    const { published } = buildFiles(buildDirectory(root))
    for (const address of [ICON_ADDRESSES.icns, ICON_ADDRESSES.png])
        if (await Bun.file(`${published}${address}`).exists())
            return `${published}${address}`
    return undefined
}

/** Runs one of macOS's own tools, warning with what it wrote where it fails; answers whether it ran. */
async function spawnedTool(tool: string, args: string[]): Promise<boolean> {
    return ran([tool, ...args]).then(
        () => true,
        (thrown: Error) => {
            console.warn(`abide native: ${thrown.message}`)
            return false
        },
    )
}

/**
 * 38.229, 38.231 — copies `src/native/Contents/` into the bundle as authored, symlinks included, and
 * the Swift package's `libraries`, built into `staged`, into its `Frameworks`, answering the refusal
 * where either lands on a path abide writes.
 */
async function bundledContents(
    root: string,
    out: string,
    executable: string,
    staged: string,
    libraries: string[],
): Promise<string | undefined> {
    const authored = `${root}/${NATIVE_DIRECTORY}/Contents`
    const owned = new Set([
        'Info.plist',
        'embedded.provisionprofile',
        `MacOS/${executable}`,
        'Resources/icon.icns',
    ])
    const supplied = new Set<string>()
    if (await isDirectory(authored)) {
        for await (const file of new Bun.Glob('**/*').scan({
            cwd: authored,
            dot: true,
        })) {
            if (owned.has(file) || file.startsWith('_CodeSignature/'))
                return `${authored}/${file} stands where abide writes the bundle's own.`
            supplied.add(file)
        }
        await ran(['ditto', authored, `${out}/Contents`])
    }
    for (const file of libraries) {
        if (supplied.has(`Frameworks/${file}`))
            return `${authored}/Frameworks/${file} stands where the Swift package builds one.`
        await Bun.write(
            `${out}/Contents/Frameworks/${file}`,
            Bun.file(`${staged}/${file}`),
        )
    }
    return undefined
}

/** The bundle directories code is signed as a whole, rather than file by file. */
const NESTED_BUNDLE = /\.(?:framework|app|appex|xpc|bundle|plugin)$/

/** The first four bytes of a Mach-O file, either byte order, thin or universal. */
const MACH_O_MAGIC = new Set([
    0xfeedface, 0xcefaedfe, 0xfeedfacf, 0xcffaedfe, 0xcafebabe, 0xbebafeca,
])

/**
 * 38.230 — every Mach-O file under `contents` but the app's own executable, and every nested bundle
 * one stands in, deepest first.
 */
async function nestedCode(
    contents: string,
    executable: string,
): Promise<string[]> {
    const found = new Set<string>()
    for await (const file of new Bun.Glob('**/*').scan({
        cwd: contents,
        dot: true,
    })) {
        if (file === `MacOS/${executable}`) continue
        const path = `${contents}/${file}`
        // A framework's `Versions/Current` is a symlink to code already found by its real path.
        if ((await lstat(path)).isSymbolicLink()) continue
        const head = await Bun.file(path).slice(0, 4).arrayBuffer()
        if (head.byteLength < 4) continue
        if (!MACH_O_MAGIC.has(new DataView(head).getUint32(0))) continue
        found.add(path)
        const segments = file.split('/')
        for (let depth = 1; depth < segments.length; depth++)
            if (NESTED_BUNDLE.test(segments[depth - 1] ?? ''))
                found.add(`${contents}/${segments.slice(0, depth).join('/')}`)
    }
    return [...found].sort(
        (left, right) => right.split('/').length - left.split('/').length,
    )
}

/** 38.223 — the keys the updater reads the bundle by (38.143-38.147), which abide alone writes. */
const RESERVED_PLIST_KEYS = [
    'CFBundleExecutable',
    'CFBundleShortVersionString',
    'CFBundleVersion',
] as const

/**
 * 38.225 — what the hardened runtime takes away that the native app needs: the JIT, without which
 * JavaScriptCore runs interpreted at a fraction of its speed; library loading signed by any team,
 * which a `.node` addon and an ad hoc signed app's own libraries are; and the devices 38.194 reaches.
 */
const BASELINE_ENTITLEMENTS = [
    ['com.apple.security.cs.allow-jit', '<true/>'],
    ['com.apple.security.cs.disable-library-validation', '<true/>'],
    ['com.apple.security.device.camera', '<true/>'],
    ['com.apple.security.device.audio-input', '<true/>'],
    ['com.apple.security.personal-information.location', '<true/>'],
] as const

/**
 * 38.226-38.228 — copies the profile `ABIDE_PROVISIONING_PROFILE` names into the bundle, answering
 * the refusal where there is none to read or its application identifier does not take the bundle's.
 */
async function embeddedProfile(
    out: string,
    plistPath: string,
): Promise<string | undefined> {
    const named = process.env.ABIDE_PROVISIONING_PROFILE?.trim() || undefined
    if (named === undefined) return undefined
    const path = resolve(named)
    if (!(await Bun.file(path).exists()))
        return `ABIDE_PROVISIONING_PROFILE names ${path}, and there is no such file.`
    let applicationIdentifier: string
    try {
        const decoded = `${out}.profile.plist`
        await Bun.write(
            decoded,
            await ran(['security', 'cms', '-D', '-i', path]),
        )
        applicationIdentifier = await ran([
            'plutil',
            '-extract',
            'Entitlements.application-identifier',
            'raw',
            '-o',
            '-',
            decoded,
        ]).finally(() => rm(decoded, { force: true }))
    } catch {
        return `ABIDE_PROVISIONING_PROFILE names ${path}, which is no provisioning profile naming an application identifier.`
    }
    // TEAM.bundle.id, or TEAM.prefix.* where the profile takes every bundle id under a prefix.
    const allowed = applicationIdentifier.trim().replace(/^[^.]+\./, '')
    const bundle = (
        await ran([
            'plutil',
            '-extract',
            'CFBundleIdentifier',
            'raw',
            '-o',
            '-',
            plistPath,
        ])
    ).trim()
    const takes = allowed.endsWith('*')
        ? bundle.startsWith(allowed.slice(0, -1))
        : bundle === allowed
    if (!takes)
        return `the provisioning profile ${path} is for ${allowed}, and the bundle identifier is ${bundle}.`
    await Bun.write(`${out}/Contents/embedded.provisionprofile`, Bun.file(path))
    return undefined
}

/**
 * The `Info.plist` a bundle names its executable, its identity and its icon in.
 *
 * 38.87 — `executable` names the file and the identifier, which the platform keys what it keeps
 * for the app by, and `name` what the person sees.
 */
function infoPlist(
    executable: string,
    name: string,
    identity: AppPackage,
    icon: boolean,
): string {
    const entries: [string, string][] = [
        ...(icon
            ? ([['CFBundleIconFile', '<string>icon</string>']] as [
                  string,
                  string,
              ][])
            : []),
        ['CFBundleExecutable', `<string>${escapeText(executable)}</string>`],
        [
            'CFBundleIdentifier',
            `<string>abide.app.${executable.replace(/[^A-Za-z0-9.-]/g, '-')}</string>`,
        ],
        ['CFBundleName', `<string>${escapeText(name)}</string>`],
        ['CFBundleDisplayName', `<string>${escapeText(name)}</string>`],
        ['CFBundlePackageType', '<string>APPL</string>'],
        [
            'CFBundleShortVersionString',
            `<string>${identity.version ?? UNVERSIONED}</string>`,
        ],
        [
            'CFBundleVersion',
            `<string>${identity.version ?? UNVERSIONED}</string>`,
        ],
        ['LSMinimumSystemVersion', '<string>13.0</string>'],
        ['NSHighResolutionCapable', '<true/>'],
        ['NSPrincipalClass', '<string>NSApplication</string>'],
        // 38.71 — the app served on loopback over http, and one connected to wherever it runs.
        [
            'NSAppTransportSecurity',
            '<dict><key>NSAllowsArbitraryLoads</key><true/></dict>',
        ],
        // 38.194 — the reasons the platform shows as it asks; WebKit offers a page none of the
        // three where the bundle names no reason.
        [
            'NSCameraUsageDescription',
            `<string>${escapeText(name)} uses the camera when a page of it asks.</string>`,
        ],
        [
            'NSMicrophoneUsageDescription',
            `<string>${escapeText(name)} uses the microphone when a page of it asks.</string>`,
        ],
        [
            'NSLocationUsageDescription',
            `<string>${escapeText(name)} uses your location when a page of it asks.</string>`,
        ],
        [
            'NSLocationWhenInUseUsageDescription',
            `<string>${escapeText(name)} uses your location when a page of it asks.</string>`,
        ],
    ]
    return plistOf(entries)
}

/** A property list whose root dictionary holds `entries`, each value already written as XML. */
function plistOf(entries: readonly (readonly [string, string])[]): string {
    let body = ''
    for (const [key, value] of entries)
        body += `    <key>${key}</key>\n    ${value}\n`
    return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
${body}</dict>
</plist>
`
}

/**
 * Copies the app's public files into the build output, each at its address, and returns how many.
 *
 * 38.18 — every `public` directory, copied into the built output at the address each file is
 * answered at, so `abide start` reads the address off the output's own layout. Copied rather than
 * left where it is, so `abide start` answers out of what the build produced and an app moving a
 * file after a build cannot change what is served.
 */
async function copyPublic(
    root: string,
    files: BuildFiles,
    published: Map<string, string>,
    began: number,
): Promise<number> {
    const copies: Promise<void>[] = []
    const produced = new Set<string>()
    // 36.12 — the bytes as authored. `Bun.write` of a `BunFile` is a copy and not a re-encode.
    for (const [source, address] of published) {
        produced.add(address.slice(1))
        copies.push(
            writeWhole(
                `${files.published}${address}`,
                Bun.file(`${root}/${source}`),
            ),
        )
    }
    await Promise.all(copies)
    // 38.66 — a public file the app no longer has is no longer answered.
    await pruneStale(files.published, produced, began)
    return published.size
}

/**
 * Writes the client bundle (`clientBundle`) into the build, with its manifest and precompressed copies.
 *
 * 38.5 — the manifest beside the bundle, and every file in each encoding (`precompressed`). AN APP
 * OF HANDLERS ALONE is written no client, and its manifest anyway, so `abide start` reads one shape
 * whatever the app holds.
 */
async function writeClient(
    files: BuildFiles,
    bundle: ClientBundle,
    began: number,
): Promise<void> {
    const { client } = files
    // 38.66 — STAGED, THEN MOVED IN FILE BY FILE. A second build into the same `out` — or `abide
    // start` serving it — read a chunk half written, and emptying `client/` first took the one it
    // was serving away. Every name but the manifest's is a hash of what it holds, so two builds of
    // one tree move in the same bytes under the same names.
    const staging = `${dirname(client)}/.staging-${crypto.randomUUID()}`
    try {
        const written: Promise<void>[] = []
        for (const [name, { bytes }] of bundle.files)
            written.push(precompressed(`${staging}/${name}`, bytes))
        await Promise.all(written)
        const produced = new Set<string>()
        const moves: Promise<void>[] = []
        for (const name of namesUnder(staging)) {
            produced.add(name)
            moves.push(
                mkdir(dirname(`${client}/${name}`), { recursive: true }).then(
                    () => rename(`${staging}/${name}`, `${client}/${name}`),
                ),
            )
        }
        await Promise.all(moves)
        await pruneStale(client, produced, began)
        await writeWhole(files.manifest, JSON.stringify(bundle.manifest))
    } finally {
        await rm(staging, { recursive: true, force: true })
    }
}

/**
 * Writes `bytes` to `path`, and brotli and gzip copies of them beside it.
 *
 * 38.5 — EVERY FILE THE BUNDLE WROTE, BESIDE ITSELF IN EACH OF `ENCODING_SUFFIX`'s ENCODINGS, at
 * the highest level each has. The price is paid here once, where a server compressing per request
 * would pay it on every response or settle for a worse level to keep the response fast.
 *
 * ALL AT ONCE. The async brotli runs off the main thread, so the files compress side by side
 * rather than one after another — brotli at 11 is most of what this step costs.
 */
async function precompressed(
    path: string,
    bytes: Uint8Array<ArrayBuffer>,
): Promise<void> {
    const brotli = await brotliOffLoop(bytes, BROTLI_MAX_QUALITY)
    await Promise.all([
        Bun.write(path, bytes),
        Bun.write(path + ENCODING_SUFFIX.br, brotli),
        Bun.write(
            path + ENCODING_SUFFIX.gzip,
            Bun.gzipSync(bytes, { level: 9 }),
        ),
    ])
}

/**
 * Removes from `directory` what this build did not produce.
 *
 * A CHUNK WHOSE HASH CHANGED leaves the old one behind otherwise, and the directory is the union of
 * every build ever run into it — and the cost is not disk: a grep over the built output answers about
 * code no page loads. 38.66 — only what was written before this build began: anything newer is a
 * concurrent build's, and its manifest may name it.
 */
async function pruneStale(
    directory: string,
    produced: ReadonlySet<string>,
    began: number,
): Promise<void> {
    const stale: Promise<void>[] = []
    // A file gone since the scan reads as last written in the far future, and is left alone.
    for (const name of namesUnder(directory))
        if (
            !produced.has(name) &&
            Bun.file(`${directory}/${name}`).lastModified < began
        )
            stale.push(rm(`${directory}/${name}`, { force: true }))
    await Promise.all(stale)
}

/**
 * Wraps a command body with the app's absolute root and build directory, or fails with no app.
 *
 * The app a command builds or serves, found once and handed over ABSOLUTE. Every consumer below
 * needs the resolved form for a different reason: the checker panics on a relative tsconfig,
 * `import()` of the emitted route table has no base to resolve against, and the walk slices a
 * source path against the root's length.
 */
function inApp<Answer>(
    body: (app: AppDirectories, given: Given) => Promise<Answer>,
): (given: Given) => Promise<Answer | number> {
    return async (given) => {
        if (RUNTIME_REFUSAL !== undefined) {
            console.error(`abide ${given.positionals[0]}: ${RUNTIME_REFUSAL}`)
            return 1
        }
        const app = directoriesOf(given.values)
        if (app === undefined) {
            console.error(
                `abide ${given.positionals[0]}: ${noAppHere()} Point --root at the directory your pages sit under.`,
            )
            return 1
        }
        return await body(app, given)
    }
}

/**
 * The app `--root` finds and where its build goes — `undefined` where there is no app.
 *
 * BESIDE THE APP RATHER THAN BESIDE THE SHELL. An app's build belongs to the app, so
 * `abide build --root packages/app/src` run from anywhere puts it in `packages/app/.abide` — and
 * `abide start --root packages/app/src` then finds it without being told twice.
 */
function directoriesOf(values: Given['values']): AppDirectories | undefined {
    const root = appRoot(values.root)
    if (root === undefined) return undefined
    const out =
        values.out === undefined ? buildDirectory(root) : resolve(values.out)
    return { root, out }
}

/**
 * `abide scaffold <name> [--todo]`: writes a new project — the least an app is, or with `--todo` the
 * todo app.
 *
 * 38.1, 38.112, 38.220.
 */
async function scaffoldCommand({
    positionals: [, name],
    values,
}: Given): Promise<number> {
    if (name === undefined) {
        console.error(
            'abide scaffold: name the project — abide scaffold <name>',
        )
        return 1
    }
    const into = resolve(name)
    const { written, skipped: kept } = await scaffold(name, into, {
        todo: values.todo === true,
    })
    for (const path of written) console.log(`  wrote   ${path}`)
    for (const path of kept) console.log(`  kept    ${path}`)
    console.log(
        // The starter's own script: `abide` alone is on no PATH until it is installed globally.
        `\nabide scaffold: ${into}\n\n  cd ${name}\n  bun install\n  bun run dev`,
    )
    return 0
}

/** `abide routes`: the app's map, as text or with `--json` as one document. 38.108. */
async function routes(
    { root }: AppDirectories,
    { values }: Given,
): Promise<number> {
    const map = await appMap(root)
    console.log(values.json ? JSON.stringify(map, null, 4) : mapText(map))
    return 0
}

/**
 * `abide check`: prints every finding, and fails on any error.
 *
 * 38.3 — every finding under the app, or under the directories named; a failure where any is an
 * error, and a success where the findings are warnings alone.
 */
async function check(
    { root }: AppDirectories,
    { positionals }: Given,
): Promise<number> {
    const within = namedPaths(positionals)
    const found: Diagnosis[] = []
    for (const diagnosis of [
        ...(await checkApp(root)),
        // 38.196 — the app's notes for an agent, beside its package.
        ...(await agentNoteFindings(packageDirectory(root))),
    ])
        if (
            within.length === 0 ||
            within.some(
                (directory) =>
                    diagnosis.path === directory ||
                    diagnosis.path.startsWith(`${directory}/`),
            )
        )
            found.push(diagnosis)
    const { errors, warnings } = printDiagnoses(found, console.log)
    console.log(
        `abide check: ${errors} error${errors === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'}`,
    )
    return errors > 0 ? 1 : 0
}

/** The paths a command's `[path…]` names, each as the real path a finding is filed under. */
function namedPaths(positionals: string[]): string[] {
    const named: string[] = []
    for (const directory of positionals.slice(1))
        named.push(realOrAsGiven(resolve(directory)))
    return named
}

/**
 * `abide format`: formats every `.abide` `within` names — a file named, every one under a directory
 * named, or the app where none are — and fails where any file was left as written. 38.125, 38.128.
 *
 * `--check` writes nothing, and fails where a file would change. 38.129.
 *
 * NAMED DIRECTORIES NEED NO APP, unlike `check`'s: a formatter reads one file at a time, so a
 * monorepo formats every app under it in one run.
 */
async function format(within: string[], { values }: Given): Promise<number> {
    const paths: string[] = []
    for (const named of within) {
        // a path that names nothing is a directory holding no `.abide`, as `namesUnder` reads it
        const stat = await Bun.file(named)
            .stat()
            .catch(() => undefined)
        if (stat?.isFile() === true) {
            paths.push(named)
            continue
        }
        for (const name of namesUnder(named, '**/*.abide'))
            if (!name.split('/').some(skipped)) paths.push(`${named}/${name}`)
    }
    let changed = 0
    let errors = 0
    // A file's pieces are formatted in parallel already, so files are taken a few at a time.
    let next = 0
    const take = async (): Promise<void> => {
        while (next < paths.length) {
            const path = paths[next] as string
            next += 1
            const text = await Bun.file(path).text()
            const formatted = await formatAbide(path, text)
            errors += printDiagnoses(formatted.findings, console.log).errors
            if (formatted.text === text) continue
            changed += 1
            if (values.check)
                console.log(
                    `${relative(process.cwd(), path)} - needs formatting`,
                )
            else await Bun.write(path, formatted.text)
        }
    }
    await Promise.all(Array.from({ length: FILES_AT_ONCE }, take))
    const files = `${changed} file${changed === 1 ? '' : 's'}`
    console.log(
        `abide format: ${values.check ? `${files} to format` : `${files} formatted`} of ${paths.length}, ${errors} error${errors === 1 ? '' : 's'}`,
    )
    return errors > 0 || (values.check && changed > 0) ? 1 : 0
}

/**
 * `abide lsp`: the language server over stdio.
 *
 * 38.11 — the language server, for as long as the editor holds stdin open. Nothing is printed: stdout
 * is the protocol.
 *
 * Not `inApp`: an editor starts it wherever its workspace is, and each document finds its own app.
 */
async function lsp({ values }: Given): Promise<number> {
    const root = values.root === undefined ? undefined : resolve(values.root)
    await serveLanguage(root, Bun.stdin.stream(), (bytes) => {
        process.stdout.write(bytes)
    })
    return 0
}

/**
 * `abide dev`: serves the app and rebuilds it as it changes.
 *
 * 38.4 — the project, watched, with the app kept up. Hands back no exit code for `start`'s
 * reason: the process IS the server.
 *
 * 36.3 — `dev`, `build` and `start` each name the environment where the process was started with
 * none, and leave one it was started with exactly as given.
 */
async function dev(
    { root }: AppDirectories,
    { values: { port, hostname } }: Given,
): Promise<undefined> {
    process.env.NODE_ENV ??= 'development'
    const server = await serveDev({
        root,
        port: port === undefined ? undefined : Number(port),
        hostname,
    })
    console.log(banner('abide', 'dev', packageUnder(root), server, hostname))
    return undefined
}

// 38.139 — a build that stops on a refusal says what it refused, as `abide check` does, and fails.
const code = await runCommands(DISK, Bun.argv.slice(2)).catch(
    (thrown: unknown) => {
        if (!(thrown instanceof BuildRefusal)) throw thrown
        console.error(thrown.message)
        return 1
    },
)
if (code !== undefined) process.exit(code)
