// 38.289-38.293 — THE NATIVE APP'S RELEASES, KEPT BY THE APP: `abide build --publish` sends a
// build here, and the server keeps it under `ABIDE_DATA_DIR` and answers the feed and the zip the native
// app updates from (38.142), and the script that installs it. WHO MAY SEND is an `onRelease` the app
// files, closed where it files none (38.321), and WHAT IS KEPT is a feed the key `ABIDE_UPDATE_PUBLIC_KEY` names
// signed (38.322) — the key the native app checks the same feed against (38.143), so a host that can
// write here still cannot hand an installed copy a build `abide build` did not sign. WHO MAY READ OR
// INSTALL is an `onInstall` the app files, open where it files none (38.331): a `curl … | sh` and an
// installed copy that never logged in read them today.
//
// WHERE EACH IS KEPT: the Mac's `.app` at the root, an executable's below its target (38.364), and
// a Linux or Windows native app's below its target's `app` (38.372) — each one feed, signed for the
// one kind of app that reads it.
//
// THE ZIP FIRST, THEN THE FEED NAMING IT, so the feed never names a zip that is not there, and only
// forward: an installed copy takes only a newer version (38.142), so an older one would reach nobody.

import { readdir, rm } from 'node:fs/promises' // bun exposes no listing or removal of its own

import {
    INSTALL_ADDRESS,
    POWERSHELL_INSTALL_ADDRESS,
    RELEASES_ADDRESS,
} from '#shared/ADDRESSES.ts'
import { isRecord } from '#shared/isRecord.ts'
import { mounted } from '#shared/mount.ts'
import { refuse } from '#shared/refuse.ts'
import { rpc } from '#shared/rpc.ts'
import { UNLISTED } from '#shared/UNLISTED.ts'

import { bearerOf } from './bearerOf.ts'
import { config, ownOrigin, releaseKey } from './config.ts'
import { HOOKS } from './hooks.ts'
import { mountedOwn } from './mountHandlers.ts'
import { powershellQuoted } from './powershellQuoted.ts'
import { allowedBy } from './principal.ts'
import { request } from './requestScope.ts'
import { shellQuoted } from './shellQuoted.ts'
import { FEED_FILE, verifiedFeed } from './updateFeed.ts'
import { writeWhole } from './writeWhole.ts'

/** A file name the feed may give its zip: one segment, no leading dot. */
const ZIP_FILE = /^[\w][\w.-]*\.zip$/
/** 38.364 — the file name an executable's update has, and the target it is kept under. */
const EXECUTABLE_FILE = /^[\w][\w.-]*\.zst$/
/** 38.372 — the file name a Linux or Windows native app's update has, kept below its target's `app`. */
const APP_FILE = /^[\w][\w.-]*\.tar\.gz$/
const TARGET = /^[a-z0-9]+(?:-[a-z0-9]+)+(?:\/app)?$/

/** The file name a feed for `target` may give what it names. */
function fileOf(target: string | undefined): RegExp {
    if (target === undefined) return ZIP_FILE
    return target.endsWith('/app') ? APP_FILE : EXECUTABLE_FILE
}

/**
 * Where the releases are kept: the Mac app's in `releases` under `ABIDE_DATA_DIR`, and an executable's
 * or a Linux or Windows app's in the directory its target names below it.
 */
function releasesDirectory(target?: string): string {
    const directory = `${config.get().ABIDE_DATA_DIR}/releases`
    return target === undefined ? directory : `${directory}/${target}`
}

const BELOW_RELEASES = `${RELEASES_ADDRESS}/`

type KeptFeed = { version: string; file: string }

/**
 * THE KEPT FEED, READ ONCE PER DIRECTORY AND HELD: the keep below is its one writer and runs in this
 * process, a turn at a time, so it replaces what is held as it writes — and an update poll from every
 * installed copy answers without reading the disk.
 */
const KEPT = new Map<string, Promise<KeptFeed | undefined>>()
const TARGETS = new Map<string, Promise<Set<string>>>()

