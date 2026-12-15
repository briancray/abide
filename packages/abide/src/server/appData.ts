// 38.298-38.303 — AN APP'S DATA FOLDER, TAKEN AND REPLACED WHOLE: what `/__abide/snapshot` answers,
// what `abide data` and `abide dev`'s Develop menu clear and pull into.
//
// A SNAPSHOT IS A FORM, one file per field named by its path below the folder: the standard body a
// response carries and a reader parses (`formData()`), with nothing of abide's own to read it. Each
// SQLite database in it is copied whole with `VACUUM INTO` — consistent while the app writing it
// keeps serving — and its `-wal`, `-shm` and `-journal` files are left out, since the copy holds what
// they did. Any other file is copied as it is read: a file the app is rewriting at that moment is
// the app's to keep in a database if it has to be consistent.
//
// REPLACED, NEVER MERGED: the folder pulled into or cleared is first kept as its one backup beside it
// (`<folder>.backup`), replacing the backup before it, so the last pull or clear can be undone by hand.

import { Database } from 'bun:sqlite'
import { mkdir, rename, rm } from 'node:fs/promises' // bun exposes no directory creation, rename or removal of its own
import { tmpdir } from 'node:os' // bun exposes no temporary directory of its own

import { SNAPSHOT_ADDRESS } from '#shared/ADDRESSES.ts'
import { build } from '#shared/build.ts'
import type { Build } from '#shared/BUILDS.ts'
import { randomToken } from '#shared/randomToken.ts'
import { refuse } from '#shared/refuse.ts'
import { rpc } from '#shared/rpc.ts'

import { BUILD_HEADER } from './BUILD_HEADER.ts'
import { config } from './config.ts'
import { sealedFetch } from './heldSeals.ts'
import { HOOKS, inOrder } from './hooks.ts'
import { mountedOwn } from './mountHandlers.ts'
import { resolvePrincipal } from './principal.ts'

const SQLITE_HEADER = 'SQLite format 3\0'

// What a database's copy already holds, so what is never sent.
const DATABASE_SIDE_FILE = /-(wal|shm|journal)$/

/**
 * 38.304 — what `abide dev`'s Develop menu works on: the folder the ` Dev` app keeps (38.279), the
 * installed app's, and the production app it pulls from, where it has one.
 */
export type DevelopFolders = {
    dev: string
    installed: string
    production: string | undefined
}

/** The one backup the folder at `directory` is kept as when it is replaced. */
export function backupOf(directory: string): string {
    return `${directory}.backup`
}

/** 38.300 — every file under `directory`, each database copied whole, as a form by path. */
export async function takeSnapshot(directory: string): Promise<FormData> {
    const form = new FormData()
    const files = new Bun.Glob('**/*').scan({
        cwd: directory,
        dot: true,
        onlyFiles: true,
        throwErrorOnBrokenSymlink: false,
    })
    try {
        for await (const relative of files) {
            if (DATABASE_SIDE_FILE.test(relative)) continue
            const path = `${directory}/${relative}`
            const bytes = (await isDatabase(path))
                ? await databaseCopy(path)
                : await Bun.file(path).bytes()
            form.append(relative, new File([bytes], relative))
        }
    } catch (thrown) {
        // An app that never wrote its folder has nothing to send.
        if ((thrown as { code?: string | undefined }).code !== 'ENOENT')
            throw thrown
    }
    return form
}

/** 38.301 — replaces the folder at `directory` with what `form` holds, keeping it as its backup. */
export async function keepSnapshot(
    directory: string,
    form: FormData,
): Promise<void> {
    const staged = `${directory}.pulling`
    await rm(staged, { recursive: true, force: true })
    await mkdir(staged, { recursive: true })
    for (const [relative, value] of form) {
        if (typeof value === 'string' || !isBelow(relative))
            throw new Error(
                `the snapshot names ${JSON.stringify(relative)}, which is no file below the data folder. RULEBOOK 38.301.`,
            )
        await Bun.write(`${staged}/${relative}`, value)
    }
    await replaced(directory, staged)
}

/** 38.299 — empties the folder at `directory`, keeping what it held as its backup. */
export async function clearData(directory: string): Promise<void> {
    await replaced(directory, undefined)
}

/** The folder at `directory` kept as its backup, and `staged` — or an empty folder — in its place. */
async function replaced(
    directory: string,
    staged: string | undefined,
): Promise<void> {
    const backup = backupOf(directory)
    await rm(backup, { recursive: true, force: true })
    await rename(directory, backup).catch(
        (thrown: { code?: string | undefined }) => {
            if (thrown.code !== 'ENOENT') throw thrown
        },
    )
    if (staged === undefined) await mkdir(directory, { recursive: true })
    else await rename(staged, directory)
}

