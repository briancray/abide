// 42.16 — A TEST BUILD IS MADE ONCE PER STATE OF THE APP'S SOURCES, and every process asking for that
// state reuses it. Counted rather than timed: a build that ran twice still answers the right
// directory.

import { afterAll, expect, test } from 'bun:test'
import { readdir, utimes } from 'node:fs/promises' // bun exposes no directory listing or mtime write of its own

import { spawned } from '@abide/harness/gate'

import { sharedBuild, sourceHash } from '#server/appBuild.ts'

import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

afterAll(removeTemporaryModules)

// THE REVERT: make `claim` answer true unconditionally — every caller builds, 6 where 1 is due.
test('callers asking for one build at once make it once — 42.16', async () => {
    const builds = temporaryModule({})
    let made = 0
    const build = async (out: string): Promise<void> => {
        made += 1
        await Bun.sleep(100)
        await Bun.write(`${out}/built.txt`, 'built')
    }
    const answered = await Promise.all(
        Array.from({ length: 6 }, () =>
            sharedBuild(builds, 'build-one', build),
        ),
    )
    expect(made).toBe(1)
    expect(new Set(answered)).toEqual(new Set([`${builds}/build-one`]))
    expect(await readdir(builds)).toEqual(['build-one'])
})

// THE REVERT: drop the `holderEnded` takeover — the caller waits on the dead holder's lock forever,
// and the test times out.
test('a lock whose holder has ended is taken over — 42.16', async () => {
    const builds = temporaryModule({})
    const ended = await spawned(['bun', '-e', 'console.log(process.pid)'])
    await Bun.write(`${builds}/build-orphaned.lock`, ended.stdout.trim())
    const out = await sharedBuild(builds, 'build-orphaned', async (staging) => {
        await Bun.write(`${staging}/built.txt`, 'built')
    })
    expect(await Bun.file(`${out}/built.txt`).text()).toBe('built')
}, 5_000)

// THE REVERT: hash the paths and not their bytes — an edited page keeps its key, and the old build
// is served for it.
test("an edit to the app's source is a new build, and no edit is the same one — 42.16", async () => {
    const app = temporaryModule({
        'index.abide': '<main>before</main>',
    })
    const first = await sourceHash(app)
    expect(await sourceHash(app)).toBe(first)
    await Bun.write(`${app}/index.abide`, '<main>after</main>')
    expect(await sourceHash(app)).not.toBe(first)
})

// THE REVERT: drop `TOOLCHAIN_OUTPUTS` from `filesUnder` — rust-analyzer's `lib/target` and Xcode's
// `macos/lib/.build` are hashed, and every write a toolchain makes there is a new build.
test('what a toolchain writes beside the crate or the Swift package is no new build — 38.313', async () => {
    const app = temporaryModule({
        'index.abide': '<main>page</main>',
        'lib/Cargo.toml': '[package]\nname = "crate"\n',
    })
    const first = await sourceHash(app)
    await Bun.write(`${app}/lib/target/debug/crate.d`, 'written by cargo')
    await Bun.write(`${app}/macos/lib/.build/debug.yaml`, 'written by swift')
    expect(await sourceHash(app)).toBe(first)
})

// THE REVERT: leave `bunfig.toml` out of `sourceHash` — a plugin added there keeps the old key.
test("a plugin added to the package's bunfig is a new build — 42.16", async () => {
    const app = temporaryModule({
        'package.json': '{"name":"hashed"}',
        'src/index.abide': '<main>page</main>',
    })
    const first = await sourceHash(`${app}/src`)
    await Bun.write(`${app}/bunfig.toml`, '[serve.static]\nplugins = ["p"]\n')
    expect(await sourceHash(`${app}/src`)).not.toBe(first)
})

// THE REVERT: sweep only after a build, as it once did — a reused build leaves all seven standing.
test('reusing a build keeps only the four most recently asked for — 42.22', async () => {
    const builds = temporaryModule({})
    for (let at = 0; at < 7; at++) {
        await Bun.write(`${builds}/build-${at}/built.txt`, 'built')
        const usedAt = new Date(Date.now() - (7 - at) * 60_000)
        await utimes(`${builds}/build-${at}`, usedAt, usedAt)
    }
    await sharedBuild(builds, 'build-0', async () => {
        throw new Error('a build that exists is reused, not made')
    })
    expect((await readdir(builds)).sort()).toEqual([
        'build-0',
        'build-4',
        'build-5',
        'build-6',
    ])
})
