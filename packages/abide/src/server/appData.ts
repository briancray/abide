// 38.295-38.300 — AN APP'S DATA FOLDER, TAKEN AND REPLACED WHOLE: what `/__abide/snapshot` answers,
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
import { type Build, isBuild } from '#shared/BUILDS.ts'
import { randomToken } from '#shared/randomToken.ts'
import { refuse } from '#shared/refuse.ts'
import { rpc } from '#shared/rpc.ts'
import { UNLISTED } from '#shared/UNLISTED.ts'
import { UNNAMED } from '#shared/UNNAMED.ts'

import { BUILD_HEADER } from './BUILD_HEADER.ts'
import { buildRefusal } from './buildAnswering.ts'
import { config, dataDirectory, launcherDataDirectory } from './config.ts'
import { sealedFetch } from './heldSeals.ts'
import { HOOKS } from './hooks.ts'
import { mountedOwn } from './mountHandlers.ts'
import { allowedBy } from './principal.ts'

const SQLITE_HEADER = 'SQLite format 3\0'

// What a database's copy already holds, so what is never sent.
const DATABASE_SIDE_FILE = /-(wal|shm|journal)$/

/**
 * 38.301 — what `abide dev`'s Develop menu works on: the folder the ` Dev` app keeps (38.276), the
 * installed app's, and the production app it pulls from, where it has one.
 */
export type DevelopFolders = {
    dev: string
    installed: string
    production: string | undefined
}

/**
 * 38.276, 38.296 — the folders the Develop menu and `abide data` work on: the one `abide dev` runs
 * the build with — the Mac build's under its ` Dev` name (`dev`, read from the process where not
 * given) — the installed app's, and the
 * production app a pull reaches, where there is one.
 */
export function developFolders(
    name: string | undefined,
    dev: boolean | undefined,
    production: string | undefined,
): DevelopFolders {
    return {
        dev: launcherDataDirectory(dev),
        installed: dataDirectory(name ?? UNNAMED),
        production,
    }
}

/** The one backup the folder at `directory` is kept as when it is replaced. */
export function backupOf(directory: string): string {
    return `${directory}.backup`
}

/** 38.297 — every file under `directory`, each database copied whole, as a form by path. */
export async function takeSnapshot(directory: string): Promise<FormData> {
    const relatives: string[] = []
    try {
        for await (const relative of new Bun.Glob('**/*').scan({
            cwd: directory,
            dot: true,
            onlyFiles: true,
            throwErrorOnBrokenSymlink: false,
        }))
            if (!DATABASE_SIDE_FILE.test(relative)) relatives.push(relative)
    } catch (thrown) {
        // An app that never wrote its folder has nothing to send.
        if (!isMissing(thrown)) throw thrown
    }
    const entries = await Promise.all(
        relatives.map((relative) => snapshotEntry(directory, relative)),
    )
    const form = new FormData()
    for (const entry of entries)
        if (entry !== undefined) form.append(entry.name, entry)
    return form
}

/**
 * The file at `relative` under `directory` as a snapshot carries it — a database copied whole — or
 * `undefined` where it went between the listing and the read, so the rest are still sent.
 */
export async function snapshotEntry(
    directory: string,
    relative: string,
): Promise<File | undefined> {
    const path = `${directory}/${relative}`
    try {
        const bytes = (await isDatabase(path))
            ? await databaseCopy(path)
            : await Bun.file(path).bytes()
        return new File([bytes], relative)
    } catch (thrown) {
        if (isMissing(thrown)) return undefined
        throw thrown
    }
}

function isMissing(thrown: unknown): boolean {
    return (thrown as { code?: string | undefined }).code === 'ENOENT'
}

/** 38.298 — replaces the folder at `directory` with what `form` holds, keeping it as its backup. */
export async function keepSnapshot(
    directory: string,
    form: FormData,
): Promise<void> {
    const staged = `${directory}.pulling`
    await rm(staged, { recursive: true, force: true })
    await mkdir(staged, { recursive: true })
    const writes: Promise<number>[] = []
    for (const [relative, value] of form) {
        if (typeof value === 'string' || !isBelow(relative))
            throw new Error(
                `the snapshot names ${JSON.stringify(relative)}, which is no file below the data folder. RULEBOOK 38.298.`,
            )
        writes.push(Bun.write(`${staged}/${relative}`, value))
    }
    await Promise.all(writes)
    await replaced(directory, staged)
}

/** 38.296 — empties the folder at `directory`, keeping what it held as its backup. */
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
 * 38.297, 38.300 — the snapshot the app at `app` answers, carrying the seal kept for it, refused where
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
                ? `${app} answers no snapshot to you — its onSnapshot lets nobody, or not you, have one (login first?). RULEBOOK 38.297.`
                : `${app} answered ${answer.status} for its snapshot.`,
        )
    const answering = answer.headers.get(BUILD_HEADER)
    const refusal = buildRefusal(
        app,
        isBuild(answering) ? answering : undefined,
        wanted,
        split,
        '38.300',
    )
    if (refusal !== undefined) throw new Error(refusal)
    return await answer.formData()
}

/**
 * 38.301 — what one of the Develop menu's pulls or its clear did to `folders.dev`, as a sentence for
 * the window: the snapshot taken first, then `stop` — the app off the folder — then the folder
 * replaced. Throws where it cannot.
 */
export async function developed(
    action: string,
    folders: DevelopFolders,
    stop: () => void,
    wanted: Build = 'macos',
    split = false,
): Promise<string> {
    // 38.296 — a folder `onConfig` set for both is the installed app's too, and never touched here.
    if (folders.dev === folders.installed)
        throw new Error(
            `${folders.dev} is the installed app's data folder as well as abide dev's — the app sets APP_DATA_DIR for both. RULEBOOK 38.296.`,
        )
    if (action === 'clearData') {
        stop()
        await clearData(folders.dev)
        return `Emptied ${folders.dev}. What it held is in ${backupOf(folders.dev)}.`
    }
    let form: FormData
    if (action === 'pullInstalled') form = await takeSnapshot(folders.installed)
    else if (action === 'pullProduction' && folders.production !== undefined)
        // The menu's `production` is set only where the builds answer alike (`nativeWindow`, 38.301);
        // `abide data pull --from` names its build and whether the app is split (38.300).
        form = await pulledSnapshot(folders.production, wanted, split)
    else throw new Error(`abide dev's Develop menu has no ${action}.`)
    stop()
    await keepSnapshot(folders.dev, form)
    return `Replaced ${folders.dev}. What it held is in ${backupOf(folders.dev)}.`
}

/**
 * 38.297 — `GET /__abide/snapshot`: the app's data folder, to a caller an `onSnapshot` the app filed
 * lets have it, its `abide-build` header the build answering (38.300); a 404 to anyone else, so an app
 * that files none does not say it has the address at all.
 */
const snapshotHandler = rpc(async () => {
    if (!(await allowedBy(HOOKS.snapshot))) return refuse(404, 'Not Found')
    const directory = (await config).APP_DATA_DIR
    return new Response(await takeSnapshot(directory), {
        headers: { [BUILD_HEADER]: build(), 'cache-control': 'no-store' },
    })
}, UNLISTED)

/** The handler `/__abide/snapshot` is answered by. */
export const SNAPSHOT_MOUNT = mountedOwn(
    SNAPSHOT_ADDRESS,
    'snapshot',
    snapshotHandler,
)
