// 38.292-38.296 — THE NATIVE APP'S RELEASES, KEPT BY THE APP: sent by `abide build --publish`
// (`sendRelease`), kept under `APP_DATA_DIR`, answered as the feed, the zip and the install script —
// and the address the native app reads them under by default.

import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdir, rm } from 'node:fs/promises' // bun exposes no directory creation or removal of its own
import { tmpdir } from 'node:os' // bun exposes no temporary directory of its own

import { updateAddress } from '#server/releases.ts'
import { sendRelease } from '#server/sendRelease.ts'
import type { UpdateFeed } from '#server/updateFeed.ts'

import { serveApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const data = `${tmpdir()}/abide-releases-${crypto.randomUUID()}`
let base = ''
let stop = (): void => {}

beforeAll(async () => {
    ;({ base, stop } = await serveApp(
        { 'index.abide': '<main>home</main>' },
        { ...process.env, APP_DATA_DIR: data },
    ))
}, 30_000)

afterAll(async () => {
    stop()
    removeTemporaryModules()
    await rm(data, { recursive: true, force: true })
})

/** An update directory as `abide build` writes one: a zip of `bytes`, and a feed naming it. */
async function written(
    version: string,
    bytes: string,
): Promise<{ directory: string; feed: UpdateFeed }> {
    const directory = `${tmpdir()}/abide-update-${crypto.randomUUID()}`
    await mkdir(directory, { recursive: true })
    const file = `ledger-${version}.zip`
    await Bun.write(`${directory}/${file}`, bytes)
    const feed: UpdateFeed = {
        version,
        file,
        sha256: new Bun.CryptoHasher('sha256').update(bytes).digest('hex'),
        required: false,
        notes: null,
        signature: 'signed',
    }
    await Bun.write(`${directory}/latest.json`, JSON.stringify(feed))
    return { directory, feed }
}

// 38.296 — NOTHING KEPT, NOTHING ANSWERED. THE REVERT: answer the script whatever is kept; the
// install address answers 200 before any build was sent.
test('the releases and the install script answer 404 where nothing is kept — 38.296', async () => {
    expect((await fetch(`${base}/__abide/releases/latest.json`)).status).toBe(
        404,
    )
    expect((await fetch(`${base}/__abide/install`)).status).toBe(404)
})

// 38.292, 38.293, 38.294 — A BUILD SENT IS KEPT AND ANSWERED, only forward, and only whole. THE
// REVERT: drop the version check in the keep; the older build is kept and the feed names 1.0.0.
test('a build sent is kept, answered, and refused older or torn — 38.292, 38.293, 38.294', async () => {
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
        'RULEBOOK 38.292',
    )
    await rm(first.directory, { recursive: true, force: true })
    await rm(older.directory, { recursive: true, force: true })
    await rm(torn.directory, { recursive: true, force: true })
}, 30_000)

// 38.295 — `onLauncher`'s `update`, ELSE THE RELEASES `APP_URL` KEEPS. THE REVERT: answer `named`
// alone; an app with only `APP_URL` checks for no update.
test("the native app's updates default to the releases APP_URL keeps — 38.295", () => {
    expect(updateAddress(undefined, 'https://app.test/health')).toBe(
        'https://app.test/health/__abide/releases',
    )
    expect(updateAddress('https://cdn.test/ledger', 'https://app.test')).toBe(
        'https://cdn.test/ledger',
    )
    expect(updateAddress(undefined, undefined)).toBeUndefined()
})
