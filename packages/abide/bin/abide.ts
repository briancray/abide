#!/usr/bin/env bun
// The `abide` CLI: `commands.ts`'s list over the app on disk, and the commands that need the source
// and the compiler, which a compiled app's executable does not hold.

import { lstat, mkdir, rm } from 'node:fs/promises' // bun exposes no symlink stat, directory creation or recursive directory removal of its own
import { dirname, relative, resolve } from 'node:path' // bun exposes no path helpers of its own

import { agentNoteFindings } from '#compiler/agentNotes.ts'
import { appFiles } from '#compiler/appFiles.ts'
import { appMap, mapText } from '#compiler/appMap.ts'
import { BuildRefusal } from '#compiler/BuildRefusal.ts'
import { checkApp } from '#compiler/checkApp.ts'
import {
    type AppChecker,
    type CompiledApp,
    openChecker,
} from '#compiler/compileApp.ts'
import { compiledEntry, EXECUTABLE_TARGET } from '#compiler/compiledEntry.ts'
import {
    type Diagnosis,
    Diagnostics,
    printDiagnoses,
} from '#compiler/Diagnostics.ts'
import { formatAbide } from '#compiler/formatAbide.ts'
import { scaffold } from '#compiler/scaffold.ts'
import { serveContentMapper } from '#compiler/serveContentMapper.ts'
import { serveLanguage } from '#compiler/serveLanguage.ts'
import { writeBuild } from '#compiler/writeBuild.ts'
import {
    abideModules,
    type Compilation,
    serverMapsOf,
    workerFilesOf,
    workerFilesPlugin,
} from '#server/abideModules.ts'
import { buildFiles, builtFiles } from '#server/appBuild.ts'
import { appBundlePath } from '#server/appBundlePath.ts'
import { banner } from '#server/banner.ts'
import { buildDirectory } from '#server/buildDirectory.ts'
import {
    buildsOf,
    defaultBuild,
    isSplit,
    platformsOf,
} from '#server/buildsOf.ts'
import { type Given, type Host, runCommands } from '#server/commands.ts'
import { ownName, packageUnder, publicUrl, shownName } from '#server/config.ts'
import {
    appOnDisk,
    appRoot,
    enteredBuild,
    noAppHere,
} from '#server/createApp.ts'
import { DevLibraries, hasBundledLibraries } from '#server/DevLibraries.ts'
import { envNamed } from '#server/envNamed.ts'
import { executableName } from '#server/executableName.ts'
import { executableTargets } from '#server/executableTargets.ts'
import { bundleIdentifier, infoPlist, plistOf } from '#server/infoPlist.ts'
import { isDirectory } from '#server/isDirectory.ts'
import { launchDocument } from '#server/launchAnswer.ts'
import { launcherIcon } from '#server/launcherIcon.ts'
import { LOOPBACK } from '#server/LOOPBACK.ts'
import { mergedPlist, plistValue } from '#server/mergedPlist.ts'
import { notarizedApp } from '#server/notarizedApp.ts'
import {
    buildOnDeviceHelper,
    ON_DEVICE_HELPER,
    usesOnDevice,
} from '#server/onDeviceHelper.ts'
import { packageDirectory } from '#server/packageDirectory.ts'
import { filesBelow } from '#server/placement.ts'
import { ran } from '#server/ran.ts'
import { realOrAsGiven } from '#server/realOrAsGiven.ts'
import { RESERVED_PLIST_KEYS } from '#server/RESERVED_PLIST_KEYS.ts'
import { runtimeRefusal } from '#server/runtimeRefusal.ts'
import { RUST_CRATE_DIRECTORY, RUST_LIBRARY_FILE } from '#server/RUST_CRATE.ts'
import { rustLibrary } from '#server/rustLibrary.ts'
import { sendRelease } from '#server/sendRelease.ts'
import { serveDev } from '#server/serveDev.ts'
import {
    launchInSimulator,
    shellApp,
    type ShellPlatform,
    shellSimulator,
} from '#server/shellApp.ts'
import { swiftLibraries } from '#server/swiftLibraries.ts'
import { UNVERSIONED } from '#server/UNVERSIONED.ts'
import {
    publishExecutable,
    publishUpdate,
    type UpdateFeed,
    updateKey,
} from '#server/updateFeed.ts'
import { WEBVIEW2_LOADER } from '#server/WEBVIEW2_LOADER.ts'
import { webView2Loader } from '#server/webView2Loader.ts'
import { workerBundles } from '#server/workerBundles.ts'
import { RELEASES_ADDRESS } from '#shared/ADDRESSES.ts'
import {
    type Build,
    buildFlagged,
    isBuild,
    isNativeBuild,
    NATIVE_SYSTEMS,
    type NativeBuild,
    nativeFeedTarget,
    type Platform,
    PLATFORM_FACTS,
    PLATFORMS,
    windowed,
} from '#shared/BUILDS.ts'
import { messageOf } from '#shared/messageOf.ts'
import {
    ENTITLEMENTS_PLIST,
    ICON_ADDRESSES,
    INFO_PLIST,
    launcherFile,
    MACOS_BUNDLE_DIRECTORY,
} from '#shared/NATIVE_FILES.ts'

import abidePackage from '../package.json' with { type: 'json' }

// 38.123 — the bun this process runs on, held to abide's `engines.bun` before anything is built or
// booted. A compiled app carries the bun `abide build` ran on, which this held already.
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
        // 38.267 — the build named, or the one 42.23 names.
        const directories = directoriesOf(values)
        const handle = appOnDisk(
            directories,
            (root, out, made) => writeBuild({ root, out }, console.error, made),
            buildFlagged(values, defaultBuild(directories?.root)),
        )
        return RUNTIME_REFUSAL === undefined
            ? handle
            : { ...handle, boot: async () => RUNTIME_REFUSAL }
    },
    // 38.277 — the source tree remembers no running app: a command names one with `--url`, or boots
    // the build here.
    reach: undefined,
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
        lsp,
        'content-mapper': contentMapper,
    },
}