/** Whether a path a snapshot names stays below the folder it is written into. */
function isBelow(relative: string): boolean {
    return (
        relative !== '' &&
        !relative.startsWith('/') &&
        !relative.split('/').some((part) => part === '..' || part === '')
    )
}

async function isDatabase(path: string): Promise<boolean> {
    const head = await Bun.file(path).slice(0, SQLITE_HEADER.length).text()
    return head === SQLITE_HEADER
}

/** The database at `path`, copied whole by SQLite while whatever writes it keeps writing. */
async function databaseCopy(path: string): Promise<Uint8Array<ArrayBuffer>> {
    const copy = `${tmpdir()}/abide-snapshot-${randomToken(8, 'hex')}.sqlite`
    const database = new Database(path, { readonly: true })
    try {
        database.run('VACUUM INTO ?', [copy])
    } finally {
        database.close()
    }
    try {
        return await Bun.file(copy).bytes()
    } finally {
        await rm(copy, { force: true })
    }
}

/**
 * 38.300, 38.303 — the snapshot the app at `app` answers, carrying the seal kept for it, refused where
 * it answers none, or — where the app's builds do not answer alike (`split`) — one of another build
 * than `wanted`.
 */
export async function pulledSnapshot(
    app: string,
    wanted: Build,
    split: boolean,
    fetcher: typeof fetch = fetch,
): Promise<FormData> {
    const answer = await sealedFetch(
        app,
        `${app}${SNAPSHOT_ADDRESS}`,
        {},
        fetcher,
    )
    if (!answer.ok)
        throw new Error(
            answer.status === 404
                ? `${app} answers no snapshot to you — its onSnapshot lets nobody, or not you, have one (login first?). RULEBOOK 38.300.`
                : `${app} answered ${answer.status} for its snapshot.`,
        )
    const answering = answer.headers.get(BUILD_HEADER)
    if (split && answering !== wanted)
        throw new Error(
            `${app} is the ${answering ?? 'unknown'} build, and this is the ${wanted} one: its data is not this build's. RULEBOOK 38.303.`,
        )
    return await answer.formData()
}

/**
 * 38.304 — what one of the Develop menu's pulls or its clear did to `folders.dev`, as a sentence for
 * the window: the snapshot taken first, then `stop` — the app off the folder — then the folder
 * replaced. Throws where it cannot.
 */
export async function developed(
    action: string,
    folders: DevelopFolders,
    stop: () => void,
): Promise<string> {
    // 38.299 — a folder `onConfig` set for both is the installed app's too, and never touched here.
    if (folders.dev === folders.installed)
        throw new Error(
            `${folders.dev} is the installed app's data folder as well as abide dev's — the app sets APP_DATA_DIR for both. RULEBOOK 38.299.`,
        )
    if (action === 'clearData') {
        stop()
        await clearData(folders.dev)
        return `Emptied ${folders.dev}. What it held is in ${backupOf(folders.dev)}.`
    }
    let form: FormData
    if (action === 'pullInstalled') form = await takeSnapshot(folders.installed)
    else if (action === 'pullProduction' && folders.production !== undefined)
        // `production` is set only where the builds answer alike (`nativeWindow`, 38.304).
        form = await pulledSnapshot(folders.production, 'macos', false)
    else throw new Error(`abide dev's Develop menu has no ${action}.`)
    stop()
    await keepSnapshot(folders.dev, form)
    return `Replaced ${folders.dev}. What it held is in ${backupOf(folders.dev)}.`
}

/**
 * 38.300 — `GET /__abide/snapshot`: the app's data folder, to a caller an `onSnapshot` the app filed
 * lets have it, its `abide-build` header the build answering (38.303); a 404 to anyone else, so an app
 * that files none does not say it has the address at all.
 */
const snapshotHandler = rpc(
    async () => {
        const caller = await resolvePrincipal()
        let allowed = false
        for (const answer of inOrder(HOOKS.snapshot))
            if (await answer(caller)) {
                allowed = true
                break
            }
        if (!allowed) return refuse(404, 'Not Found')
        const directory = (await config).APP_DATA_DIR
        return new Response(await takeSnapshot(directory), {
            headers: { [BUILD_HEADER]: build(), 'cache-control': 'no-store' },
        })
    },
    { publish: { mcp: false, cli: false, openapi: false } },
)

/** The handler `/__abide/snapshot` is answered by. */
export const SNAPSHOT_MOUNT = mountedOwn(
    SNAPSHOT_ADDRESS,
    'snapshot',
    snapshotHandler,
)
