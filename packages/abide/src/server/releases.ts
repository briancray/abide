// 38.289-38.293 — THE NATIVE APP'S RELEASES, KEPT BY THE APP: `abide build --macos --publish` sends a
// build here, and the server keeps it under `APP_DATA_DIR` and answers the feed and the zip the native
// app updates from (38.142), and the script that installs it. WHO MAY SEND is an `onRelease` the app
// files, closed where it files none (38.321), and WHAT IS KEPT is a feed the key `APP_RELEASE_KEY` names
// signed (38.322) — the key the native app checks the same feed against (38.143), so a host that can
// write here still cannot hand an installed copy a build `abide build` did not sign. WHO MAY READ OR
// INSTALL is an `onInstall` the app files, open where it files none (38.331): a `curl … | sh` and an
// installed copy that never logged in read them today.
//
// THE ZIP FIRST, THEN THE FEED NAMING IT, so the feed never names a zip that is not there, and only
// forward: an installed copy takes only a newer version (38.142), so an older one would reach nobody.

import { readdir, rm } from 'node:fs/promises' // bun exposes no listing or removal of its own

import { INSTALL_ADDRESS, RELEASES_ADDRESS } from '#shared/ADDRESSES.ts'
import { mounted } from '#shared/mount.ts'
import { refuse } from '#shared/refuse.ts'
import { rpc } from '#shared/rpc.ts'
import { UNLISTED } from '#shared/UNLISTED.ts'

import { config, ownOrigin, releaseKey } from './config.ts'
import { HOOKS } from './hooks.ts'
import { mountedOwn } from './mountHandlers.ts'
import { allowedBy } from './principal.ts'
import { request } from './requestScope.ts'
import { FEED_FILE, verifiedFeed } from './updateFeed.ts'
import { writeWhole } from './writeWhole.ts'

/** A file name the feed may give its zip: one segment, no leading dot. */
const ZIP_FILE = /^[\w][\w.-]*\.zip$/

/** Where the releases are kept: `releases` under `APP_DATA_DIR`. */
function releasesDirectory(): string {
    return `${config.get().APP_DATA_DIR}/releases`
}

type KeptFeed = { version: string; file: string }

/**
 * THE KEPT FEED, READ ONCE PER DIRECTORY AND HELD: the keep below is its one writer and runs in this
 * process, a turn at a time, so it replaces what is held as it writes — and an update poll from every
 * installed copy answers without reading the disk.
 */
const KEPT = new Map<string, Promise<KeptFeed | undefined>>()

/** The kept feed, or `undefined` where nothing is kept. */
function keptFeed(): Promise<KeptFeed | undefined> {
    const directory = releasesDirectory()
    let held = KEPT.get(directory)
    if (held === undefined) {
        const kept = Bun.file(`${directory}/${FEED_FILE}`)
        held = kept
            .exists()
            .then((exists) =>
                exists ? (kept.json() as Promise<KeptFeed>) : undefined,
            )
        KEPT.set(directory, held)
    }
    return held
}

/** 25.8 — whether a release is kept, so the feed below `/__abide/releases` answers (38.293). */
export async function keepsRelease(): Promise<boolean> {
    return (await keptFeed()) !== undefined
}

/** The keep under way, which the next one waits for. */
let keeping: Promise<void> = Promise.resolve()

/**
 * 38.290 — keeps the build `abide build --publish` sent: `feed`, the feed it wrote, and `zip`, the
 * zipped `.app` it names — from a caller an `onRelease` lets send one (38.321), signed by the key
 * `APP_RELEASE_KEY` names (38.322).
 */
const keepHandler = rpc.POST(
    async ({ feed, zip }: { feed: string; zip: Blob }) => {
        if (!(await allowedBy(HOOKS.release))) return refuse(404, 'Not Found')
        // ONE KEEP AT A TIME: two sent at once would each pass the version check against the same
        // kept feed, and the cleanup of whichever finished second removes the zip the other's feed
        // names.
        const turn = keeping.then(() => keep(feed, zip))
        keeping = turn.then(
            () => undefined,
            () => undefined,
        )
        return turn
    },
    UNLISTED,
)

/** The keep a turn of `keepHandler` runs, alone. */
async function keep(feed: string, zip: Blob): Promise<unknown> {
    const key = releaseKey()
    if (key === undefined)
        return refuse(
            503,
            'APP_RELEASE_KEY names no key to check a release against. RULEBOOK 38.322.',
        )
    let given: unknown
    try {
        given = JSON.parse(feed)
    } catch {
        return refuse(400, 'feed is not the feed abide build wrote')
    }
    const verified = await Promise.try(() => verifiedFeed(given, key)).catch(
        () => 'APP_RELEASE_KEY is not a key abide build printed',
    )
    if (typeof verified === 'string')
        return refuse(403, `${verified}. RULEBOOK 38.322.`)
    const { version, file, sha256 } = verified
    if (!ZIP_FILE.test(file))
        return refuse(400, 'feed is not the feed abide build wrote')
    const kept = await keptFeed()
    if (kept !== undefined && Bun.semver.order(version, kept.version) <= 0)
        return refuse(
            409,
            `${kept.version} is kept already. Raise the version past it. RULEBOOK 38.290.`,
        )
    const hasher = new Bun.CryptoHasher('sha256')
    for await (const chunk of zip.stream()) hasher.update(chunk)
    if (hasher.digest('hex') !== sha256)
        return refuse(400, 'the zip is not the one the feed names')
    const directory = releasesDirectory()
    // 38.66 — the zip, then the feed naming it, each whole: an update check never reads a feed
    // whose zip is half there
    await writeWhole(`${directory}/${file}`, zip)
    await writeWhole(`${directory}/${FEED_FILE}`, feed)
    KEPT.set(directory, Promise.resolve({ version, file }))
    for (const entry of await readdir(directory))
        if (entry.endsWith('.zip') && entry !== file)
            await rm(`${directory}/${entry}`, { force: true })
    return { version, file }
}