/**
 * A plugin that loads every stylesheet a server module imports as nothing — save the client
 * bundle's own under `client`, which the executable embeds as files to serve (`with { type:
 * 'file' }`), and which emptied would be served as no stylesheet at all.
 *
 * A STYLESHEET A SERVER MODULE IMPORTS IS THE CLIENT BUNDLE'S. The page's markup runs on both sides
 * and imports its stylesheet for the side that paints; the server's half has nothing to apply it to,
 * and bundling it anyway resolves every `url()` in it against a filesystem the executable will not
 * have.
 */
function serverStylesheets(client: string): Bun.BunPlugin {
    return {
        name: 'abide:server-stylesheets',
        setup(build) {
            build.onLoad({ filter: /\.css$/ }, (args) =>
                // Nothing answered, so bun loads the file as the import asked.
                args.path.startsWith(`${client}/`)
                    ? (undefined as never)
                    : { contents: '', loader: 'js' },
            )
        },
    }
}

/**
 * `abide build`: every build the app has, or the ones `--macos`, `--linux` and `--web` name, each as one
 * executable below `--out` — `dist` in the app's package where none is named. 38.10.
 *
 * 38.271 — the web build at `web/<name>`, the Linux one at `linux/<name>`, and the Mac one as
 * `macos/<Name>.app` with its update beside it in `macos/updates`, or under `--headless` as
 * `macos/<name>` with no window.
 */
async function build(
    { root }: AppDirectories,
    { values }: Given,
): Promise<number> {
    const named = platformsFlagged(values)
    const made: Platform[] = []
    for (const platform of named ?? platformsOf(root)) {
        const refusal = unmakeable(platform, values)
        if (refusal === undefined) made.push(platform)
        // 38.77, 38.272 — a platform named and not to be made here is refused; one the app has
        // where none is named is passed over, saying so (38.270).
        else if (named !== undefined) {
            console.error(`abide build: ${refusal}`)
            return 1
        } else console.warn(`abide build: passed over ${platform} — ${refusal}`)
    }
    const out = resolve(values.out ?? `${packageDirectory(root)}/dist`)
    // ONE CHECKER FOR EVERY BUILD MADE: spawning it is most of what a compile costs, and its layouts
    // are kept per build (`openChecker`), so the shared tree is typed by one process.
    const kept = made.some(isBuild) ? await openChecker(root) : undefined
    try {
        for (const platform of made) {
            const into = `${out}/${platform}`
            // A platform that is no build runs no server of its own: its app is a window onto the
            // build that serves it (38.316). A build is a window where it draws one, else executables.
            const code = !isBuild(platform)
                ? await shellBuild(root, platform as ShellPlatform, into)
                : windowed(platform, values.headless === true)
                  ? await nativeApp(
                        root,
                        platform as NativeBuild,
                        values,
                        into,
                        kept,
                    )
                  : await executables(root, platform, values, into, kept)
            if (code !== 0) return code
        }
        return 0
    } finally {
        await kept?.close()
    }
}

/**
 * Why `platform` is not to be made or served on this machine with these flags, or `undefined` where
 * it is: a native app is made on its own platform alone, and for it rather than a `--target`; a
 * shell app is made on macOS; and a native build's executable is for its own operating system.
 * `abide build` and `abide dev` both ask it. 38.77, 38.258, 38.272, 38.354.
 */
function unmakeable(
    platform: Platform,
    values: Given['values'],
): string | undefined {
    const app = PLATFORM_FACTS[platform].name
    const system =
        isBuild(platform) && isNativeBuild(platform)
            ? NATIVE_SYSTEMS[platform]
            : undefined
    const isWindowed = windowed(platform, values.headless === true)
    // The flags first: what they ask is refused on every machine, so it is said on every machine.
    if (isWindowed && values.target !== undefined)
        return `${app} is built for its own platform, so --target is the executables'; give --web, or --${platform} --headless.`
    if (system !== undefined)
        for (const target of values.target?.split(',') ?? [])
            if (!target.startsWith(`${system.target}-`))
                return `${app}'s executable is for ${system.target}, and --target names ${target}; give ${system.target}-x64 or ${system.target}-arm64. RULEBOOK 38.354.`
    if (!isWindowed) return undefined
    // 38.77 — a native app on its own platform, and a shell app on macOS.
    const own = system?.process ?? 'darwin'
    if (process.platform !== own)
        return system !== undefined
            ? `${app} is made on ${SYSTEM_NAMES[own]}, and this is ${SYSTEM_NAMES[process.platform] ?? process.platform}. \`--${platform} --headless\` makes its executable, with no window, for any platform. RULEBOOK 38.77.`
            : `${app} is made on macOS, and this is ${SYSTEM_NAMES[process.platform] ?? process.platform}. \`--web\` makes the web build for any platform. RULEBOOK 38.77.`
    return undefined
}

/** An operating system as `process.platform` names it, as a person does. */
const SYSTEM_NAMES: Record<string, string> = {
    darwin: 'macOS',
    linux: 'Linux',
    win32: 'Windows',
}

/**
 * The platforms `--web`, `--macos`, `--linux`, `--visionos` and `--ios` name, the web one first, or `undefined` where
 * none is named and a command takes every one the app has. 38.270, 38.275.
 */
function platformsFlagged(values: Given['values']): Platform[] | undefined {
    const named = PLATFORMS.filter(
        (platform) => (values as Record<string, unknown>)[platform] === true,
    )
    return named.length === 0 ? undefined : named
}

/**
 * 38.316, 38.318, 38.319 — the shell app of `platform`, in `directory`: a window on `ABIDE_URL` as the
 * web build configures it, signed for the device where an identity and a provisioning profile are
 * named, else built for the Simulator.
 */
