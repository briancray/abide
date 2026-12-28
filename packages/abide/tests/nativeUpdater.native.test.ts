// 38.142-38.147 — A NATIVE APP UPDATING ITSELF, apart from the window: what `abide build`
// publishes, served as a host would, read back by the updater an installed copy runs. A fake `.app`
// is a directory with an `Info.plist` — what the updater moves is the directory, not what runs. And
// 38.78, 38.87 — the one real `.app` below, and the names `abide build` gives it.

import { afterAll, expect, test } from 'bun:test'
import { chmod, rm, stat, utimes } from 'node:fs/promises' // bun exposes no mode change, removal, directory stat or date change of its own
import { dirname } from 'node:path' // bun exposes no path helpers of its own

import { spawned } from '@abide/harness/gate'

import { appOf } from '#server/appOf.ts'
import { isDirectory } from '#server/isDirectory.ts'
import { launcherOf } from '#server/launcherOptions.ts'
import { menuBar, updateItemLabel } from '#server/menuBar.ts'
import { plistValue } from '#server/mergedPlist.ts'
import {
    APP_BUNDLE,
    CHECK_INTERVAL,
    type Checked,
    NativeUpdater,
    NUDGE_INTERVAL,
    RETRY_INTERVAL,
} from '#server/NativeUpdater.ts'
import { ran } from '#server/ran.ts'
import {
    newUpdateKey,
    publicKeyOf,
    publishUpdate,
    updateKey,
} from '#server/updateFeed.ts'
import { log } from '#shared/log.ts'

import { BIN } from './builtApp.ts'
import { nativeBuild, removeWorkspaces, workspace } from './nativeBuild.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

afterAll(async () => {
    await removeWorkspaces()
    removeTemporaryModules()
})

/** A `.app` at `path` whose `Info.plist` names `version`. */
async function fakeApp(path: string, version: string): Promise<void> {
    await Bun.write(
        `${path}/Contents/Info.plist`,
        `<plist><dict><key>CFBundleShortVersionString</key><string>${version}</string></dict></plist>`,
    )
    await Bun.write(`${path}/Contents/MacOS/CRM`, '#!/bin/sh\n')
}

async function versionAt(app: string): Promise<string | undefined> {
    const file = Bun.file(`${app}/Contents/Info.plist`)
    if (!(await file.exists())) return undefined
    return /<string>([^<]+)<\/string>/.exec(await file.text())?.[1]
}

/** Publishes CRM `version` signed with `privateKey`, serves the folder, and counts each read. */
async function published(
    version: string,
    privateKey: string,
    release: { required?: boolean; notes?: string | null } = {},
) {
    const directory = await workspace()
    await fakeApp(`${directory}/build/CRM.app`, version)
    await publishUpdate(
        `${directory}/build/CRM.app`,
        `${directory}/updates`,
        {
            version,
            required: release.required ?? false,
            notes: release.notes ?? null,
        },
        privateKey,
    )
    const reads: string[] = []
    const server = Bun.serve({
        port: 0,
        hostname: '127.0.0.1',
        fetch(request) {
            const path = new URL(request.url).pathname
            reads.push(path)
            const file = Bun.file(`${directory}${path}`)
            return file
                .exists()
                .then((there) =>
                    there
                        ? new Response(file)
                        : new Response('missing', { status: 404 }),
                )
        },
    })
    return { directory, server, reads, update: `${server.url}updates` }
}

/** An installed CRM `version` that trusts `privateKey`'s public half. */
async function installed(version: string, update: string, privateKey: string) {
    const directory = await workspace()
    const app = `${directory}/Applications/CRM.app`
    await fakeApp(app, version)
    const told: string[] = []
    const updater = new NativeUpdater({
        update,
        publicKey: await publicKeyOf(privateKey),
        app,
        version,
        kind: APP_BUNDLE,
        onStaged: (staged) => told.push(staged?.version ?? 'lost'),
    })
    return { app, updater, told }
}

const outcome = (checked: Checked): string =>
    checked.outcome === 'staged'
        ? `staged ${checked.staged.version}`
        : checked.outcome === 'current'
          ? 'current'
          : `${checked.outcome}: ${checked.reason}`

// The feed's zip is `ditto`'s, which macOS alone has — as it alone has the bundle an update replaces.
const ON_MAC = process.platform === 'darwin'

// THE REVERT is `install` not moving the staged `.app`: no app is left to read after it.
test.skipIf(!ON_MAC)(
    'a newer build is staged, and installed in place of the app — 38.142, 38.144',
    async () => {
        const key = await newUpdateKey()
        const host = await published('1.1.0', key, {
            required: true,
            notes: 'Fixes export.',
        })
        using _ = host.server
        const { app, updater, told } = await installed(
            '1.0.0',
            host.update,
            key,
        )
        const checked = await updater.check()
        expect(outcome(checked)).toBe('staged 1.1.0')
        expect(told).toEqual(['1.1.0'])
        expect(updater.staged?.required).toBe(true)
        expect(updater.staged?.notes).toBe('Fixes export.')
        expect(`before install ${await versionAt(app)}`).toBe(
            'before install 1.0.0',
        )
        expect(await updater.install()).toBe(true)
        expect(`after install ${await versionAt(app)}`).toBe(
            'after install 1.1.0',
        )
        expect(await Bun.file(`${app}.update`).exists()).toBe(false)
    },
)

