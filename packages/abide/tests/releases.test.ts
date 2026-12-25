// 38.289-38.293, 38.321, 38.322, 38.331, 38.332 — THE NATIVE APP'S RELEASES, KEPT BY THE APP: sent by
// `abide build --publish` (`sendRelease`), kept under `ABIDE_DATA_DIR` from a caller `onRelease` lets
// send one and signed by the key `ABIDE_UPDATE_PUBLIC_KEY` names, answered as the feed, the zip and the install
// script to a caller `onInstall` lets install — and the address the native app reads them under by
// default.

import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdir, rm } from 'node:fs/promises' // bun exposes no directory creation or removal of its own
import { tmpdir } from 'node:os' // bun exposes no temporary directory of its own

import { spawned } from '@abide/harness/gate'

import { updateAddress } from '#server/releases.ts'
import { sendRelease } from '#server/sendRelease.ts'
import {
    newUpdateKey,
    publicKeyOf,
    signedFeed,
    type UpdateFeed,
} from '#server/updateFeed.ts'

import { serveApp, startApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const data = `${tmpdir()}/abide-releases-${crypto.randomUUID()}`
const closedData = `${tmpdir()}/abide-releases-closed-${crypto.randomUUID()}`
const openData = `${tmpdir()}/abide-releases-open-${crypto.randomUUID()}`
const PRIVATE_KEY = await newUpdateKey()
const OTHER_KEY = await newUpdateKey()
let base = ''
let closedBase = ''
let openBase = ''
let stop = (): void => {}
let stopClosed = (): void => {}
let stopOpen = (): void => {}

// Theo, named by the proxy in front, is the one caller `onRelease` refuses, and the one `onInstall`
// lets install only with the pass in the address, or as the bearer.
const LAYOUT = `<script server>
import {
    middleware,
    onInstall,
    onRelease,
    request,
    trustedIdentity,
} from '@abide/abide/server'

middleware(
    trustedIdentity({
        header: 'x-forwarded-user',
        proxies: ['127.0.0.0/8', '::1'],
        claims: (name) => ({ name }),
    }),
)
onRelease((caller) => caller.name !== 'theo')
onInstall(
    (caller) =>
        caller.name !== 'theo' ||
        new URL(request().url).searchParams.get('pass') === 'theo-may' ||
        request().headers.get('authorization') === 'Bearer theo-may',
)
</script>

<slot />
`

beforeAll(async () => {
    ;({ base, stop } = await serveApp(
        { 'layout.abide': LAYOUT, 'index.abide': '<main>home</main>' },
        {
            ...process.env,
            ABIDE_DATA_DIR: data,
            ABIDE_UPDATE_PUBLIC_KEY: await publicKeyOf(PRIVATE_KEY),
            ABIDE_PRINCIPAL_SECRET: 'releases-secret',
        },
        ['--hostname', '127.0.0.1'],
    ))
    let closedApp: string
    ;({
        app: closedApp,
        base: closedBase,
        stop: stopClosed,
    } = await serveApp(
        { 'index.abide': '<main>home</main>' },
        {
            ...process.env,
            ABIDE_DATA_DIR: closedData,
            ABIDE_UPDATE_PUBLIC_KEY: await publicKeyOf(PRIVATE_KEY),
        },
    ))
    // The same app filing no hook, over a data folder a release was kept in before it started.
    await Bun.write(
        `${openData}/releases/latest.json`,
        JSON.stringify({ version: '1.0.0', file: 'ledger-1.0.0.zip' }),
    )
    await Bun.write(`${openData}/releases/ledger-1.0.0.zip`, 'the app, zipped')
    ;({ base: openBase, stop: stopOpen } = await startApp(closedApp, {
        ...process.env,
        ABIDE_DATA_DIR: openData,
    }))
})

afterAll(async () => {
    stop()
    stopClosed()
    stopOpen()
    removeTemporaryModules()
    await rm(data, { recursive: true, force: true })
    await rm(closedData, { recursive: true, force: true })
    await rm(openData, { recursive: true, force: true })
})

/**
 * An update directory as `abide build` writes one: a zip of `bytes`, and a feed naming it, signed
 * with `privateKey` — or carrying `signature` where one is given.
 */
async function written(
    version: string,
    bytes: string,
    privateKey: string = PRIVATE_KEY,
    signature?: string,
): Promise<{ directory: string; feed: UpdateFeed }> {
    const directory = `${tmpdir()}/abide-update-${crypto.randomUUID()}`
    await mkdir(directory, { recursive: true })
    const file = `ledger-${version}.zip`
    await Bun.write(`${directory}/${file}`, bytes)
    const signed = await signedFeed(
        {
            version,
            file,
            sha256: new Bun.CryptoHasher('sha256').update(bytes).digest('hex'),
            required: false,
            notes: null,
        },
        privateKey,
    )
    const feed = signature === undefined ? signed : { ...signed, signature }
    await Bun.write(`${directory}/latest.json`, JSON.stringify(feed))
    return { directory, feed }
}

// 38.293 — NOTHING KEPT, NOTHING ANSWERED. THE REVERT: answer the script whatever is kept; the
// install address answers 200 before any build was sent.
test('the releases and the install script answer 404 where nothing is kept — 38.293', async () => {
    expect((await fetch(`${base}/__abide/releases/latest.json`)).status).toBe(
        404,
    )
    expect((await fetch(`${base}/__abide/install`)).status).toBe(404)
})

// 38.289, 38.290, 38.291 — A BUILD SENT IS KEPT AND ANSWERED, only forward, and only whole. THE
// REVERT: drop the version check in the keep; the older build is kept and the feed names 1.0.0.
test('a build sent is kept, answered, and refused older or torn — 38.289, 38.290, 38.291', async () => {
    const first = await written('1.1.0', 'the app, zipped')
    expect(await sendRelease(base, first.directory, first.feed)).toBeUndefined()
    const feed = await (
        await fetch(`${base}/__abide/releases/latest.json`)
    ).json()
    expect(feed.version).toBe('1.1.0')
    expect(
        await (
            await fetch(`${base}/__abide/releases/${first.feed.file}`)
        ).text(),
    ).toBe('the app, zipped')
    expect((await fetch(`${base}/__abide/releases/other.zip`)).status).toBe(404)

    const older = await written('1.0.0', 'an older app')
    expect(await sendRelease(base, older.directory, older.feed)).toContain(
        '409',
    )
    const torn = await written('1.2.0', 'the app')
    await Bun.write(`${torn.directory}/${torn.feed.file}`, 'another app')
    expect(await sendRelease(base, torn.directory, torn.feed)).toContain('400')
    expect(
        (await (await fetch(`${base}/__abide/releases/latest.json`)).json())
            .version,
    ).toBe('1.1.0')

    const script = await (await fetch(`${base}/__abide/install`)).text()
    expect(script).toContain(`releases='${base}/__abide/releases'`)
    expect(script).toContain('shasum -a 256 -c')
    expect(await sendRelease(undefined, first.directory, first.feed)).toContain(
        'RULEBOOK 38.289',
    )
    await rm(first.directory, { recursive: true, force: true })
    await rm(older.directory, { recursive: true, force: true })
    await rm(torn.directory, { recursive: true, force: true })
})

// 25.8 — THE HEALTH ACCOUNT SAYS WHETHER A RELEASE IS KEPT, which the Mac build reads before
// checking `ABIDE_URL` for updates (38.330). THE REVERT: report `releases` as `false` in
// `reportHealth`; the app keeping 1.1.0 says it keeps none.
test('the health account says whether a release is kept — 25.8', async () => {
    const releasesOf = async (app: string): Promise<unknown> =>
        (await (await fetch(`${app}/__abide/health`)).json()).releases
    expect(await releasesOf(base)).toBe(true)
    expect(await releasesOf(closedBase)).toBe(false)
})

// 38.321 — WHO MAY SEND IS THE APP'S, CLOSED WHERE IT FILES NO `onRelease`. THE REVERT: keep a release
// whatever `onRelease` answers; the app filing none keeps an anonymous build, and Theo's is kept.
test('a release is kept only from a caller onRelease lets send one, and nowhere it files none — 38.321', async () => {
    const sent = await written('2.0.0', 'the app, zipped')
    expect(await sendRelease(closedBase, sent.directory, sent.feed)).toContain(
        '404',
    )
    expect(
        (await fetch(`${closedBase}/__abide/releases/latest.json`)).status,
    ).toBe(404)
    const body = new FormData()
    body.set('feed', JSON.stringify(sent.feed))
    body.set('zip', Bun.file(`${sent.directory}/${sent.feed.file}`))
    const theo = await fetch(`${base}/__abide/releases`, {
        method: 'POST',
        headers: { 'x-forwarded-user': 'theo' },
        body,
    })
    expect(theo.status).toBe(404)
    await rm(sent.directory, { recursive: true, force: true })
})

// 38.331 — WHO MAY INSTALL OR UPDATE IS THE APP'S, OPEN WHERE IT FILES NO `onInstall`: a `curl … | sh`
// and an installed copy that never logged in read the feed of an app filing none. THE REVERT: drop the
// `allowedBy(HOOKS.install, true)` tests from the file and install handlers; Theo is answered the
// feed, the zip and the script. And answer `false` where none is filed; the open app answers 404.
test('the feed, the zip and the install script answer a caller onInstall lets install, and everyone where none is filed — 38.331', async () => {
    const theo = { headers: { 'x-forwarded-user': 'theo' } }
    const feed = await (
        await fetch(`${base}/__abide/releases/latest.json`)
    ).json()
    for (const address of [
        '/__abide/releases/latest.json',
        `/__abide/releases/${feed.file}`,
        '/__abide/install',
    ]) {
        expect((await fetch(`${base}${address}`, theo)).status).toBe(404)
        expect(
            (await fetch(`${base}${address}?pass=theo-may`, theo)).status,
        ).toBe(200)
        expect((await fetch(`${base}${address}`)).status).toBe(200)
    }
    for (const address of [
        '/__abide/releases/latest.json',
        '/__abide/releases/ledger-1.0.0.zip',
        '/__abide/install',
    ])
        expect((await fetch(`${openBase}${address}`)).status).toBe(200)
})

// 38.332 — THE SCRIPT CARRIES THE QUERY IT WAS ASKED WITH onto the feed and the zip it fetches, so a
// pass `onInstall` reads in the address reaches both. THE REVERT: drop `$query` from the script's
// `curl` lines; the feed and the zip are fetched without the pass, and Theo's install is refused.
test('the install script fetches the feed and the zip with the query it was asked with — 38.332', async () => {
    const script = await (
        await fetch(`${base}/__abide/install?pass=theo-may`, {
            headers: { 'x-forwarded-user': 'theo' },
        })
    ).text()
    expect(script).toContain(`query='?pass=theo-may'`)
    expect(script).toContain('"$releases/latest.json$query"')
    expect(script).toContain('"$releases/$file$query"')
})

// 38.332 — AND THE BEARER, which a proxy in front of the app reads where it reads no query. RUN, up to
// the feed in hand, since what matters is the header the script's own `curl` sends; the feed is asked for
// as Theo, whom only the bearer lets by. THE REVERT: drop the `-H` from the script's `fetched`; the feed
// answers 404, and the script stops saying no build is published.
test('the install script fetches the feed and the zip with the bearer it was asked with — 38.332', async () => {
    const answer = await fetch(`${base}/__abide/install`, {
        headers: {
            'x-forwarded-user': 'theo',
            authorization: 'Bearer theo-may',
        },
    })
    expect(answer.headers.get('cache-control')).toBe('no-store')
    const script = await answer.text()
    expect(script).toContain('fetched --progress-bar "$releases/$file$query"')
    const upToFeed = script.slice(0, script.indexOf('file=$(plutil'))
    const run = await spawned([
        'sh',
        '-c',
        `uname() { echo Darwin; }
curl() { command curl -H 'x-forwarded-user: theo' "$@"; }
${upToFeed}
cat "$work/latest.json"`,
    ])
    expect(run.stderr).toBe('')
    expect(JSON.parse(run.stdout).version).toBe('1.1.0')
})

// 38.291 — RUN BY THE SHELL A MAC HAS, up to the download in hand and checked: its `sh` is bash 3.2, which
// reads the bytes of a `…` after `$file` as more of the name, so `set -u` ended every install there
// with nothing installed. THE REVERT: write `$file…` for `${file}…`; the Mac's `sh` says the variable
// is unbound, and no other platform's does, which is why the text is held to it too.
test('the install script downloads and checks the zip in the shell a Mac runs it with — 38.291', async () => {
    const script = await (await fetch(`${base}/__abide/install`)).text()
    expect(script).not.toMatch(/\$\w+[^\x00-\x7f]/)
    if (process.platform !== 'darwin') return
    const run = await spawned([
        '/bin/sh',
        '-c',
        `${script.slice(0, script.indexOf('ditto -x -k'))}
cat "$work/$file"`,
    ])
    expect(run.stdout).toEndWith('the app, zipped')
})

// 38.322 — ONLY A FEED THE RELEASE KEY SIGNED. THE REVERT: skip the signature check in the keep; the
// unsigned feed and the one another key signed are both kept, and the feed names 9.0.0.
test('a release is refused unsigned, or signed by another key than ABIDE_UPDATE_PUBLIC_KEY — 38.322', async () => {
    const unsigned = await written('9.0.0', 'a stranger app', PRIVATE_KEY, '')
    expect(
        await sendRelease(base, unsigned.directory, unsigned.feed),
    ).toContain('403')
    const other = await written('9.0.0', 'a stranger app', OTHER_KEY)
    expect(await sendRelease(base, other.directory, other.feed)).toContain(
        '403',
    )
    const kept = await fetch(`${base}/__abide/releases/latest.json`)
    expect((await kept.json()).version).toBe('1.1.0')
    await rm(unsigned.directory, { recursive: true, force: true })
    await rm(other.directory, { recursive: true, force: true })
})

// 38.290 — ONE KEEP AT A TIME. Two releases sent at once each passed the version check against the
// same kept feed, and whichever finished second removed the zip the other's feed names, leaving a feed
// naming a zip that is not there. THE REVERT: drop the queue in `keepHandler`; some round's feed names
// a zip that answers 404.
test('releases sent at once are kept one at a time, so the feed always names a kept zip — 38.290', async () => {
    for (let round = 0; round < 6; round++) {
        const pair = await Promise.all([
            written(`10.${round}.0`, `the app ${round}.0`),
            written(`10.${round}.1`, `the app ${round}.1`),
        ])
        await Promise.all(
            pair.map(({ directory, feed }) =>
                sendRelease(base, directory, feed),
            ),
        )
        const feed = await (
            await fetch(`${base}/__abide/releases/latest.json`)
        ).json()
        expect(
            (await fetch(`${base}/__abide/releases/${feed.file}`)).status,
        ).toBe(200)
        for (const { directory } of pair)
            await rm(directory, { recursive: true, force: true })
    }
})

// 38.292 — `onLauncher`'s `update`, ELSE THE RELEASES `ABIDE_URL` KEEPS. THE REVERT: answer `named`
// alone; an app with only `ABIDE_URL` checks for no update.
test("the native app's updates default to the releases ABIDE_URL keeps — 38.292", () => {
    expect(updateAddress(undefined, 'https://app.test/health')).toBe(
        'https://app.test/health/__abide/releases',
    )
    expect(updateAddress('https://cdn.test/ledger', 'https://app.test')).toBe(
        'https://cdn.test/ledger',
    )
    expect(updateAddress(undefined, undefined)).toBeUndefined()
})