async function shellBuild(
    root: string,
    platform: ShellPlatform,
    directory: string,
): Promise<number> {
    // the build serving the window, whose `ABIDE_URL` it opens
    const served = PLATFORM_FACTS[platform].servedBy
    await enteredBuild(root, buildDirectory(root), undefined, served)
    const address = publicUrl()
    if (address === undefined) {
        console.error(
            `abide build --${platform}: ${PLATFORM_FACTS[platform].name} opens ABIDE_URL, and the app configures none. Set it in the environment or an onConfig default. RULEBOOK 38.318.`,
        )
        return 1
    }
    const identity = packageUnder(root)
    const signer = envNamed('ABIDE_SIGN_IDENTITY')
    const profile = envNamed('ABIDE_PROVISIONING_PROFILE')
    const device = signer !== undefined && profile !== undefined
    const built = await shellApp({
        platform,
        root,
        directory,
        executable: executableName(identity.name),
        name: shownName(),
        identity,
        address,
        inspectable: false,
        icon: servedIcon(root, served),
        signer: device ? { identity: signer, profile } : undefined,
    })
    if (built instanceof Error) {
        console.error(`abide build --${platform}: ${built.message}`)
        return 1
    }
    console.log(
        `abide build --${platform}: ${built}, for ${device ? 'the device' : 'the Simulator'}, opening ${address}`,
    )
    return 0
}

/**
 * 38.336 — the app's own PNG the build serving a shell app answers at `/icon.png`, where it has one,
 * found in the tree: a shell app is made without building that one.
 */
function servedIcon(root: string, served: Build): string | undefined {
    const { published } = appFiles(root, new Diagnostics(root, true), served)
    for (const [path, address] of published)
        if (address === ICON_ADDRESSES.png) return `${root}/${path}`
    return undefined
}

/**
 * One executable per target platform of the `made` build, with all of it inside, named after the
 * app in `directory` (38.46, 38.47).
 */
async function executables(
    root: string,
    made: Build,
    values: Given['values'],
    directory: string,
    kept: AppChecker | undefined,
): Promise<number> {
    // 38.323 — the Mac build's libraries load from a `.app`'s Frameworks alone.
    if (made === 'macos' && (await hasBundledLibraries(root))) {
        console.error(
            `abide build --macos --headless: the app has libraries under src/${MACOS_BUNDLE_DIRECTORY}, which load only from the .app's Contents/Frameworks, and an executable has none. Build the .app with abide build --macos. RULEBOOK 38.323.`,
        )
        return 1
    }
    // 38.363 — the web build is what the others update from, and has no update of its own.
    const updates = made === 'linux' || made === 'macos'
    // 38.146 — read before the build, so a mistyped path costs nothing.
    const notes = updates ? await updateNotes(values) : null
    if (notes === undefined) return 1
    const platforms = executableTargets(made, values.target)
    // 38.313, 38.314 — the crate for every platform before anything is written, so a target that is
    // not installed costs nothing. The build below makes this machine's, which a `.rs` import is
    // typed and loaded by.
    const libraries: (string | undefined)[] = []
    try {
        for (const platform of platforms)
            libraries.push(await rustLibrary(root, platform))
    } catch (thrown) {
        console.error(`abide build: ${messageOf(thrown)}`)
        return 1
    }
    const identity = packageUnder(root)
    const key = updates
        ? await updateKey(executableName(identity.name))
        : undefined
    const written = await writtenEntry(
        root,
        made,
        undefined,
        kept,
        key?.publicKey,
    )
    if (written === undefined) {
        console.error(`abide build: nothing under ${root} to build.`)
        return 1
    }
    // Bun names a Windows executable `.exe`, so it is named so here, where it is printed.
    const named = `${directory}/${executableName(identity.name)}`
    const extension = made === 'windows' ? '.exe' : ''
    // The same bundles for every `--target`, so built once.
    const bundled = await bundledWorkers(root, written)
    for (const [index, platform] of platforms.entries()) {
        const outfile = `${platforms.length === 1 ? named : `${named}-${platform}`}${extension}`
        await compileExecutable(
            root,
            written,
            bundled,
            platform,
            outfile,
            libraries[index],
        )
        console.log(`abide build: ${outfile}`)
        if (key === undefined) continue
        const target = targetOf(platform)
        const into = `${directory}/updates/${target}`
        const feed = await publishExecutable(
            outfile,
            into,
            {
                version: identity.version ?? UNVERSIONED,
                required: values.required === true,
                notes,
                target,
            },
            key.privateKey,
        )
        console.log(`abide build: ${into} — ${feed.file} and latest.json`)
        if (values.publish !== true) continue
        // 38.289 — `ABIDE_URL` as the app configures it.
        await enteredBuild(root, buildDirectory(root), undefined, made)
        if (!(await releaseSent(made, into, feed, key.publicKey))) return 1
    }
    if (key !== undefined) {
        if (values.publish === true && identity.version === undefined)
            warnUnversioned(made)
        sayKeyMade(made, key.made)
    }
    return 0
}

/**
 * A native build as a native app for this platform around its executable, in `directory`, and
 * its update beside it.
 *
 * 38.10, 38.70 — the executable, started from `runNative`: inside a `.app` named after the app on
 * the Mac (38.78), and in a directory named so on Linux (38.370) and Windows (38.371).
 */