// THE REVERT is `order(...) <= 0` read as `=== 0`: a feed rolled back to 0.9.0 stages a downgrade,
// and the zip is read.
test.skipIf(!ON_MAC)(
    'a feed naming the same or an older version stages nothing — 38.142',
    async () => {
        const key = await newUpdateKey()
        for (const version of ['1.0.0', '0.9.0']) {
            const host = await published(version, key)
            using _ = host.server
            const { app, updater } = await installed('1.0.0', host.update, key)
            expect(`${version}: ${outcome(await updater.check())}`).toBe(
                `${version}: current`,
            )
            expect(host.reads).toEqual(['/updates/latest.json'])
            expect(await updater.install()).toBe(false)
            expect(await versionAt(app)).toBe('1.0.0')
        }
    },
)

// THE REVERT is `verifiedFeed` answering the feed without verifying it: the rewritten notes, and
// then the other key's build, are staged.
test.skipIf(!ON_MAC)(
    'a feed changed after signing, or signed by another key, is refused — 38.143',
    async () => {
        const key = await newUpdateKey()
        const host = await published('1.1.0', key, { notes: 'Fixes export.' })
        using _ = host.server
        const feed = `${host.directory}/updates/latest.json`
        const signed = await Bun.file(feed).json()
        await Bun.write(feed, JSON.stringify({ ...signed, required: true }))
        const { app, updater } = await installed('1.0.0', host.update, key)
        expect(outcome(await updater.check())).toBe(
            'refused: the update feed is not signed by the key this app was bundled with',
        )
        const stranger = await published('1.1.0', await newUpdateKey())
        using __ = stranger.server
        const trusting = await installed('1.0.0', stranger.update, key)
        expect(outcome(await trusting.updater.check())).toBe(
            'refused: the update feed is not signed by the key this app was bundled with',
        )
        expect(`${updater.staged}, ${trusting.updater.staged}`).toBe(
            'undefined, undefined',
        )
        expect(await versionAt(app)).toBe('1.0.0')
    },
)

// THE REVERT is the digest check dropped: another build zipped under the signed feed's name is
// staged, and installs as 6.6.6.
test.skipIf(!ON_MAC)(
    'a zip that is not the one the feed signed is refused — 38.143',
    async () => {
        const key = await newUpdateKey()
        const host = await published('1.1.0', key)
        using _ = host.server
        const { file } = await Bun.file(
            `${host.directory}/updates/latest.json`,
        ).json()
        const other = `${host.directory}/other/CRM.app`
        await fakeApp(other, '6.6.6')
        await rm(`${host.directory}/updates/${file}`)
        await ran([
            'ditto',
            '-c',
            '-k',
            '--keepParent',
            other,
            `${host.directory}/updates/${file}`,
        ])
        const { app, updater } = await installed('1.0.0', host.update, key)
        expect(outcome(await updater.check())).toBe(
            `refused: ${file} is not the file the update feed signed`,
        )
        await updater.install()
        expect(await versionAt(app)).toBe('1.0.0')
    },
)

// THE REVERT is `install` without its undo: the second rename fails, and no app is left where the
// one that ran was.
test.skipIf(!ON_MAC)(
    'a replacement that fails leaves the app that ran in place — 38.144',
    async () => {
        const key = await newUpdateKey()
        const host = await published('1.1.0', key)
        using _ = host.server
        const { app, updater } = await installed('1.0.0', host.update, key)
        await updater.check()
        await rm(`${app}.update`, { recursive: true })
        await expect(updater.install()).rejects.toThrow()
        await updater.install().catch(() => undefined)
        expect(await versionAt(app)).toBe('1.0.0')
    },
)

// THE REVERT is `check` answering what is staged without reading the feed, as before: 1.2.0 is
// never read, and the restart installs 1.1.0.
test.skipIf(!ON_MAC)(
    'a check after staging reads the feed again, and stages a newer release in place of the staged one — 38.142',
    async () => {
        const key = await newUpdateKey()
        const host = await published('1.1.0', key)
        using _ = host.server
        const { app, updater, told } = await installed(
            '1.0.0',
            host.update,
            key,
        )
        expect(outcome(await updater.check())).toBe('staged 1.1.0')
        host.reads.length = 0
        expect(outcome(await updater.check())).toBe('staged 1.1.0')
        expect(host.reads).toEqual(['/updates/latest.json'])
        await fakeApp(`${host.directory}/build/CRM.app`, '1.2.0')
        await publishUpdate(
            `${host.directory}/build/CRM.app`,
            `${host.directory}/updates`,
            { version: '1.2.0', required: false, notes: null },
            key,
        )
        expect(outcome(await updater.check())).toBe('staged 1.2.0')
        expect(told).toEqual(['1.1.0', '1.2.0'])
        expect(await updater.install()).toBe(true)
        expect(await versionAt(app)).toBe('1.2.0')
    },
)

