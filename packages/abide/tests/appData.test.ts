// 38.299-38.304 — AN APP'S DATA FOLDER TAKEN AND REPLACED WHOLE: the snapshot, the pull and the clear
// `abide data` and `abide dev`'s Develop menu do, over folders of this test's own — never an app's.

import { Database } from 'bun:sqlite'
import { afterAll, expect, test } from 'bun:test'
import { rm } from 'node:fs/promises' // bun exposes no recursive removal of its own
import { tmpdir } from 'node:os' // bun exposes no temporary directory of its own

import {
    backupOf,
    clearData,
    developed,
    keepSnapshot,
    pulledSnapshot,
    snapshotEntry,
    takeSnapshot,
} from '#server/appData.ts'

const ROOT = `${tmpdir()}/abide-app-data-${Bun.randomUUIDv7()}`

afterAll(() => rm(ROOT, { recursive: true, force: true }))

/** A data folder holding a note and a database in WAL mode with one row it has not checkpointed. */
async function folderWithData(
    name: string,
): Promise<{ dir: string; db: Database }> {
    const dir = `${ROOT}/${name}`
    await Bun.write(`${dir}/notes/today.txt`, 'kept')
    const db = new Database(`${dir}/app.db`, { create: true })
    db.run('PRAGMA journal_mode = WAL')
    db.run('CREATE TABLE rows (value TEXT)')
    db.run("INSERT INTO rows VALUES ('written')")
    return { dir, db }
}

// 38.300 — EVERY FILE, EACH DATABASE COPIED WHOLE while it is open, its side files left out. THE
// REVERT: read a database as any other file in `takeSnapshot`; the copy misses the row still in the
// WAL, and the side files travel with it.
test('a snapshot holds every file, and each database whole while it is open — 38.300', async () => {
    const { dir, db } = await folderWithData('snapshot')
    const form = await takeSnapshot(dir)
    expect([...form.keys()].sort()).toEqual(['app.db', 'notes/today.txt'])
    await keepSnapshot(`${ROOT}/snapshot-copy`, form)
    const copy = new Database(`${ROOT}/snapshot-copy/app.db`, {
        readonly: true,
    })
    expect(copy.query('SELECT value FROM rows').all()).toEqual([
        { value: 'written' },
    ])
    copy.close()
    db.close()
})

// 38.300 — A FILE GONE BETWEEN THE LISTING AND THE READ IS LEFT OUT, NOT THE REST: one ENOENT used to
// end the scan, so every file after it was missing from the snapshot. THE REVERT: rethrow ENOENT in
// `snapshotEntry`; the missing file throws rather than answering undefined.
test('a file gone before it is read is left out of the snapshot, and the rest are kept — 38.300', async () => {
    const dir = `${ROOT}/gone`
    await Bun.write(`${dir}/kept.txt`, 'kept')
    expect(await snapshotEntry(dir, 'gone.txt')).toBeUndefined()
    const entry = await snapshotEntry(dir, 'kept.txt')
    expect(await entry?.text()).toBe('kept')
})

// 38.301, 38.299 — REPLACED, NEVER MERGED, and what was there kept as the one backup. THE REVERT: drop
// the rename to `backupOf` in `replaced`; nothing is kept, and the old file is lost.
test('a pull and a clear replace the folder, keeping what it held as its backup — 38.299, 38.301', async () => {
    const dir = `${ROOT}/replaced`
    await Bun.write(`${dir}/old.txt`, 'before')
    const form = new FormData()
    form.append('new.txt', new File(['after'], 'new.txt'))
    await keepSnapshot(dir, form)
    expect(await Bun.file(`${dir}/new.txt`).text()).toBe('after')
    expect(await Bun.file(`${dir}/old.txt`).exists()).toBe(false)
    expect(await Bun.file(`${backupOf(dir)}/old.txt`).text()).toBe('before')
    await clearData(dir)
    expect(await Bun.file(`${dir}/new.txt`).exists()).toBe(false)
    expect(await Bun.file(`${backupOf(dir)}/new.txt`).text()).toBe('after')
    // One backup: the clear replaced the pull's.
    expect(await Bun.file(`${backupOf(dir)}/old.txt`).exists()).toBe(false)
})