async function nativeApp(
    root: string,
    made: NativeBuild,
    values: Given['values'],
    directory: string,
    kept: AppChecker | undefined,
): Promise<number> {
    const command = `abide build --${made}`
    const identity = packageUnder(root)
    const executable = executableName(identity.name)
    const signer = envNamed('ABIDE_SIGN_IDENTITY')
    // 38.239 — Apple's notary service, which only a Mac's app has.
    const notary =
        made === 'macos' ? envNamed('ABIDE_NOTARY_PROFILE') : undefined
    // 38.289 — nothing signed is nothing to send.
    if (values.unsigned === true && values.publish === true) {
        console.error(
            `${command}: --publish sends the signed update, and --unsigned writes none. Drop one of the two.`,
        )
        return 1
    }
    // 38.240, 38.244 — refused before the build: neither can happen once it is written.
    if (values.unsigned === true) {
        const named =
            signer !== undefined
                ? 'ABIDE_SIGN_IDENTITY'
                : notary !== undefined
                  ? 'ABIDE_NOTARY_PROFILE'
                  : undefined
        if (named !== undefined) {
            console.error(
                `${command}: --unsigned writes the .app for a signer of your own, and ${named} names what abide would sign or notarize it with. Unset one of the two.`,
            )
            return 1
        }
    } else if (notary !== undefined && signer === undefined) {
        console.error(
            `${command}: ABIDE_NOTARY_PROFILE names ${notary}, and the notary service takes no app signed ad hoc. Set ABIDE_SIGN_IDENTITY to a Developer ID Application identity.`,
        )
        return 1
    }
    // 38.146 — read before the build, so a mistyped path costs nothing.
    const notes = await updateNotes(values)
    if (notes === undefined) return 1
    // 38.234, 38.245 — the Swift package is built before the app, whose `.swift` imports are the
    // modules its build writes; its libraries wait beside the build for the bundle.
    const staged = `${buildDirectory(root)}/swift/libraries`
    await rm(staged, { recursive: true, force: true })
    let libraries: string[]
    // 38.306, 38.313 — the crate, for this machine, embedded in the executable as the web build's is.
    let rust: string | undefined
    try {
        // Two toolchains, neither waiting on the other.
        ;[libraries, rust] = await Promise.all([
            made === 'macos' ? macLibraries(root, staged) : [],
            rustLibrary(root),
        ])
    } catch (thrown) {
        console.error(`${command}: ${messageOf(thrown)}`)
        return 1
    }
    // 38.147 — the key is the build's: its public half is built into the executable.
    const key = await updateKey(executable)
    let name = executable
    const launcher = launcherFile(made)
    const entry = await writtenEntry(
        root,
        made,
        async (app) => {
            const [art, shown] = await Promise.all([
                launcherIcon(
                    buildFiles(buildDirectory(root), made).published,
                    made,
                    buildDirectory(root),
                ),
                nativeName(root, made),
            ])
            name = shown
            return {
                name,
                // 38.82 — the page, where it paints.
                launch: app.launcherPaints ? `${root}/${launcher}` : undefined,
                document: launchDocument(app.files[launcher]),
                icon: art?.icon,
                accent: art?.accent,
                publicKey: key.publicKey,
            }
        },
        kept,
    )
    if (entry === undefined) {
        console.error(`${command}: nothing under ${root} to build.`)
        return 1
    }
    // 38.381 — only the executable reads its own update, so this build would carry one never read.
    if (made === 'linux' && entry.compilation.filesUpdate) {
        console.error(
            `${command}: the app files allowUpdate, which only the executable abide build --linux --headless makes reads, and this is the Linux native app. Build it with --headless. RULEBOOK 38.381.`,
        )
        return 1
    }
    const packaged: PackagedApp = {
        root,
        values,
        directory,
        name,
        executable,
        identity,
        entry,
        rust,
        signer,
        notary,
        staged,
        libraries,
    }
    const out =
        made === 'macos'
            ? await macBundle(packaged)
            : await nativeDirectory(made, packaged)
    if (typeof out === 'number') return out
    // 38.146, 38.372 — archived AFTER signing, so the update is the build this command just wrote:
    // the Mac's `.app` at the releases' root, a Linux or Windows app's below its target's `app`.
    const target = nativeFeedTarget(made)
    const updates =
        target === undefined
            ? `${dirname(out)}/updates`
            : `${dirname(out)}/updates/${target}`
    const feed = await publishUpdate(
        out,
        updates,
        {
            version: identity.version ?? UNVERSIONED,
            required: values.required === true,
            notes,
            target,
        },
        key.privateKey,
    )
    console.log(`${command}: ${out}`)
    console.log(
        `${command}: ${updates} — ${feed.file} and latest.json, for the address onLauncher's update names`,
    )
    // 38.289 — `ABIDE_URL` as the app configures it, read once `nativeName` entered the build.
    if (
        values.publish === true &&
        !(await releaseSent(made, updates, feed, key.publicKey))
    )
        return 1
    if (identity.version === undefined) warnUnversioned(made)
    // 38.219.
    if (made === 'macos' && signer === undefined)
        console.warn(
            `${command}: signed ad hoc, so macOS asks again after each update for what the person granted the app before (Desktop, Documents, Downloads). Set ABIDE_SIGN_IDENTITY to a code signing identity in this Mac's keychain — \`security find-identity -v -p codesigning\` lists them — and use the same one on every Mac that builds the app.`,
        )
    sayKeyMade(made, key.made)
    return 0
}

/**
 * The files a Mac app carries in its `Contents/Frameworks` beside the author's own, written to `into`:
 * the Swift package's libraries (38.234), and the program `agent.onDevice` runs, where the app asks
 * for one (44.149).
 */
async function macLibraries(root: string, into: string): Promise<string[]> {
    const libraries = await swiftLibraries(root, into)
    if (process.arch !== 'arm64' || !(await usesOnDevice(root)))
        return libraries
    await buildOnDeviceHelper(`${into}/${ON_DEVICE_HELPER}`)
    return [...libraries, ON_DEVICE_HELPER]
}

/** What a native app is written from, once its executable's entry is. */
type PackagedApp = {
    root: string
    values: Given['values']
    directory: string
    /** 38.87 — the name it shows. */
    name: string
    executable: string
    identity: ReturnType<typeof packageUnder>
    entry: { entry: string; compilation: Compilation }
    /** 38.306 — the crate's library, embedded in the executable. */
    rust: string | undefined
    /** `ABIDE_SIGN_IDENTITY`, where it names one. */
    signer: string | undefined
    /** 38.239 — `ABIDE_NOTARY_PROFILE`, a Mac app's alone. */
    notary: string | undefined
    /** 38.234 — where the Swift libraries a Mac app carries wait, and their names. */
    staged: string
    libraries: string[]
}