// THE REVERT is `due` an hour after every check, whatever it found: the feed that could not be read
// is tried again an hour later rather than a minute.
test('a feed that cannot be reached is tried again after a minute, backing off to the hour — 38.142', async () => {
    const { updater } = await installed(
        '1.0.0',
        'http://127.0.0.1:9/updates',
        await newUpdateKey(),
    )
    const waits: number[] = []
    for (let tries = 0; tries < 8; tries += 1) {
        await updater.check()
        waits.push(updater.due - updater.lastChecked)
    }
    expect(waits).toEqual([
        RETRY_INTERVAL,
        2 * RETRY_INTERVAL,
        4 * RETRY_INTERVAL,
        8 * RETRY_INTERVAL,
        16 * RETRY_INTERVAL,
        32 * RETRY_INTERVAL,
        CHECK_INTERVAL,
        CHECK_INTERVAL,
    ])
})

// THE REVERT is `checkWhenDue` reading `due` alone: the app coming to the front an hour short of the
// next check reads nothing.
test('a check is due by the wall clock, and waking or coming to the front brings it to five minutes after the last — 38.142', async () => {
    const { updater } = await installed(
        '1.0.0',
        'http://127.0.0.1:9/updates',
        await newUpdateKey(),
    )
    expect(updater.checkWhenDue(false)).toBeDefined()
    await updater.checking
    updater.due = updater.lastChecked + CHECK_INTERVAL
    const after = (elapsed: number, nudged: boolean): boolean => {
        const checking = updater.checkWhenDue(
            nudged,
            updater.lastChecked + elapsed,
        )
        return checking !== undefined
    }
    expect(after(NUDGE_INTERVAL - 1, true)).toBe(false)
    expect(after(CHECK_INTERVAL - 1, false)).toBe(false)
    expect(after(NUDGE_INTERVAL, true)).toBe(true)
    await updater.checking
})

// THE REVERT is the `logged` line dropped from `check`: nothing in the log says a check ran.
test('every check writes one line naming what it found — 38.142', async () => {
    const { updater } = await installed(
        '1.0.0',
        'http://127.0.0.1:9/updates',
        await newUpdateKey(),
    )
    const before = log.records.get().length
    await updater.check()
    const lines = log.records
        .get()
        .slice(before)
        .filter((record) => record.namespace.endsWith(':update'))
        .map((record) => record.message)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toStartWith(
        '1.0.0: unreachable http://127.0.0.1:9/updates/latest.json could not be read',
    )
})

// THE REVERT: let the clean-up after a failed unpacking throw, and the reason is its own, naming no app.
test.skipIf(!ON_MAC)(
    'an update a read-only folder cannot take is refused naming the folder — 38.143',
    async () => {
        const key = await newUpdateKey()
        const host = await published('1.1.0', key)
        using _ = host.server
        const { app, updater, told } = await installed(
            '1.0.0',
            host.update,
            key,
        )
        const folder = app.slice(0, app.lastIndexOf('/'))
        // A staging folder left there, which a folder nothing can be written to will not let go of.
        await Bun.write(`${app}.update/left`, '')
        await chmod(folder, 0o555)
        try {
            expect(outcome(await updater.check())).toStartWith(
                `refused: the update could not be unpacked beside ${app}: `,
            )
            expect(told).toEqual([])
        } finally {
            await chmod(folder, 0o755)
        }
    },
)

test('a feed that cannot be reached stages nothing and is not a refusal — 38.142', async () => {
    const key = await newUpdateKey()
    const { updater } = await installed(
        '1.0.0',
        'http://127.0.0.1:9/updates',
        key,
    )
    expect((await updater.check()).outcome).toBe('unreachable')
})

// 38.333 — A FEED REFUSED TO THIS CALLER IS NO UPDATE: an `allowInstall` saying no, or nothing kept,
// is neither shown as a failure nor tried again a minute later. THE REVERT: drop the
// `REFUSED_STATUSES` test from `checked`; each reads `unreachable`, due a minute later.
test('a feed answering 401, 403 or 404 is no update, read again in an hour — 38.333', async () => {
    for (const status of [401, 403, 404]) {
        using server = Bun.serve({
            port: 0,
            hostname: '127.0.0.1',
            fetch: () => new Response('no', { status }),
        })
        const { updater } = await installed(
            '1.0.0',
            `${server.url}updates`,
            await newUpdateKey(),
        )
        expect(outcome(await updater.check())).toBe('current')
        expect(updater.due - updater.lastChecked).toBe(CHECK_INTERVAL)
    }
})