// 38.301 — A SNAPSHOT NAMING A PATH OUTSIDE THE FOLDER is refused, and the folder left as it was. THE
// REVERT: drop the `isBelow` test; `../escaped.txt` is written beside the folder.
test('a snapshot naming a path outside the folder is refused — 38.301', async () => {
    const dir = `${ROOT}/guarded`
    await Bun.write(`${dir}/stays.txt`, 'here')
    const form = new FormData()
    form.append('../escaped.txt', new File(['out'], 'escaped.txt'))
    await expect(keepSnapshot(dir, form)).rejects.toThrow('38.301')
    expect(await Bun.file(`${ROOT}/escaped.txt`).exists()).toBe(false)
    expect(await Bun.file(`${dir}/stays.txt`).text()).toBe('here')
})

/** A stand-in for `fetch` answering every address with `answer`. */
function answering(answer: () => Response): typeof fetch {
    return (async () => answer()) as unknown as typeof fetch
}

// 38.300, 38.303 — A SNAPSHOT PULLED FROM A SERVER is refused where it answers none, or is of the other
// build. THE REVERT: drop the `abide-build` test from `pulledSnapshot`; the web build's data is
// pulled into the native one.
test('a pulled snapshot is refused where none is answered, or it is the other build’s of a split app — 38.300, 38.303', async () => {
    const snapshot = (build: string) => () => {
        const form = new FormData()
        form.append('a.txt', new File(['a'], 'a.txt'))
        return new Response(form, { headers: { 'abide-build': build } })
    }
    expect([
        ...(
            await pulledSnapshot(
                'http://app.test',
                'web',
                true,
                answering(snapshot('web')),
            )
        ).keys(),
    ]).toEqual(['a.txt'])
    await expect(
        pulledSnapshot(
            'http://app.test',
            'macos',
            true,
            answering(snapshot('web')),
        ),
    ).rejects.toThrow('38.303')
    await expect(
        pulledSnapshot(
            'http://app.test',
            'web',
            true,
            answering(() => new Response('Not Found', { status: 404 })),
        ),
    ).rejects.toThrow('38.300')
})

// 38.303 — WHERE THE BUILDS ANSWER ALIKE, EITHER BUILD'S DATA IS THIS ONE'S: the web build `APP_URL`
// serves is what Pull from Production and `abide data pull --from` read into the Mac build. THE
// REVERT: refuse another build's snapshot whatever `split` says; both pulls below throw 38.303.
test('an app whose builds answer alike pulls the other build’s snapshot, from the command and the Develop menu — 38.303, 38.304', async () => {
    const form = new FormData()
    form.append('pulled.txt', new File(['from production'], 'pulled.txt'))
    const server = Bun.serve({
        port: 0,
        hostname: '127.0.0.1',
        fetch: () => new Response(form, { headers: { 'abide-build': 'web' } }),
    })
    try {
        const production = `http://127.0.0.1:${server.port}`
        expect([
            ...(await pulledSnapshot(production, 'macos', false)).keys(),
        ]).toEqual(['pulled.txt'])
        const dev = `${ROOT}/production-dev`
        await developed(
            'pullProduction',
            { dev, installed: `${ROOT}/production-installed`, production },
            () => {},
        )
        expect(await Bun.file(`${dev}/pulled.txt`).text()).toBe(
            'from production',
        )
    } finally {
        await server.stop(true)
    }
})

// 38.299, 38.304 — THE DEVELOP MENU NEVER TOUCHES THE INSTALLED APP'S FOLDER, and stops the app only
// once it has what replaces the folder. THE REVERT: drop the `dev === installed` test from
// `developed`; Clear Data empties the installed app's data.
test('the Develop menu refuses a folder the installed app keeps too, and pulls from the installed app — 38.299, 38.304', async () => {
    let stopped = 0
    const stop = () => {
        stopped += 1
    }
    const shared = `${ROOT}/shared`
    await Bun.write(`${shared}/real.txt`, 'real')
    await expect(
        developed(
            'clearData',
            { dev: shared, installed: shared, production: undefined },
            stop,
        ),
    ).rejects.toThrow('38.299')
    expect(await Bun.file(`${shared}/real.txt`).text()).toBe('real')
    const installed = `${ROOT}/installed`
    await Bun.write(`${installed}/real.txt`, 'from the installed app')
    const dev = `${ROOT}/dev`
    const told = await developed(
        'pullInstalled',
        { dev, installed, production: undefined },
        stop,
    )
    expect(told).toContain(backupOf(dev))
    expect(await Bun.file(`${dev}/real.txt`).text()).toBe(
        'from the installed app',
    )
    expect(stopped).toBe(1)
    await expect(
        developed(
            'pullProduction',
            { dev, installed, production: undefined },
            stop,
        ),
    ).rejects.toThrow('pullProduction')
})