/**
 * 38.78 — the Mac build's `.app`, named as the app shows itself, signed inside out; its path, or
 * the exit code where it was refused.
 */
async function macBundle({
    root,
    values,
    directory,
    name,
    executable,
    identity,
    entry,
    rust,
    signer,
    notary,
    staged,
    libraries,
}: PackagedApp): Promise<string | number> {
    // 38.78 — named as the app shows itself, with the one character a file name cannot hold.
    const out = appBundlePath(directory, name)
    // Written from nothing: rewriting below `Contents` leaves the `.app` its first build's date, which
    // `ditto` carries to every installed copy, and leaves in it what the app no longer has.
    await rm(out, { recursive: true, force: true })
    // 38.225-38.231 — what the author supplies is checked before the executable is compiled.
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
        console.error(`abide build --macos: ${refusal}`)
        return 1
    }
    await compileExecutable(
        root,
        entry,
        await bundledWorkers(root, entry),
        undefined,
        `${out}/Contents/MacOS/${executable}`,
        rust,
    )
    // 38.243 — the .app as it would be signed, and the entitlements it would be signed with beside
    // it, for a signer of the author's own; no update, since 38.146 zips the build that is signed.
    if (values.unsigned === true) {
        console.log(`abide build --macos: ${out}, unsigned`)
        console.log(
            `abide build --macos: ${entitlements} — the entitlements to sign it with, nested code first (38.233)`,
        )
        return 0
    }
    // SIGNED WHOLE: the executable bun wrote is signed on its own, and a bundle around a signed
    // executable that is not itself signed is one Gatekeeper reads as damaged. 38.218 — an ad hoc
    // signature's designated requirement is its cdhash, so a privacy grant holds for one build; an
    // identity's is the bundle id and the certificate, which every build after carries. 38.228 —
    // the bundle's signature is its executable's, so the entitlements given here are the process's.
    // 38.233 — INSIDE OUT: `codesign` refuses a bundle holding code that is not signed, and signing a
    // nested bundle re-signs what it holds, so the deepest is signed first. 38.242 — the notary
    // service takes no signature without a secure timestamp, and an ad hoc one has nothing to stamp.
    const signing = ['--force', '--options', 'runtime', '--sign', signer ?? '-']
    if (signer !== undefined) signing.push('--timestamp')
    let signed = true
    for (const nested of await nestedCode(`${out}/Contents`, executable))
        if (
            !(signed = await spawnedTool('abide build --macos', 'codesign', [
                ...signing,
                nested,
            ]))
        )
            break
    if (signed)
        signed = await spawnedTool('abide build --macos', 'codesign', [
            ...signing,
            '--entitlements',
            entitlements,
            out,
        ])
    await rm(entitlements, { force: true })
    if (!signed) return 1
    // 38.239 — stapled before the zip, so the update carries the ticket a Mac offline checks.
    if (notary !== undefined) {
        const refused = await notarizedApp(out, notary)
        if (refused !== undefined) {
            console.error(`abide build --macos: ${refused}`)
            return 1
        }
    }
    return out
}

/**
 * 38.370, 38.371 — the Linux or Windows build's native app: a directory named as the app shows
 * itself, holding its executable and its icon, with a desktop entry on Linux, and WebView2's loader
 * and an Authenticode signature on Windows (38.380); its path, or the exit code where it was refused.
 */
async function nativeDirectory(
    made: 'linux' | 'windows',
    {
        root,
        values,
        directory,
        name,
        executable,
        identity,
        entry,
        rust,
        signer,
    }: PackagedApp,
): Promise<string | number> {
    const command = `abide build --${made}`
    // A name holds no character a file name on the platform cannot.
    const out = `${directory}/${name.replaceAll(/[<>:"/\\|?*]/g, '-')}`
    await rm(out, { recursive: true, force: true })
    await mkdir(out, { recursive: true })
    const source = await publishedIcon(root, made)
    const program = made === 'windows' ? `${executable}.exe` : executable
    let windowsIcon: string | undefined
    if (made === 'windows' && source !== undefined) {
        windowsIcon = `${buildDirectory(root)}/icon.ico`
        await Bun.write(
            windowsIcon,
            await iconFile(await Bun.file(source).bytes()),
        )
    }
    await compileExecutable(
        root,
        entry,
        await bundledWorkers(root, entry),
        undefined,
        `${out}/${program}`,
        rust,
        made === 'windows'
            ? {
                  hideConsole: true,
                  ...(windowsIcon === undefined ? {} : { icon: windowsIcon }),
                  title: name,
                  version: windowsVersion(identity.version ?? UNVERSIONED),
                  description: name,
              }
            : undefined,
    )
    if (made === 'windows')
        await Bun.write(
            `${out}/${WEBVIEW2_LOADER}`,
            Bun.file(await webView2Loader()),
        )
    else {
        if (source !== undefined)
            await Bun.write(`${out}/icon.png`, Bun.file(source))
        // The install script points Exec and Icon at where it puts the directory (38.378).
        await Bun.write(
            `${out}/${executable}.desktop`,
            `[Desktop Entry]\nType=Application\nName=${name}\nExec=${executable}\nIcon=icon\nTerminal=false\nCategories=Utility;\nStartupWMClass=${executable}\n`,
        )
    }
    // 38.243 — as it would be signed, for a signer of the author's own, and no update.
    if (values.unsigned === true) {
        console.log(`${command}: ${out}, unsigned`)
        return 0
    }
    if (made === 'linux') return out
    if (signer === undefined) {
        console.warn(
            `${command}: ${program} is unsigned, so SmartScreen warns whoever opens it first. Set ABIDE_SIGN_IDENTITY to the thumbprint of a code signing certificate in this machine's store. RULEBOOK 38.380.`,
        )
        return out
    }
    const signed = await spawnedTool(command, 'signtool', [
        'sign',
        '/sha1',
        signer,
        '/fd',
        'SHA256',
        '/tr',
        'http://timestamp.digicert.com',
        '/td',
        'SHA256',
        `${out}/${program}`,
    ])
    return signed ? out : 1
}