// 38.292, 38.330 — A FEED `ABIDE_URL`'S ACCOUNT SAYS IS NOT KEPT IS NOT READ, and is asked again at
// the next check. THE REVERT: drop the `offered` test from `checked`; the feed is read.
test('a feed whose web build keeps no release is not read, and is asked again each check — 38.292, 38.330', async () => {
    const reads: string[] = []
    using server = Bun.serve({
        port: 0,
        hostname: '127.0.0.1',
        fetch(request) {
            reads.push(new URL(request.url).pathname)
            return new Response('missing', { status: 404 })
        },
    })
    const key = await newUpdateKey()
    const { app } = await installed('1.0.0', `${server.url}updates`, key)
    let asked = 0
    let keeps = false
    const updater = new NativeUpdater({
        update: `${server.url}updates`,
        publicKey: await publicKeyOf(key),
        app,
        version: '1.0.0',
        kind: APP_BUNDLE,
        offered: async () => {
            asked += 1
            return keeps
        },
    })
    expect(outcome(await updater.check())).toBe('current')
    expect(reads).toEqual([])
    keeps = true
    await updater.check()
    expect(asked).toBe(2)
    expect(reads).toEqual(['/updates/latest.json'])
})

test('an update reads the app it replaces off the executable inside it', () => {
    expect(appOf('/Applications/CRM.app/Contents/MacOS/CRM')).toBe(
        '/Applications/CRM.app',
    )
    expect(appOf('/usr/local/bin/crm')).toBeUndefined()
})

// THE REVERT is `updateKey` making a key on every call: the second bundle signs with a key no
// installed copy trusts.
test('the first bundle makes the key, and every one after it reuses it — 38.147', async () => {
    const given = process.env.ABIDE_UPDATE_KEY
    const keys = `${await workspace()}/update-keys`
    delete process.env.ABIDE_UPDATE_KEY
    try {
        const first = await updateKey('crm', keys)
        const second = await updateKey('crm', keys)
        expect(first.made).toBe(`${keys}/crm.key`)
        expect(second.made).toBeUndefined()
        expect(second.privateKey).toBe(first.privateKey)
        // Owner read and write alone.
        const { mode } = await Bun.file(`${keys}/crm.key`).stat()
        expect((mode & 0o777).toString(8)).toBe('600')
        process.env.ABIDE_UPDATE_KEY = await newUpdateKey()
        expect((await updateKey('crm', keys)).privateKey).toBe(
            process.env.ABIDE_UPDATE_KEY,
        )
    } finally {
        if (given === undefined) delete process.env.ABIDE_UPDATE_KEY
        else process.env.ABIDE_UPDATE_KEY = given
    }
})

// THE REVERT is `defaultMenu` adding the item whatever `update` is: the app with no feed shows
// Check for Updates… too. 38.284 — the command line and Claude Code items stand in every app's; THE
// REVERT: drop them from `defaultMenu`, and neither role is listed.
test("the update role stands under the app's name only where onLauncher names a feed — 38.149, 38.284, 38.294", () => {
    const roles = (update: string | undefined): string => {
        const [application] = menuBar('CRM', [], {
            connect: true,
            update,
            login: undefined,
            develop: undefined,
            dockFollowsWindow: false,
        })
        if (application === undefined || application === 'separator') return ''
        return (application.items ?? [])
            .map((item) => (item === 'separator' ? '—' : (item.role ?? '')))
            .join(' ')
    }
    expect(roles(undefined)).toBe(
        'about — installCommandLine registerMcp — hide hideOthers showAll — quit',
    )
    expect(roles('Check for Updates…')).toBe(
        'about update — installCommandLine registerMcp — hide hideOthers showAll — quit',
    )
    // 38.294 — the login item beside them, where there is a label for it. THE REVERT: drop it from
    // `defaultMenu`; no `login` role is listed.
    const [application] = menuBar('CRM', [], {
        connect: true,
        update: undefined,
        login: 'Log In to crm.example.com…',
        develop: undefined,
        dockFollowsWindow: false,
    })
    if (application === undefined || application === 'separator')
        throw new Error('no application menu')
    expect(application.items).toContainEqual({
        label: 'Log In to crm.example.com…',
        role: 'login',
    })
})

// 38.149, 38.330 — THE UPDATE ITEM STANDS WHERE THE FEED IS OFFERED, and a staged update's restart
// stands whatever the account says. THE REVERT: drop the `offered` test from `updateItemLabel`; the
// app whose web build keeps no release shows Check for Updates….
test('the update item stands where the feed is offered, or an update is staged — 38.149, 38.330', () => {
    expect(updateItemLabel(undefined)).toBeUndefined()
    expect(updateItemLabel({ staged: undefined, offered: true })).toBe(
        'Check for Updates…',
    )
    expect(
        updateItemLabel({ staged: undefined, offered: false }),
    ).toBeUndefined()
    expect(
        updateItemLabel({ staged: { version: '1.2.0' }, offered: false }),
    ).toBe('Restart to Install 1.2.0')
})

