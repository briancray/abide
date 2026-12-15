// 38.66 — TWO BUILDS INTO ONE `out` DO NOT CLASH. A build stages its bundle and moves each file in
// whole, and removes only what it did not produce that was written before it began — so a chunk a
// concurrent build wrote is left for that build's manifest, and a chunk no build names any more goes.

import { afterAll, expect, test } from 'bun:test'
import { rmSync, utimesSync } from 'node:fs' // bun exposes no sync removal, nor a way to set a file's times, of its own

import { spawned } from '@abide/harness/gate'

import { buildFiles } from '#server/appBuild.ts'

import { appFixture, buildApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

afterAll(removeTemporaryModules)

const PAGE = `<script>
import { reactive } from '@abide/abide'

let count = reactive(0)
</script>

<button onclick={() => { count = count + 1 }}>{count}</button>`

async function manifestNamesExist(out: string): Promise<boolean> {
    const manifest = (await Bun.file(
        buildFiles(out, 'web').manifest,
    ).json()) as {
        entry: string
        chunks: Record<string, string[]>
    }
    const names = [manifest.entry, ...Object.values(manifest.chunks).flat()]
    for (const name of names)
        if (
            !(await Bun.file(
                `${buildFiles(out, 'web').client}/${name}`,
            ).exists())
        )
            return false
    return names.length > 0
}

// THE REVERT: empty `client/` before the bundle, as the build did; `concurrent-1.js` is gone. Drop
// `pruneStale` and `stale-1.js` stands.
test('a build removes the stale chunks and keeps a concurrent build’s — 38.66', async () => {
    const app = appFixture({ 'index.abide': PAGE })
    const out = `${app}/.abide`
    const { client } = buildFiles(out, 'web')
    expect((await buildApp(app)).exitCode).toBe(0)
    const now = Date.now() / 1000
    await Bun.write(`${client}/stale-1.js`, '')
    utimesSync(`${client}/stale-1.js`, now - 60, now - 60)
    await Bun.write(`${client}/concurrent-1.js`, '')
    utimesSync(`${client}/concurrent-1.js`, now + 60, now + 60)
    expect((await buildApp(app)).exitCode).toBe(0)
    expect(await Bun.file(`${client}/stale-1.js`).exists()).toBe(false)
    expect(await Bun.file(`${client}/concurrent-1.js`).exists()).toBe(true)
    expect(await manifestNamesExist(out)).toBe(true)
    expect([
        ...new Bun.Glob('.staging-*').scanSync({
            cwd: out,
            dot: true,
            onlyFiles: false,
        }),
    ]).toEqual([])
}, 60_000)

// A SMOKE TEST, NOT A GATE: the emptying revert above passes it too, both builds landing the same
// bytes last. It is here for the staging — two builds' directories and partial names never collide.
test('two builds of one tree into one out both finish, and what the manifest names is there — 38.66', async () => {
    const app = appFixture({ 'index.abide': PAGE })
    const out = `${app}/.abide`
    const both = await Promise.all([buildApp(app), buildApp(app)])
    expect(both.map((build) => build.exitCode)).toEqual([0, 0])
    expect(await manifestNamesExist(out)).toBe(true)
}, 60_000)

// THE REVERT: drop the `pruneStale` call from `copyPublic`; `gone.txt` stays in the output, and
// a served build answers it after the app removed it.
test('a public file the app removed leaves the output with it — 38.66', async () => {
    const app = appFixture({
        'index.abide': PAGE,
        'public/kept.txt': 'kept',
        'public/gone.txt': 'gone',
    })
    const out = `${app}/.abide`
    expect((await buildApp(app)).exitCode).toBe(0)
    expect(
        await Bun.file(`${buildFiles(out, 'web').published}/gone.txt`).exists(),
    ).toBe(true)
    rmSync(`${app}/public/gone.txt`)
    expect((await buildApp(app)).exitCode).toBe(0)
    expect(
        await Bun.file(`${buildFiles(out, 'web').published}/gone.txt`).exists(),
    ).toBe(false)
    expect(
        await Bun.file(`${buildFiles(out, 'web').published}/kept.txt`).text(),
    ).toBe('kept')
}, 60_000)

// 38.269 — EACH BUILD IN A DIRECTORY OF ITS OWN: building the native build after the web one leaves
// the web build's compilation as it was, so the web build and the native one never serve
// one over the other or rebuild it.
//
// THE REVERT: name `buildFiles`' directory `out` alone; the native build's compilation replaces the
// web one's, which then carries `macos/Card.abide`.
test('building one build leaves the other in place — 38.269', async () => {
    const app = appFixture({
        'index.abide': PAGE,
        'macos/Card.abide': '<p>card</p>',
        'web/About.abide': '<p>about</p>',
    })
    const out = `${app}/.abide`
    // named, since an app with `src/macos/` builds the Mac build when none is (38.267)
    expect((await buildApp(app, out, ['--web'])).exitCode).toBe(0)
    expect((await buildApp(app, out, ['--macos'])).exitCode).toBe(0)
    const filesOf = async (build: 'macos' | 'web') =>
        Object.keys(
            (
                (await Bun.file(buildFiles(out, build).compilation).json()) as {
                    files: Record<string, unknown>
                }
            ).files,
        ).filter((path) => path.includes('/'))
    expect(await filesOf('web')).toEqual(['web/About.abide'])
    expect(await filesOf('macos')).toEqual(['macos/Card.abide'])
}, 60_000)

// 38.323 — SWIFT'S LIBRARIES LOAD FROM A `.app` ALONE, so the Mac build refuses to be an executable
// where the app has a Swift package, before writing anything.
//
// THE REVERT: drop the refusal from `executables` — the build reads the package's sources and
// writes an executable that carries none of its libraries (exit 0, no 38.323).
test('the Mac build is no executable where the app has Swift — 38.323', async () => {
    const app = appFixture({
        'index.abide': PAGE,
        'macos/lib/Package.swift': '// swift-tools-version:5.9',
    })
    const built = await spawned([
        'bun',
        Bun.fileURLToPath(new URL('../bin/abide.ts', import.meta.url)),
        'build',
        '--root',
        app,
        '--out',
        `${app}/.abide/dist`,
        '--macos',
        '--headless',
    ])
    expect(built.exitCode).toBe(1)
    expect(built.stderr).toContain('RULEBOOK 38.323')
}, 60_000)