/** 38.290, 38.293, 38.331 — a kept file below `/__abide/releases`: the feed, or the zip it names. */
const fileHandler = rpc(async () => {
    if (!(await allowedBy(HOOKS.install, true))) return refuse(404, 'Not Found')
    const path = new URL(request().url).pathname
    const name = path.slice(path.lastIndexOf('/') + 1)
    const kept = await keptFeed()
    if (kept === undefined || (name !== FEED_FILE && name !== kept.file))
        return refuse(404)
    const file = Bun.file(`${releasesDirectory()}/${name}`)
    return (await file.exists()) ? file : refuse(404)
}, UNLISTED)

/** 38.291, 38.293, 38.331 — the script installing the kept build, or a 404 where none is kept. */
const installHandler = rpc(async () => {
    if (!(await allowedBy(HOOKS.install, true))) return refuse(404, 'Not Found')
    if ((await keptFeed()) === undefined) return refuse(404)
    const asked = new URL(request().url)
    const releases = `${ownOrigin(asked.href)}${mounted(RELEASES_ADDRESS)}`
    return new Response(installScript(releases, asked.search), {
        headers: { 'content-type': 'text/x-shellscript; charset=utf-8' },
    })
}, UNLISTED)

/**
 * 38.291 — the script `curl … | sh` runs: it reads the feed under `releases`, fetches the zip it
 * names, refuses one whose digest is not the feed's, and puts the `.app` in `/Applications` — or
 * `~/Applications` where that is not writable — then opens it. 38.332 — each fetch carries `query`,
 * the one the script was asked with, so a token an `onInstall` reads there reaches the feed and the
 * zip too.
 */
function installScript(releases: string, query: string): string {
    return `#!/bin/sh
set -eu
releases=${shellQuoted(releases)}
query=${shellQuoted(query)}
fail() {
    echo "install: $1" >&2
    exit 1
}
[ "$(uname -s)" = Darwin ] || fail "the app runs on macOS alone."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
curl -fsSL "$releases/${FEED_FILE}$query" -o "$work/${FEED_FILE}" || fail "no build is published."
file=$(plutil -extract file raw -o - "$work/${FEED_FILE}")
sha256=$(plutil -extract sha256 raw -o - "$work/${FEED_FILE}")
version=$(plutil -extract version raw -o - "$work/${FEED_FILE}")
case "$file" in
    */* | .*) fail "the feed names an unexpected file: $file" ;;
esac
echo "Downloading $file…"
curl -fL --progress-bar "$releases/$file$query" -o "$work/$file"
echo "$sha256  $work/$file" | shasum -a 256 -c - >/dev/null ||
    fail "the download is not the build the feed names. Nothing was installed."
ditto -x -k "$work/$file" "$work/app"
set -- "$work"/app/*.app
[ -d "$1" ] || fail "the download holds no app."
name=$(basename "$1")
destination=/Applications
[ -w "$destination" ] || destination="$HOME/Applications"
mkdir -p "$destination"
rm -rf "$destination/$name"
ditto "$1" "$destination/$name"
echo "Installed $name $version in $destination."
open "$destination/$name"
`
}

/** `text` as one single-quoted shell word. */
function shellQuoted(text: string): string {
    return `'${text.replaceAll("'", "'\\''")}'`
}

/** The handlers abide mounts itself for releases: the keep, a kept file, and the install script. */
export const RELEASE_MOUNTS = [
    mountedOwn(RELEASES_ADDRESS, 'keepRelease', keepHandler, 'POST'),
    mountedOwn(`${RELEASES_ADDRESS}/*`, 'releaseFile', fileHandler),
    mountedOwn(INSTALL_ADDRESS, 'installScript', installHandler),
] as const

const BELOW_RELEASES = `${RELEASES_ADDRESS}/`

/** The key `OWN_HANDLERS` holds the handler of `asked` under: a kept file's is the releases' pattern. */
export function ownAddressOf(asked: string): string {
    return asked.startsWith(BELOW_RELEASES) ? `${RELEASES_ADDRESS}/*` : asked
}

/**
 * 38.292 — the address the native app reads its updates under: `onLauncher`'s `update`, else the
 * releases the app at `appUrl` keeps, else none.
 */
export function updateAddress(
    named: string | undefined,
    appUrl: string | undefined,
): string | undefined {
    return (
        named ??
        (appUrl === undefined ? undefined : `${appUrl}${RELEASES_ADDRESS}`)
    )
}