/** 38.371 — a version resource's four numbers, from the package's `major.minor.patch`. */
function windowsVersion(version: string): string {
    const numbers = version
        .split(/[.+-]/)
        .slice(0, 3)
        .map((part) => Number.parseInt(part, 10) || 0)
    while (numbers.length < 4) numbers.push(0)
    return numbers.join('.')
}

/**
 * 38.371 — an `.ico` holding `png` drawn at each size Windows shows an icon at, each kept as a PNG,
 * which an icon file has held since Windows Vista.
 */
async function iconFile(png: Uint8Array): Promise<Uint8Array> {
    const sizes = [16, 24, 32, 48, 64, 256]
    const drawn: Uint8Array[] = []
    for (const size of sizes)
        drawn.push(await new Bun.Image(png).resize(size, size).png().bytes())
    const header = 6 + 16 * sizes.length
    let length = header
    for (const image of drawn) length += image.length
    const file = new Uint8Array(length)
    const fields = new DataView(file.buffer)
    fields.setUint16(2, 1, true)
    fields.setUint16(4, sizes.length, true)
    let offset = header
    for (const [index, image] of drawn.entries()) {
        const size = sizes[index] as number
        const at = 6 + 16 * index
        // A size of 256 is written as 0, the one a byte cannot hold.
        file[at] = size % 256
        file[at + 1] = size % 256
        fields.setUint16(at + 4, 1, true)
        fields.setUint16(at + 6, 32, true)
        fields.setUint32(at + 8, image.length, true)
        fields.setUint32(at + 12, offset, true)
        file.set(image, offset)
        offset += image.length
    }
    return file
}

/** The target an executable compiled for `platform` is: this machine's where none is named. 38.363. */
function targetOf(platform: string | undefined): string {
    return platform ?? `${process.platform}-${process.arch}`
}

/** The text `--notes` names, `null` where it names none, or `undefined` once a missing file is said. */
async function updateNotes(
    values: Given['values'],
): Promise<string | null | undefined> {
    if (values.notes === undefined) return null
    const path = resolve(values.notes)
    const file = Bun.file(path)
    if (await file.exists()) return (await file.text()).trim()
    console.error(
        `abide build: --notes names ${path}, and there is no such file.`,
    )
    return undefined
}

/** 38.289 — the update in `updates` sent to `ABIDE_URL`; answers whether it is kept there, saying which. */
async function releaseSent(
    made: Build,
    updates: string,
    feed: UpdateFeed,
    publicKey: string,
): Promise<boolean> {
    const appUrl = publicUrl()
    const refused = await sendRelease(appUrl, updates, feed)
    if (refused !== undefined) {
        console.error(`abide build --${made}: ${refused}`)
        // 38.322 — what the web build's ABIDE_UPDATE_PUBLIC_KEY has to name for it to keep this build.
        console.error(
            `abide build --${made}: the web build keeps a release signed by the key its ABIDE_UPDATE_PUBLIC_KEY names; this build's is ${publicKey}`,
        )
        return false
    }
    console.log(
        `abide build --${made}: sent ${feed.version}${feed.target === undefined ? '' : ` for ${feed.target}`} to ${appUrl}${RELEASES_ADDRESS}`,
    )
    return true
}

function warnUnversioned(made: Build): void {
    console.warn(
        `abide build --${made}: package.json names no version, so the update reads 0.0.0, and no copy of the app installs it over its own. Set one, and raise it for each update.`,
    )
}

/** 38.147 — says where the key was made, where this build made it. */
function sayKeyMade(made: Build, path: string | undefined): void {
    if (path !== undefined)
        console.log(
            `abide build --${made}: made the key this app's updates are signed with, at ${path}. Keep a copy: every copy of the app installed trusts it and no other. To build the app anywhere else, set ABIDE_UPDATE_KEY to what it holds.`,
        )
}

/**
 * 38.87 — the name the native app shows, read from the configuration the app's own server blocks
 * file, as the launcher would read it at launch: the build is entered once here, as `abide openapi`
 * enters it, since the bundle's name is fixed before the app ever runs.
 */
async function nativeName(root: string, made: NativeBuild): Promise<string> {
    await enteredBuild(root, buildDirectory(root), undefined, made)
    return shownName()
}

/**
 * Builds the app and writes the entry an executable starts from; `undefined` where there is no app.
 *
 * `native` is the native app's, read once the build it reads from exists; `kept` is the checker
 * `build` holds across its builds.
 */
async function writtenEntry(
    root: string,
    made: Build,
    native:
        | ((
              app: CompiledApp,
          ) => Promise<Parameters<typeof compiledEntry>[0]['native']>)
        | undefined,
    kept?: AppChecker,
    updateKey?: string,
): Promise<{ entry: string; compilation: CompiledApp } | undefined> {
    const out = buildDirectory(root)
    const app = await writeBuild({ root, out }, console.log, made, kept)
    if (app === undefined) return undefined
    const entry = `${buildFiles(out, made).directory}/compiled.ts`
    await Bun.write(
        entry,
        compiledEntry({
            native: await native?.(app),
            updateKey,
            root,
            sourceMaps: serverMapsOf(app, root),
            package: packageUnder(root),
            build: made,
            split: isSplit(root),
            ...(await builtFiles(out, made)),
        }),
    )
    return { entry, compilation: app }
}