/** The kept feed, or `undefined` where nothing is kept. */
function keptFeed(target?: string): Promise<KeptFeed | undefined> {
    const directory = releasesDirectory(target)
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

/**
 * The targets a release is kept for, as each is kept below the releases — `linux-x64`,
 * `linux-x64/app` — held as `KEPT` is.
 */
function keptTargets(): Promise<Set<string>> {
    const directory = releasesDirectory()
    let held = TARGETS.get(directory)
    if (held === undefined) {
        // Each target's directory, and its `app`, holds a feed once one is kept — two globs, since
        // `Bun.Glob` matches no `/` inside a brace.
        held = Promise.all(
            [`*/${FEED_FILE}`, `*/app/${FEED_FILE}`].map((pattern) =>
                Array.fromAsync(new Bun.Glob(pattern).scan(directory)),
            ),
        )
            .then((found) => {
                const targets = new Set<string>()
                for (const feeds of found)
                    for (const feed of feeds)
                        targets.add(
                            feed
                                .slice(0, -FEED_FILE.length - 1)
                                .replaceAll('\\', '/'),
                        )
                return targets
            })
            .catch(() => new Set<string>())
        TARGETS.set(directory, held)
    }
    return held
}

/** 25.8 — whether a release is kept, so the feed below `/__abide/releases` answers (38.293). */
export async function keepsRelease(): Promise<boolean> {
    return (await keptFeed()) !== undefined || (await keptTargets()).size > 0
}

/** The keep under way, which the next one waits for. */
let keeping: Promise<void> = Promise.resolve()

/**
 * 38.290 — keeps the build `abide build --publish` sent: `feed`, the feed it wrote, and `zip`, the
 * zipped `.app` it names — from a caller an `onRelease` lets send one (38.321), signed by the key
 * `ABIDE_UPDATE_PUBLIC_KEY` names (38.322).
 */
const keepHandler = rpc.POST(
    async ({ feed, zip }: { feed: string; zip: Blob }) => {
        if (!(await allowedBy(HOOKS.release))) return refuse(404)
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
            'ABIDE_UPDATE_PUBLIC_KEY names no key to check a release against. RULEBOOK 38.322.',
        )
    let given: unknown
    try {
        given = JSON.parse(feed)
    } catch {
        return refuse(400, 'feed is not the feed abide build wrote')
    }
    // 38.364 — whichever target the feed says it is for, which the signature is over.
    const target =
        isRecord(given) && typeof given.target === 'string'
            ? given.target
            : undefined
    const verified = await Promise.try(() =>
        verifiedFeed(given, key, target),
    ).catch(() => 'ABIDE_UPDATE_PUBLIC_KEY is not a key abide build printed')
    if (typeof verified === 'string')
        return refuse(403, `${verified}. RULEBOOK 38.322.`)
    const { version, file, sha256 } = verified
    if (
        (target !== undefined && !TARGET.test(target)) ||
        !fileOf(target).test(file)
    )
        return refuse(400, 'feed is not the feed abide build wrote')
    const kept = await keptFeed(target)
    if (kept !== undefined && Bun.semver.order(version, kept.version) <= 0)
        return refuse(
            409,
            `${kept.version} is kept already. Raise the version past it. RULEBOOK 38.290.`,
        )
    const hasher = new Bun.CryptoHasher('sha256')
    for await (const chunk of zip.stream()) hasher.update(chunk)
    if (hasher.digest('hex') !== sha256)
        return refuse(400, 'the zip is not the one the feed names')
    const directory = releasesDirectory(target)
    // 38.66 — the zip, then the feed naming it, each whole: an update check never reads a feed
    // whose zip is half there
    await writeWhole(`${directory}/${file}`, zip)
    await writeWhole(`${directory}/${FEED_FILE}`, feed)
    KEPT.set(directory, Promise.resolve({ version, file }))
    if (target !== undefined) (await keptTargets()).add(target)
    for (const entry of await readdir(directory))
        if (/\.(?:zip|zst|tar\.gz)$/.test(entry) && entry !== file)
            await rm(`${directory}/${entry}`, { force: true })
    return { version, file }
}

/** 38.290, 38.293, 38.331 — a kept file below `/__abide/releases`: the feed, or the zip it names. */
const fileHandler = rpc(async () => {
    if (!(await allowedBy(HOOKS.install, true))) return refuse(404)
    const path = new URL(request().url).pathname
    const below = path.slice(
        path.indexOf(BELOW_RELEASES) + BELOW_RELEASES.length,
    )
    // 38.364, 38.372 — `<target>/<file>` for an executable's, `<target>/app/<file>` for a Linux or
    // Windows app's.
    const at = below.lastIndexOf('/')
    const name = below.slice(at + 1)
    const target = at === -1 ? undefined : below.slice(0, at)
    if (target !== undefined && !TARGET.test(target)) return refuse(404)
    const kept = await keptFeed(target)
    if (kept === undefined || (name !== FEED_FILE && name !== kept.file))
        return refuse(404)
    const file = Bun.file(`${releasesDirectory(target)}/${name}`)
    return (await file.exists()) ? file : refuse(404)
}, UNLISTED)

/**
 * 38.291, 38.293, 38.331 — a script installing a kept native app, written by `script` over the
 * releases' address, the query it was asked with and its bearer, or a 404 where `installs` finds no
 * app it installs kept.
 */
function installer(
    script: (releases: string, query: string, bearer: string) => string,
    type: string,
    installs: () => Promise<boolean>,
) {
    return rpc(async () => {
        if (!(await allowedBy(HOOKS.install, true))) return refuse(404)
        if (!(await installs())) return refuse(404)
        const asked = new URL(request().url)
        const releases = `${ownOrigin(asked.href)}${mounted(RELEASES_ADDRESS)}`
        const bearer = bearerOf(request()) ?? ''
        return new Response(script(releases, asked.search, bearer), {
            headers: {
                'content-type': `${type}; charset=utf-8`,
                // The bearer rides in it.
                'cache-control': 'no-store',
            },
        })
    }, UNLISTED)
}

/**
 * 38.291 — the script `curl … | sh` runs on macOS or Linux: it reads the feed kept for the machine —
 * the `.app`'s at `releases`, a Linux app's below its target's `app` (38.372) — fetches the archive it
 * names, refuses one whose digest is not the feed's, and installs the native app: the `.app` into
 * `/Applications`, or `~/Applications` where that is not writable, and on Linux as 38.378 places it;
 * then opens it. 38.332 — each fetch carries `query`, the one the script was asked with, and
 * `bearer`, so what an `onInstall` — or a proxy in front of the app — reads there reaches the feed
 * and the archive too.
 */
function shellScript(releases: string, query: string, bearer: string): string {
    return `#!/bin/sh
set -eu
releases=${shellQuoted(releases)}
query=${shellQuoted(query)}
bearer=${shellQuoted(bearer)}
fail() {
    echo "install: $1" >&2
    exit 1
}
case "$(uname -s)" in
    Darwin) system=darwin feed="$releases" ;;
    Linux)
        case "$(uname -m)" in
            x86_64 | amd64) feed="$releases/linux-x64/app" ;;
            arm64 | aarch64) feed="$releases/linux-arm64/app" ;;
            *) fail "no build is published for $(uname -m)." ;;
        esac
        system=linux
        ;;
    *) fail "this script installs on macOS and Linux; on Windows, run install.ps1 in PowerShell." ;;
esac
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
fetched() {
    if [ -n "$bearer" ]; then
        curl -fL -H "authorization: Bearer $bearer" "$@"
    else
        curl -fL "$@"
    fi
}
fetched -sS "$feed/${FEED_FILE}$query" -o "$work/${FEED_FILE}" || fail "no build is published for this machine."
# A field of the feed abide build wrote: plutil on macOS, and on Linux the text between two commas
# that opens with its name — a comma in the notes is followed by an escaped quote, never a bare one.
field() {
    if [ "$system" = darwin ]; then
        plutil -extract "$1" raw -o - "$work/${FEED_FILE}"
    else
        tr ',' '\\n' <"$work/${FEED_FILE}" | sed -n "s/^[[:space:]{]*\\"$1\\": *\\"\\([^\\"]*\\)\\".*/\\1/p" | head -n 1
    fi
}
file=$(field file)
sha256=$(field sha256)
version=$(field version)
case "$file" in
    "" | */* | .*) fail "the feed names an unexpected file: $file" ;;
esac
echo "Downloading \${file}…"
fetched --progress-bar "$feed/$file$query" -o "$work/$file"
if command -v sha256sum >/dev/null 2>&1; then
    echo "$sha256  $work/$file" | sha256sum -c - >/dev/null
else
    echo "$sha256  $work/$file" | shasum -a 256 -c - >/dev/null
fi || fail "the download is not the build the feed names. Nothing was installed."
mkdir "$work/app"
if [ "$system" = darwin ]; then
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
    exit 0
fi
tar -xzf "$work/$file" -C "$work/app"
set -- "$work"/app/*/*.desktop
[ -f "$1" ] || fail "the download holds no app."
entry=$(basename "$1")
executable=\${entry%.desktop}
name=$(basename "$(dirname "$1")")
# Beside the data folder the app keeps under $XDG_DATA_HOME, never in it.
data=\${XDG_DATA_HOME:-$HOME/.local/share}
destination="$HOME/.local/opt/$name"
mkdir -p "$data/applications" "$HOME/.local/opt"
rm -rf "$destination"
mv "$work/app/$name" "$destination"
icon=
[ -f "$destination/icon.png" ] && icon="$destination/icon.png"
sed -e "s|^Exec=.*|Exec=\\"$destination/$executable\\"|" -e "s|^Icon=.*|Icon=$icon|" \\
    "$destination/$entry" >"$data/applications/$entry"
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$data/applications" >/dev/null 2>&1 || true
echo "Installed $name $version in $destination."
if [ -n "\${DISPLAY:-}\${WAYLAND_DISPLAY:-}" ]; then
    nohup "$destination/$executable" >/dev/null 2>&1 &
fi
`
}

/** Whether a Linux or Windows native app — `system` — is kept below a target's `app` (38.372). */
async function keepsAppFor(system: 'linux' | 'windows'): Promise<boolean> {
    for (const target of await keptTargets())
        if (target.startsWith(`${system}-`) && target.endsWith('/app'))
            return true
    return false
}

/**
 * 38.291 — the script `irm … | iex` runs on Windows: it reads the feed kept below the machine's
 * target's `app` (38.372), fetches the archive it names, refuses one whose digest is not the feed's,
 * and installs the native app as 38.379 places it, then opens it. 38.332 — each fetch carries the
 * query and the bearer, as the shell script's do.
 */
function powershellScript(
    releases: string,
    query: string,
    bearer: string,
): string {
    return `$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$releases = ${powershellQuoted(releases)}
$query = ${powershellQuoted(query)}
$bearer = ${powershellQuoted(bearer)}
function Fail($message) {
    Write-Host "install: $message"
    exit 1
}
$headers = @{}
if ($bearer) { $headers['Authorization'] = "Bearer $bearer" }
$architecture = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
$feed = "$releases/windows-$architecture/app"
try {
    $kept = Invoke-RestMethod -UseBasicParsing -Headers $headers -Uri "$feed/${FEED_FILE}$query"
} catch {
    Fail "no build is published for windows-$architecture."
}
$file = [string]$kept.file
$sha256 = [string]$kept.sha256
$version = [string]$kept.version
if ($file -eq '' -or $file.Contains('/') -or $file.Contains('\\') -or $file.StartsWith('.')) {
    Fail "the feed names an unexpected file: $file"
}
$work = Join-Path ([System.IO.Path]::GetTempPath()) ([System.Guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $work | Out-Null
try {
    Write-Host "Downloading $file..."
    $archive = Join-Path $work $file
    Invoke-WebRequest -UseBasicParsing -Headers $headers -Uri "$feed/$file$query" -OutFile $archive
    if ((Get-FileHash -Algorithm SHA256 -Path $archive).Hash.ToLowerInvariant() -ne $sha256) {
        Fail 'the download is not the build the feed names. Nothing was installed.'
    }
    $unpacked = Join-Path $work 'app'
    New-Item -ItemType Directory -Path $unpacked | Out-Null
    tar -xzf $archive -C $unpacked
    if ($LASTEXITCODE -ne 0) { Fail 'the download could not be unpacked.' }
    $folder = Get-ChildItem -Path $unpacked -Directory | Select-Object -First 1
    if ($null -eq $folder) { Fail 'the download holds no app.' }
    $executable = Get-ChildItem -Path $folder.FullName -Filter '*.exe' | Select-Object -First 1
    if ($null -eq $executable) { Fail 'the download holds no app.' }
    $name = $folder.Name
    $programs = Join-Path $env:LOCALAPPDATA 'Programs'
    $destination = Join-Path $programs $name
    $installed = Join-Path $destination $executable.Name
    New-Item -ItemType Directory -Force -Path $programs | Out-Null
    Get-Process | Where-Object { $_.Path -eq $installed } | Stop-Process -Force -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $destination) { Remove-Item -Recurse -Force -LiteralPath $destination }
    Move-Item -LiteralPath $folder.FullName -Destination $destination
    $menu = Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs'
    New-Item -ItemType Directory -Force -Path $menu | Out-Null
    $shortcut = Join-Path $menu "$name.lnk"
    $link = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcut)
    $link.TargetPath = $installed
    $link.WorkingDirectory = $destination
    $link.Save()
    $key = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + $executable.BaseName
    $quote = { param($text) "'" + ($text -replace "'", "''") + "'" }
    $remove = "Remove-Item -Recurse -Force -LiteralPath $(& $quote $destination); Remove-Item -Force -LiteralPath $(& $quote $shortcut); Remove-Item -Recurse -Force -LiteralPath $(& $quote $key)"
    New-Item -Force -Path $key | Out-Null
    Set-ItemProperty -Path $key -Name DisplayName -Value $name
    Set-ItemProperty -Path $key -Name DisplayVersion -Value $version
    Set-ItemProperty -Path $key -Name DisplayIcon -Value $installed
    Set-ItemProperty -Path $key -Name InstallLocation -Value $destination
    Set-ItemProperty -Path $key -Name NoModify -Value 1 -Type DWord
    Set-ItemProperty -Path $key -Name NoRepair -Value 1 -Type DWord
    Set-ItemProperty -Path $key -Name UninstallString -Value "powershell.exe -NoProfile -ExecutionPolicy Bypass -Command \`"$remove\`""
    Write-Host "Installed $name $version in $destination."
    Start-Process -FilePath $installed
} finally {
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue -LiteralPath $work
}
`
}

/** The handlers abide mounts itself for releases: the keep, a kept file, and the install scripts. */
export const RELEASE_MOUNTS = [
    mountedOwn(RELEASES_ADDRESS, 'keepRelease', keepHandler, 'POST'),
    mountedOwn(`${RELEASES_ADDRESS}/*`, 'releaseFile', fileHandler),
    mountedOwn(
        INSTALL_ADDRESS,
        'installScript',
        installer(
            shellScript,
            'text/x-shellscript',
            async () =>
                (await keptFeed()) !== undefined || keepsAppFor('linux'),
        ),
    ),
    mountedOwn(
        POWERSHELL_INSTALL_ADDRESS,
        'installPowerShell',
        installer(powershellScript, 'text/plain', () => keepsAppFor('windows')),
    ),
] as const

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