test('onLauncher takes an update address, and refuses one that is not a URL — 38.80', () => {
    expect(
        launcherOf({ update: 'https://crm.example.com/updates' }),
    ).toMatchObject({
        update: 'https://crm.example.com/updates',
    })
    expect(launcherOf({}) as { update: unknown }).toMatchObject({
        update: undefined,
    })
    expect(launcherOf({ update: 'crm updates' })).toContain(
        '`update` is not a launcher option, or "crm updates" is not a value it takes',
    )
})

// 38.78, 38.87 — THE APP IS SHOWN BY ITS `ABIDE_APP_NAME` and kept by its package's name: the bundle's
// name, its display name and the `.app` are `Faster`, read from the `onConfig` its root layout files
// as `abide build` runs — past a schema that requires what only the start form supplies — and the
// executable and the identifier the platform keeps the app's state under stay `faster-app`. THE
// REVERT: name `infoPlist` and `out` by `executableName(identity.name)`, as before; the bundle is
// `faster-app.app` and its name `faster-app`. 38.194 — and it names the reasons the camera, the
// microphone and the location are asked for: WebKit leaves `navigator.mediaDevices` undefined in
// a bundle that names none. THE REVERT: drop the three entries from `infoPlist`; the camera's
// reason reads undefined. 38.218, 38.219 — with no identity named, signed ad hoc and said so. THE
// REVERT: drop the warning; `signed ad hoc` is not in what it says.
//
// 38.270, 38.271 — GIVEN NEITHER `--macos` NOR `--web`, AN APP WITH A NATIVE BUILD GETS BOTH, each
// in its own directory of `dist` (38.46). THE REVERT: answer `['macos']` alone from `buildsNamed`;
// `dist/web/faster-app` is not there.
test.skipIf(process.platform !== 'darwin')(
    'abide build names the bundle by ABIDE_APP_NAME and keeps its executable and identifier, signed ad hoc where no identity is named, and writes the web build beside it — 38.78, 38.87, 38.194, 38.218, 38.219, 38.270, 38.271',
    async () => {
        const app = temporaryModule({
            'package.json': JSON.stringify({
                name: '@acme/faster-app',
                version: '1.2.3',
                type: 'module',
            }),
            'src/index.abide': '<main>board</main>',
            'src/layout.abide': `<script server>
import { onConfig } from '@abide/abide/server'

onConfig(() => ({ ABIDE_APP_NAME: 'Faster' }), {
    schema: {
        '~standard': {
            version: 1,
            vendor: 'test',
            validate: (value) =>
                value.API_KEY === undefined
                    ? { issues: [{ message: 'API_KEY is required' }] }
                    : { value },
        },
    },
})
</script>

<slot />
`,
            'src/macos/settings.abide': '<main>settings</main>',
        })
        const into = `${app}/dist/macos`
        const built = await spawned(
            ['bun', BIN, 'build', '--root', `${app}/src`],
            {
                cwd: await workspace(),
                env: {
                    ...process.env,
                    ABIDE_UPDATE_KEY: await newUpdateKey(),
                    ABIDE_SIGN_IDENTITY: undefined,
                },
            },
        )
        expect(built.stderr).not.toContain('error')
        expect(built.exitCode).toBe(0)
        // 38.218, 38.219 — no identity named: ad hoc, and said so.
        expect(built.stderr).toContain('signed ad hoc')
        const signature = await spawned([
            'codesign',
            '--display',
            '--verbose=2',
            `${into}/Faster.app`,
        ])
        expect(signature.stderr).toContain('Signature=adhoc')
        const plist = await Bun.file(
            `${into}/Faster.app/Contents/Info.plist`,
        ).text()
        const entry = (key: string): string | undefined =>
            new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(
                plist,
            )?.[1]
        expect(entry('CFBundleName')).toBe('Faster')
        for (const [key, use] of [
            ['NSCameraUsageDescription', 'the camera'],
            ['NSMicrophoneUsageDescription', 'the microphone'],
            ['NSLocationUsageDescription', 'your location'],
            ['NSLocationWhenInUseUsageDescription', 'your location'],
        ])
            expect(entry(key as string)).toBe(
                `Faster uses ${use} when a page of it asks.`,
            )
        expect(entry('CFBundleDisplayName')).toBe('Faster')
        expect(entry('CFBundleExecutable')).toBe('faster-app')
        expect(entry('CFBundleIdentifier')).toBe('abide.app.faster-app')
        expect(
            await Bun.file(
                `${into}/Faster.app/Contents/MacOS/faster-app`,
            ).exists(),
        ).toBe(true)
        expect(await Bun.file(`${app}/dist/web/faster-app`).exists()).toBe(true)
    },
)