/** The plugins an executable of `written` is built with, and its worker files bundled. */
async function bundledWorkers(
    root: string,
    written: { entry: string; compilation: Compilation },
) {
    const out = dirname(written.entry)
    // 34.16 — every `.abide` the app imports, as the unbundled build serves it.
    const plugins = [
        serverStylesheets(`${out}/client`),
        abideModules(root, written.compilation),
    ]
    // 55.1 — EVERY WORKER FILE, BUILT FIRST AND EMBEDDED AS AN ENTRY OF ITS OWN, at its path below
    // the build's root: the directory the executable's entry is written to, which the executable
    // holds its entry at.
    const workers = workerFilesOf(root, written.compilation)
    const threads = await workerBundles(root, [...workers.keys()], {
        target: 'bun',
        format: 'esm',
        plugins,
        sourcemap: 'inline',
        outdir: `${out}/workers`,
    })
    return { plugins, workers, threads }
}

/**
 * One executable from `written`'s entry, for `platform` or this one, written to `outfile`, with the
 * Rust library `library` names embedded in it where there is one.
 */
async function compileExecutable(
    root: string,
    written: { entry: string; compilation: Compilation },
    { plugins, workers, threads }: Awaited<ReturnType<typeof bundledWorkers>>,
    platform: string | undefined,
    outfile: string,
    library: string | undefined,
    // 38.371 — the Windows executable's icon, version resource, and no console of its own.
    windows?: {
        hideConsole: boolean
        icon?: string
        title: string
        version: string
        description: string
    },
): Promise<void> {
    const out = dirname(written.entry)
    // 38.306 — THE CRATE'S LIBRARY, EMBEDDED as a file of its own beside the entry, where `rustCall`
    // finds it by name below the executable's root.
    const embedded = `${out}/${RUST_LIBRARY_FILE}`
    await rm(embedded, { force: true })
    if (library !== undefined) await Bun.write(embedded, Bun.file(library))
    const compiled = await Bun.build({
        entrypoints: [
            written.entry,
            ...threads.outputs.map((output) => output.path),
            ...(library === undefined ? [] : [embedded]),
        ],
        root: out,
        target: 'bun',
        define: {
            [EXECUTABLE_TARGET]: JSON.stringify(targetOf(platform)),
        },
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
            // `abide` reads it — configuration is the environment's (27.8) — named, because
            // bun's default for it is not the same in every compile mode.
            autoloadBunfig: false,
            autoloadDotenv: true,
            // 38.349 — bun's own command-line tools left out: nothing the executable runs is bun
            // the program, and they were 68 MB of a 148 MB starter.
            trim: true,
            // 38.181 — bun's fetch trusts only its own roots unless started with this, and an app
            // opened from the Finder has no `NODE_EXTRA_CA_CERTS` to stand in for it.
            execArgv: ['--use-system-ca'],
            ...(windows === undefined ? {} : { windows }),
        },
    })
    // ONE FILE: bun writes the embedded map out beside the executable as well, whatever the
    // `sourcemap` mode, and nothing reads that copy.
    for (const output of compiled.outputs)
        if (output.kind === 'sourcemap') await rm(output.path, { force: true })
}

/**
 * Writes the bundle's icon from the public files the build copied, and answers whether there was one.
 *
 * 38.79 — the file at `/icon.icns` as it is, or the one at `/icon.png` drawn at every size an
 * `.icns` holds.
 */
async function writeIcon(root: string, resources: string): Promise<boolean> {
    const source = await publishedIcon(root, 'macos')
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
                spawnedTool('abide build --macos', 'sips', [
                    '-z',
                    String(size * scale),
                    String(size * scale),
                    source,
                    '--out',
                    `${iconset}/icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`,
                ]),
            )
    if (!(await Promise.all(drawn)).every(Boolean)) return false
    return await spawnedTool('abide build --macos', 'iconutil', [
        '-c',
        'icns',
        iconset,
        '-o',
        `${resources}/icon.icns`,
    ])
}

/**
 * 38.79 — the public file the app's icon is drawn from: on the Mac `/icon.icns`, else `/icon.png`;
 * elsewhere `/icon.png` (38.370, 38.371).
 */
async function publishedIcon(
    root: string,
    made: NativeBuild,
): Promise<string | undefined> {
    const { published } = buildFiles(buildDirectory(root), made)
    for (const address of made === 'macos'
        ? [ICON_ADDRESSES.icns, ICON_ADDRESSES.png]
        : [ICON_ADDRESSES.png])
        if (await Bun.file(`${published}${address}`).exists())
            return `${published}${address}`
    return undefined
}

/** Runs one of the platform's own tools for `command`, warning with what it wrote where it fails; answers whether it ran. */
async function spawnedTool(
    command: string,
    tool: string,
    args: string[],
): Promise<boolean> {
    return ran([tool, ...args]).then(
        () => true,
        (thrown: Error) => {
            console.warn(`${command}: ${thrown.message}`)
            return false
        },
    )
}

/**
 * 38.232, 38.234 — copies `src/macos/lib/Contents/` into the bundle as authored, symlinks included, and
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
    const authored = `${root}/${MACOS_BUNDLE_DIRECTORY}/Contents`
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
 * 38.233 — every Mach-O file under `contents` but the app's own executable, and every nested bundle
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

/**
 * 38.228 — what the hardened runtime takes away that the native app needs: the JIT, without which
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
 * 38.229-38.231 — copies the profile `ABIDE_PROVISIONING_PROFILE` names into the bundle, answering
 * the refusal where there is none to read or its application identifier does not take the bundle's.
 */
async function embeddedProfile(
    out: string,
    plistPath: string,
): Promise<string | undefined> {
    const named = envNamed('ABIDE_PROVISIONING_PROFILE')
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
        applicationIdentifier = await plistValue(
            decoded,
            'Entitlements.application-identifier',
        ).finally(() => rm(decoded, { force: true }))
    } catch {
        return `ABIDE_PROVISIONING_PROFILE names ${path}, which is no provisioning profile naming an application identifier.`
    }
    // TEAM.bundle.id, or TEAM.prefix.* where the profile takes every bundle id under a prefix.
    const allowed = applicationIdentifier.replace(/^[^.]+\./, '')
    const bundle = await plistValue(plistPath, 'CFBundleIdentifier')
    const takes = allowed.endsWith('*')
        ? bundle.startsWith(allowed.slice(0, -1))
        : bundle === allowed
    if (!takes)
        return `the provisioning profile ${path} is for ${allowed}, and the bundle identifier is ${bundle}.`
    await Bun.write(`${out}/Contents/embedded.provisionprofile`, Bun.file(path))
    return undefined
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
 * `abide --root packages/app/src` then finds it without being told twice.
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

