// 38.142-38.144, 38.372 — A LINUX OR WINDOWS NATIVE APP UPDATING ITSELF: its directory archived by
// `publishUpdate` for its target's `app`, read back, staged beside the app and swapped in file by
// file. No `ditto`, so every platform runs it.

import { afterAll, expect, test } from 'bun:test'
import { chmod, mkdir, readdir, rm, stat } from 'node:fs/promises' // bun exposes no permission change, directory creation, listing, removal or mode of its own
import { tmpdir } from 'node:os' // bun exposes no temporary directory of its own

import { directoryApp, NativeUpdater } from '#server/NativeUpdater.ts'
import {
    newUpdateKey,
    publicKeyOf,
    publishExecutable,
    publishUpdate,
} from '#server/updateFeed.ts'

const work = `${tmpdir()}/abide-app-update-${crypto.randomUUID()}`
const PRIVATE_KEY = await newUpdateKey()
const TARGET = 'linux-x64/app'

afterAll(() => rm(work, { recursive: true, force: true }))

/** A Linux app's directory as `abide build` writes one, its executable saying `version`. */
async function app(directory: string, version: string): Promise<void> {
    await mkdir(directory, { recursive: true })
    await Bun.write(`${directory}/ledger`, version)
    await chmod(`${directory}/ledger`, 0o755)
    await Bun.write(`${directory}/icon.png`, `icon ${version}`)
}

// THE REVERT: `unpack: unzippedApp` in `directoryApp`, so the
// tarball is unzipped as the `.app`'s zip is; `ditto` refuses it, and nothing is staged.
test('a Linux app stages its directory from the tarball and changes places with it file by file — 38.142, 38.144, 38.372', async () => {
    const installed = `${work}/installed/Ledger`
    await app(installed, '1.0.0')
    await app(`${work}/build/Ledger`, '1.1.0')
    await Bun.write(`${work}/build/Ledger/ledger.desktop`, '[Desktop Entry]')
    await publishUpdate(
        `${work}/build/Ledger`,
        `${work}/updates/${TARGET}`,
        { version: '1.1.0', required: false, notes: null, target: TARGET },
        PRIVATE_KEY,
    )
    using server = Bun.serve({
        port: 0,
        fetch: (request) =>
            new Response(
                Bun.file(`${work}/updates${new URL(request.url).pathname}`),
            ),
    })
    const updater = new NativeUpdater({
        update: String(server.url),
        publicKey: await publicKeyOf(PRIVATE_KEY),
        app: installed,
        version: '1.0.0',
        kind: directoryApp(TARGET),
    })
    const checked = await updater.check()
    expect(
        checked.outcome === 'staged' ? checked.staged.version : checked,
    ).toBe('1.1.0')
    expect(await updater.install()).toBe(true)
    expect(await Bun.file(`${installed}/ledger`).text()).toBe('1.1.0')
    expect((await stat(`${installed}/ledger`)).mode & 0o111).toBe(0o111)
    expect((await readdir(installed)).sort()).toEqual([
        'icon.png',
        'ledger',
        'ledger.desktop',
    ])
    expect(await Bun.file(`${installed}.update`).exists()).toBe(false)
})

// 38.364, 38.372 — THE EXECUTABLE'S FEED IS NOT THE APP'S, though both are its target's. THE REVERT:
// hand the updater `linux-x64` for its target; the executable's update is staged as the app.
test("a Linux app refuses the feed of its target's executable — 38.364, 38.372", async () => {
    const installed = `${work}/other/Ledger`
    await app(installed, '1.0.0')
    await Bun.write(`${work}/headless/ledger`, '1.1.0')
    await publishExecutable(
        `${work}/headless/ledger`,
        `${work}/updates/linux-x64/app`,
        {
            version: '1.1.0',
            required: false,
            notes: null,
            target: 'linux-x64',
        },
        PRIVATE_KEY,
    )
    using server = Bun.serve({
        port: 0,
        fetch: (request) =>
            new Response(
                Bun.file(`${work}/updates${new URL(request.url).pathname}`),
            ),
    })
    const updater = new NativeUpdater({
        update: String(server.url),
        publicKey: await publicKeyOf(PRIVATE_KEY),
        app: installed,
        version: '1.0.0',
        kind: directoryApp(TARGET),
    })
    const checked = await updater.check()
    expect(checked.outcome === 'refused' ? checked.reason : checked).toContain(
        'is for linux-x64,',
    )
    expect(await Bun.file(`${installed}/ledger`).text()).toBe('1.0.0')
})

// 38.143 — A FOLDER NOTHING CAN BE WRITTEN IN REFUSES BEFORE THE DOWNLOAD, at every poll. THE REVERT: drop
// the `mkdir` ahead of `archive`; the archive is asked for once, and refused only then.
test('an app nothing can be written beside refuses an update without reading its archive — 38.143, 38.352', async () => {
    const beside = `${work}/readOnly`
    await app(`${beside}/Ledger`, '1.0.0')
    await app(`${work}/newer/Ledger`, '1.1.0')
    await publishUpdate(
        `${work}/newer/Ledger`,
        `${work}/readOnlyUpdates/${TARGET}`,
        { version: '1.1.0', required: false, notes: null, target: TARGET },
        PRIVATE_KEY,
    )
    const read: string[] = []
    using server = Bun.serve({
        port: 0,
        fetch(request) {
            const { pathname } = new URL(request.url)
            read.push(pathname.slice(pathname.lastIndexOf('/') + 1))
            return new Response(Bun.file(`${work}/readOnlyUpdates${pathname}`))
        },
    })
    const updater = new NativeUpdater({
        update: String(server.url),
        publicKey: await publicKeyOf(PRIVATE_KEY),
        app: `${beside}/Ledger`,
        version: '1.0.0',
        kind: directoryApp(TARGET),
    })
    await chmod(beside, 0o555)
    try {
        const checked = await updater.check()
        expect(
            checked.outcome === 'refused' ? checked.reason : checked,
        ).toContain('could not be unpacked beside')
        expect(read).toEqual(['latest.json'])
    } finally {
        await chmod(beside, 0o755)
    }
})