// 38.218 — THE IDENTITY NAMED IS THE ONE SIGNED WITH: one no keychain holds fails the build, naming
// it. THE REVERT: sign with `-` whatever `ABIDE_SIGN_IDENTITY` names; the build passes, exit 0.
test.skipIf(process.platform !== 'darwin')(
    'abide build signs with the identity ABIDE_SIGN_IDENTITY names — 38.218',
    async () => {
        const app = temporaryModule({
            'package.json': JSON.stringify({
                name: 'signed-app',
                version: '1.0.0',
                type: 'module',
            }),
            'src/index.abide': '<main>board</main>',
        })
        const built = await spawned(
            ['bun', BIN, 'build', '--macos', '--root', `${app}/src`],
            {
                cwd: await workspace(),
                env: {
                    ...process.env,
                    ABIDE_UPDATE_KEY: await newUpdateKey(),
                    ABIDE_SIGN_IDENTITY: 'abide no such identity',
                },
            },
        )
        expect(built.exitCode).toBe(1)
        expect(built.stderr).toContain('abide no such identity')
    },
)

const PROFILE = `${import.meta.dir}/fixtures/native/acme.provisionprofile`

/** `abide build --macos` on a fresh app holding `files`. */
async function nativeBuildOf(
    files: Record<string, string>,
    environment: Record<string, string | undefined>,
    out: string,
    flags: string[] = [],
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
    const app = temporaryModule({
        'package.json': JSON.stringify({
            name: 'plist-app',
            version: '1.0.0',
            type: 'module',
        }),
        'src/index.abide': '<main>board</main>',
        ...files,
    })
    return nativeBuild(app, out, flags, environment)
}

function plistOf(body: string): string {
    return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>${body}</dict></plist>`
}

// 38.225, 38.228, 38.229 — THE AUTHOR'S KEYS STAND OVER ABIDE'S, and abide's stand where the author
// names none: the identifier and the camera's reason are the author's, the executable and the
// microphone's reason abide's; the entitlements keep the JIT, turn library validation back on as the
// author asks, and add the network; the runtime is hardened; the profile is inside the signature.
// Written to a path with a space, which `PlistBuddy`'s command line splits unquoted. THE REVERT:
// write `infoPlist` alone as before; the identifier stays `abide.app.plist-app`, which the profile
// does not take, and the build exits 1. THE REVERT: drop `--options runtime`; the flags read
// `0x2(adhoc)`, with no `runtime`.
test.skipIf(process.platform !== 'darwin')(
    'abide build merges src/macos/lib/Info.plist and entitlements.plist over its own, hardens the runtime and embeds the profile — 38.225, 38.228, 38.229',
    async () => {
        const out = `${await workspace()}/macos/plist-app.app`
        const built = await nativeBuildOf(
            {
                'src/macos/lib/Info.plist': plistOf(
                    `<key>CFBundleIdentifier</key><string>com.acme.faster</string>
<key>NSCameraUsageDescription</key><string>Scans receipts.</string>
<key>LSApplicationCategoryType</key><string>public.app-category.finance</string>`,
                ),
                'src/macos/lib/entitlements.plist': plistOf(
                    `<key>com.apple.security.cs.disable-library-validation</key><false/>
<key>com.apple.security.network.client</key><true/>`,
                ),
            },
            { ABIDE_PROVISIONING_PROFILE: PROFILE },
            out,
        )
        expect(built.stderr).not.toContain('error')
        expect(built.exitCode).toBe(0)
        const read = (key: string): Promise<string> =>
            plistValue(`${out}/Contents/Info.plist`, key)
        expect(await read('CFBundleIdentifier')).toBe('com.acme.faster')
        expect(await read('NSCameraUsageDescription')).toBe('Scans receipts.')
        expect(await read('LSApplicationCategoryType')).toBe(
            'public.app-category.finance',
        )
        expect(await read('CFBundleExecutable')).toBe('plist-app')
        expect(await read('NSMicrophoneUsageDescription')).toBe(
            'plist-app uses the microphone when a page of it asks.',
        )
        const entitlements = await ran([
            'codesign',
            '--display',
            '--entitlements',
            '-',
            '--xml',
            out,
        ])
        const entitled = (key: string): string | undefined =>
            new RegExp(`<key>${key}</key>\\s*<(true|false)/>`).exec(
                entitlements,
            )?.[1]
        expect(entitled('com.apple.security.cs.allow-jit')).toBe('true')
        expect(
            entitled('com.apple.security.cs.disable-library-validation'),
        ).toBe('false')
        expect(entitled('com.apple.security.network.client')).toBe('true')
        expect(entitled('com.apple.security.device.camera')).toBe('true')
        const signature = await spawned([
            'codesign',
            '--display',
            '--verbose=2',
            out,
        ])
        expect(signature.stderr).toMatch(/flags=0x\w+\(adhoc,runtime\)/)
        expect(
            await Bun.file(
                `${out}/Contents/embedded.provisionprofile`,
            ).exists(),
        ).toBe(true)
        expect(
            (await spawned(['codesign', '--verify', '--strict', out])).exitCode,
        ).toBe(0)
        expect(await Bun.file(`${out}.entitlements`).exists()).toBe(false)
    },
)

// 38.226, 38.227, 38.230, 38.231 — WHAT abide CANNOT SIGN IS REFUSED, naming what is wrong, and
// nothing is compiled. THE REVERT: drop `RESERVED_PLIST_KEYS` from the merge; the version case
// exits 0.
test.skipIf(process.platform !== 'darwin')(
    'abide build refuses a reserved key, a plist with no dictionary, a missing profile and one for another bundle — 38.226, 38.227, 38.230, 38.231',
    async () => {
        const cases: [
            Record<string, string>,
            Record<string, string>,
            string,
        ][] = [
            [
                {
                    'src/macos/lib/Info.plist': plistOf(
                        '<key>CFBundleVersion</key><string>9</string>',
                    ),
                },
                {},
                'sets CFBundleVersion',
            ],
            [
                {
                    'src/macos/lib/entitlements.plist':
                        '<plist version="1.0"><array/></plist>',
                },
                {},
                'entitlements.plist holds no dictionary',
            ],
            [
                {},
                { ABIDE_PROVISIONING_PROFILE: '/no/such.provisionprofile' },
                '/no/such.provisionprofile, and there is no such file',
            ],
            [
                {},
                { ABIDE_PROVISIONING_PROFILE: PROFILE },
                'is for com.acme.*, and the bundle identifier is abide.app.plist-app',
            ],
        ]
        for (const [files, environment, says] of cases) {
            const out = `${await workspace()}/macos/plist-app.app`
            const built = await nativeBuildOf(files, environment, out)
            expect(built.stderr).toContain(says)
            expect(built.exitCode).toBe(1)
            expect(
                await Bun.file(`${out}/Contents/MacOS/plist-app`).exists(),
            ).toBe(false)
        }
    },
    240_000,
)

/**
 * A directory to put first on `PATH`, standing in for the two tools no Mac without a Developer ID
 * and an Apple account can run for real: `codesign`, which logs what it was asked and signs ad hoc in
 * the identity's place, and `xcrun`, whose `notarytool` answers `status` and whose `stapler` leaves a
 * mark in the bundle. Both log a line per call to `log`.
 */
async function standIns(
    status: string,
): Promise<{ path: string; log: string }> {
    const path = await workspace()
    const log = `${path}/calls.log`
    await Bun.write(
        `${path}/codesign`,
        `#!/bin/bash
echo "codesign $*" >> "${log}"
args=()
while [ $# -gt 0 ]; do
  case "$1" in
    --timestamp) ;;
    --sign) args+=(--sign -); shift ;;
    *) args+=("$1") ;;
  esac
  shift