/** `abide routes`: the map of the build 38.267 names, as text or with `--json` as one document. 38.108. */
async function routes(
    { root }: AppDirectories,
    { values }: Given,
): Promise<number> {
    const map = await appMap(root, buildFlagged(values, defaultBuild(root)))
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
    // 38.251, 38.312 — each `.swift` and `.rs` import is typed by what its package's build wrote, so
    // the packages are built first, and only where they moved since the last build of them.
    const built: Diagnosis[] = []
    for (const [manifest, build] of [
        [`${root}/${RUST_CRATE_DIRECTORY}/Cargo.toml`, () => rustLibrary(root)],
        [
            `${root}/${MACOS_BUNDLE_DIRECTORY}/Package.swift`,
            () => new DevLibraries(root).rebuild(),
        ],
    ] as const)
        try {
            await build()
        } catch (thrown) {
            built.push({
                path: manifest,
                line: 1,
                column: 1,
                code: 0,
                category: 'error',
                message: messageOf(thrown),
            })
        }
    for (const diagnosis of [
        ...built,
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
        // a path that names nothing is a directory holding no `.abide`, as `filesBelow` reads it
        const stat = await Bun.file(named)
            .stat()
            .catch(() => undefined)
        if (stat?.isFile() === true) {
            paths.push(named)
            continue
        }
        for (const name of filesBelow(named))
            if (name.endsWith('.abide')) paths.push(`${named}/${name}`)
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
 * `abide content-mapper`: TypeScript's content mapper for `.abide`, `.swift` and `.rs`, over stdio.
 *
 * 38.346 — run by TypeScript itself, which `@abide/abide`'s own `package.json` tells how to start it.
 * Nothing is printed: stdout is the protocol.
 */
async function contentMapper(): Promise<number> {
    await serveContentMapper(Bun.stdin.stream(), (bytes) => {
        process.stdout.write(bytes)
    })
    return 0
}

/**
 * `abide dev`: serves the app and rebuilds it as it changes, and with `--macos` opens the native
 * app's window on it (38.258).
 *
 * 38.4 — the project, watched, with the app kept up. Hands back no exit code for `start`'s
 * reason: the process IS the server.
 *
 * 36.3 — `dev`, `build` and `start` each name the environment where the process was started with
 * none, and leave one it was started with exactly as given.
 */
async function dev(
    { root }: AppDirectories,
    { values }: Given,
): Promise<number | undefined> {
    const { port, hostname, headless } = values
    // 38.320 — `--visionos` and `--ios` run each shell app in its Simulator on the build serving it,
    // served too.
    const named = platformsFlagged(values)
    const simulators: { platform: ShellPlatform; device: string }[] = []
    for (const platform of named ?? [])
        if (!isBuild(platform)) {
            const device = await shellSimulator(platform as ShellPlatform)
            if (device instanceof Error) {
                console.error(`abide dev --${platform}: ${device.message}`)
                return 1
            }
            simulators.push({ platform: platform as ShellPlatform, device })
        }
    // 38.275 — the builds named, else every one the app has, as `abide build` makes them; a shell
    // app's is the one serving it, served too.
    const builds = (named ?? buildsOf(root)).filter(isBuild)
    for (const { platform } of simulators) {
        const serving = PLATFORM_FACTS[platform].servedBy
        if (!builds.includes(serving)) builds.unshift(serving)
    }
    // 38.258 — a native build's window is its own platform's (38.77): one a flag names off it is
    // refused, and one none names is served there with no window.
    const windowless = new Set<Build>()
    for (const made of builds) {
        const refusal = unmakeable(made, values)
        if (refusal === undefined) continue
        if (
            named === undefined &&
            isNativeBuild(made) &&
            values.target === undefined
        ) {
            windowless.add(made)
            continue
        }
        console.error(`abide dev: ${refusal}`)
        return 1
    }
    process.env.NODE_ENV ??= 'development'
    // 38.275 — the web build first, on the port 38.63 and 38.64 give it, and each build after it on
    // the first free one above the last: each in a worker of its own, and the window on the native one alone.
    let above: number | undefined
    // 16.140 — the web build's origin, which each build served after it relays to.
    let web: string | undefined
    for (const made of builds) {
        const server = await serveDev({
            root,
            port: port === undefined ? undefined : Number(port),
            hostname,
            build: made,
            headless: headless === true || windowless.has(made),
            above,
            web,
        })
        above = server.port
        if (made === 'web') web = server.url.origin
        for (const { platform, device } of simulators) {
            if (PLATFORM_FACTS[platform].servedBy !== made) continue
            const identity = packageUnder(root)
            const executable = executableName(identity.name)
            const built = await shellApp({
                platform,
                root,
                directory: `${buildDirectory(root)}/${platform}`,
                executable,
                // 38.276 — the dev app's own name, as the Mac build's is
                name: ownName(executable, 'macos'),
                identity,
                address: `http://${LOOPBACK}:${server.port}`,
                inspectable: true,
                icon: servedIcon(root, made),
                signer: undefined,
            })
            if (built instanceof Error) {
                console.error(`abide dev --${platform}: ${built.message}`)
                return 1
            }
            const launched = await launchInSimulator(
                device,
                built,
                bundleIdentifier(executable),
            )
            if (launched instanceof Error) {
                console.error(`abide dev --${platform}: ${launched.message}`)
                return 1
            }
        }
        console.log(
            banner(
                'abide',
                builds.length === 1 && named === undefined
                    ? 'dev'
                    : `dev --${made}`,
                packageUnder(root),
                server,
                hostname,
            ),
        )
    }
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