done
exec /usr/bin/codesign "\${args[@]}"
`,
    )
    await Bun.write(
        `${path}/xcrun`,
        `#!/bin/bash
echo "xcrun $*" >> "${log}"
if [ "$1" = notarytool ]; then
  [ -f "$3" ] || { echo "no submission at $3" >&2; exit 1; }
  echo '{"id":"abc-123","status":"${status}","message":"done"}'
  [ "${status}" = Accepted ]
  exit $?
fi
[ "$1" = stapler ] && touch "$3/Contents/stapled"
`,
    )
    await ran(['chmod', '+x', `${path}/codesign`, `${path}/xcrun`])
    return { path: `${path}:${process.env.PATH}`, log }
}

// 38.239, 38.242 — NOTARIZED AND STAPLED BEFORE THE ZIP: every signature an identity makes carries a
// secure timestamp, the signed bundle is submitted as a zip with the profile named, and the update
// holds the stapled bundle. THE REVERT: staple after `publishUpdate`; the zip lists no `stapled`.
// THE REVERT: drop the `--timestamp` push; no codesign line names it.
test.skipIf(process.platform !== 'darwin')(
    'abide build notarizes the signed .app with ABIDE_NOTARY_PROFILE and staples it before the update is zipped — 38.239, 38.242',
    async () => {
        const tools = await standIns('Accepted')
        const out = `${await workspace()}/macos/plist-app.app`
        const built = await nativeBuildOf(
            {},
            {
                PATH: tools.path,
                ABIDE_SIGN_IDENTITY:
                    'Developer ID Application: Acme (ABCDE12345)',
                ABIDE_NOTARY_PROFILE: 'acme-notary',
            },
            out,
        )
        expect(built.stderr).toBe('')
        expect(built.exitCode).toBe(0)
        const calls = (await Bun.file(tools.log).text()).trim().split('\n')
        const signings = calls.filter((call) => call.startsWith('codesign '))
        expect(signings.length).toBeGreaterThan(0)
        for (const signing of signings) {
            expect(signing).toContain('--timestamp')
            expect(signing).toContain(
                '--sign Developer ID Application: Acme (ABCDE12345)',
            )
        }
        const notarizing = calls.slice(signings.length)
        expect(notarizing[0]).toBe(
            `xcrun notarytool submit ${out}.notarize.zip --keychain-profile acme-notary --wait --output-format json`,
        )
        expect(notarizing[1]).toBe(`xcrun stapler staple ${out}`)
        expect(await Bun.file(`${out}.notarize.zip`).exists()).toBe(false)
        const zipped = await ran([
            'unzip',
            '-l',
            `${dirname(out)}/updates/plist-app-1.0.0.zip`,
        ])
        expect(zipped).toContain('plist-app.app/Contents/stapled')
    },
)

// 38.241 — A REJECTED SUBMISSION FAILS THE BUILD, naming the submission and how to read why, and no
// update is written. THE REVERT: return `undefined` whatever the status; the build exits 0.
test.skipIf(process.platform !== 'darwin')(
    'abide build refuses an .app the notary service does not accept, naming the submission — 38.241',
    async () => {
        const tools = await standIns('Invalid')
        const out = `${await workspace()}/macos/plist-app.app`
        const built = await nativeBuildOf(
            {},
            {
                PATH: tools.path,
                ABIDE_SIGN_IDENTITY:
                    'Developer ID Application: Acme (ABCDE12345)',
                ABIDE_NOTARY_PROFILE: 'acme-notary',
            },
            out,
        )
        expect(built.stderr).toContain(
            'the notary service answered Invalid for submission abc-123. `xcrun notarytool log abc-123 --keychain-profile acme-notary` reads why.',
        )
        expect(built.exitCode).toBe(1)
        expect(await Bun.file(tools.log).text()).not.toContain('stapler')
        expect(await isDirectory(`${dirname(out)}/updates`)).toBe(false)
    },
)

// 38.243 — UNSIGNED, FOR A SIGNER OF THE AUTHOR'S OWN: the bundle carries no signature of its own,
// the entitlements it would be signed with stand beside it, and no update is written. THE REVERT:
// drop the `--unsigned` return; `_CodeSignature` stands and the entitlements file is removed.
//
// 38.78 — OVER AN EARLIER BUILD, nothing of which is left, its date included. THE REVERT: drop the
// `rm` from `macBundle`; the resource stands, and the `.app` is dated 2001.
test.skipIf(process.platform !== 'darwin')(
    'abide build --unsigned writes the .app unsigned, its entitlements beside it and no update, over an earlier build — 38.78, 38.243',
    async () => {
        const out = `${await workspace()}/macos/plist-app.app`
        const left = `${out}/Contents/Resources/left.txt`
        await Bun.write(left, 'an earlier build')
        const earlier = new Date('2001-01-01T00:00:00Z')
        await utimes(out, earlier, earlier)
        const built = await nativeBuildOf({}, {}, out, ['--unsigned'])
        expect(built.stderr).toBe('')
        expect(built.exitCode).toBe(0)
        expect(await isDirectory(`${out}/Contents/_CodeSignature`)).toBe(false)
        expect(await Bun.file(`${out}.entitlements`).text()).toContain(
            'com.apple.security.cs.allow-jit',
        )
        expect(await isDirectory(`${dirname(out)}/updates`)).toBe(false)
        expect({
            left: await Bun.file(left).exists(),
            year: (await stat(out)).mtime.getFullYear(),
        }).toEqual({ left: false, year: new Date().getFullYear() })
    },
)

// 38.240, 38.244 — WHAT CANNOT HAPPEN IS REFUSED BEFORE THE BUILD: a notary profile with nothing to
// sign by, and --unsigned beside a variable naming what abide would sign or notarize with. THE
// REVERT: drop the `--unsigned` check; the identity case exits 0.
test.skipIf(process.platform !== 'darwin')(
    'abide build refuses notarizing an ad hoc signature, and --unsigned beside a signing variable — 38.240, 38.244',
    async () => {
        const cases: [Record<string, string>, string[], string][] = [
            [
                { ABIDE_NOTARY_PROFILE: 'acme-notary' },
                [],
                'the notary service takes no app signed ad hoc',
            ],
            [
                { ABIDE_SIGN_IDENTITY: 'Developer ID Application: Acme' },
                ['--unsigned'],
                'ABIDE_SIGN_IDENTITY names what abide would sign or notarize it with',
            ],
            [
                { ABIDE_NOTARY_PROFILE: 'acme-notary' },
                ['--unsigned'],
                'ABIDE_NOTARY_PROFILE names what abide would sign or notarize it with',
            ],
        ]
        for (const [environment, flags, says] of cases) {
            const out = `${await workspace()}/macos/plist-app.app`
            const built = await nativeBuildOf({}, environment, out, flags)
            expect(built.stderr).toContain(says)
            expect(built.exitCode).toBe(1)
            expect(await isDirectory(out)).toBe(false)
        }
    },
)
