// 38.365-38.369 — A HEADLESS HOST KEEPING ITSELF CURRENT: the Linux build, or the Mac one with no window,
// reads the feed its web build keeps for the target it was built for, through the updater the Mac app
// uses (`NativeUpdater`), and changes places with what it staged. There is no window to tell, so a page
// asks at `/__abide/update`, and who may ask is an `onUpdate` the app files.
//
// NOTHING IS READ WHERE NO `onUpdate` IS FILED: a host whose operator pins the build it runs is not one
// to replace itself unasked.

import { chmod } from 'node:fs/promises' // bun exposes no permission change of its own

import {
    RELEASES_ADDRESS,
    UPDATE_ADDRESS,
    UPDATE_INSTALL_ADDRESS,
} from '#shared/ADDRESSES.ts'
import { build } from '#shared/build.ts'
import { refuse } from '#shared/refuse.ts'
import { rpc } from '#shared/rpc.ts'
import { UNLISTED } from '#shared/UNLISTED.ts'
import type { HostUpdate } from '#shared/updateChannel.ts'

import { appIdentity, publicUrl } from './config.ts'
import type { App } from './createApp.ts'
import { OFFERED_UNREAD, offeredBy } from './heldSeals.ts'
import { HOOKS, inOrder, reportUnexpected } from './hooks.ts'
import { mountedOwn } from './mountHandlers.ts'
import { type Checked, NativeUpdater } from './NativeUpdater.ts'
import { allowedBy } from './principal.ts'
import { ran } from './ran.ts'
import {
    becomeReplaced,
    refusedVersion,
    served,
    trying,
} from './replacedExecutable.ts'
import { UNVERSIONED } from './UNVERSIONED.ts'

/** What `abide build` built into a headless executable to update it by. */
export type ExecutableRelease = {
    /** The `--target` it was compiled for: the feed it reads, and the one its update must name. */
    target: string
    publicKey: string
}

const DUE_INTERVAL = 60 * 1000
const STARTED_AT = new Date(performance.timeOrigin).toISOString()

const HOST: {
    app: App | undefined
    updater: NativeUpdater | undefined
    refused: string | undefined
} = { app: undefined, updater: undefined, refused: undefined }

/** 38.366 — an executable unpacked from `archive`, once it has run far enough to answer its version. */
async function unpackedExecutable(
    archive: string,
    staging: string,
): Promise<string> {
    const executable = `${staging}/executable`
    await Bun.write(
        executable,
        await Bun.zstdDecompress(await Bun.file(archive).bytes()),
    )
    await chmod(executable, 0o755)
    await ran([executable, '--version'])
    return executable
}

/** 38.365 — `app` is serving: what it was built to update by is read from here on. */
export function keepHostCurrent(
    app: App,
    release: ExecutableRelease | undefined,
): void {
    served()
    const appUrl = publicUrl()
    if (
        release === undefined ||
        appUrl === undefined ||
        build() === 'web' ||
        inOrder(HOOKS.update).length === 0
    )
        return
    let offered = OFFERED_UNREAD
    const updater = new NativeUpdater(
        `${appUrl}${RELEASES_ADDRESS}/${release.target}`,
        release.publicKey,
        process.execPath,
        appIdentity().version ?? UNVERSIONED,
        () => {},
        appUrl,
        async () => {
            offered = await offeredBy(appUrl, offered)
            return offered.releases
        },
        {
            target: release.target,
            unpack: unpackedExecutable,
            refused: refusedVersion(),
            directory: false,
        },
    )
    HOST.app = app
    HOST.updater = updater
    void reported(updater.check())
    setInterval(() => void reported(updater.checkWhenDue(false)), DUE_INTERVAL)
}

/** 38.143 — a feed that refused is reported, and kept for the page that asks. */
async function reported(checking: Promise<Checked> | undefined): Promise<void> {
    const checked = await checking
    if (checked === undefined || checked.outcome === 'unreachable') return
    const reason = checked.outcome === 'refused' ? checked.reason : undefined
    // Once for each reason: a host reads its feed every hour for as long as it is up.
    if (reason !== undefined && reason !== HOST.refused)
        reportUnexpected(new Error(`abide: ${reason}. RULEBOOK 38.143.`))
    HOST.refused = reason
}

/** 38.144 — the app has stopped: a staged update takes its place. Answers whether one did. */
export async function installStaged(): Promise<boolean> {
    const { updater } = HOST
    if (updater?.staged === undefined) return false
    trying(updater.staged.version)
    return updater.install()
}

const readHandler = rpc(async () => {
    const { updater } = HOST
    if (updater === undefined || !(await allowedBy(HOOKS.update)))
        return refuse(404)
    // A page is somebody at the app, as the Mac app coming to the front is.
    void reported(updater.checkWhenDue(true))
    const { staged } = updater
    return {
        startedAt: STARTED_AT,
        staged:
            staged === undefined
                ? null
                : {
                      version: staged.version,
                      required: staged.required,
                      notes: staged.notes,
                  },
        refused: HOST.refused ?? null,
    } satisfies HostUpdate
}, UNLISTED)

const installHandler = rpc.POST(async () => {
    const { app, updater } = HOST
    if (app === undefined || !(await allowedBy(HOOKS.update)))
        return refuse(404)
    if (updater?.staged === undefined) return refuse(409, 'no update is staged')
    // After this answer has gone: `App.stop` drains it.
    setTimeout(() => void restart(app), 0)
    return { startedAt: STARTED_AT }
}, UNLISTED)

let restarting = false

/** 38.145, 38.367 — stops the app, puts the update in its place and becomes it. */
async function restart(app: App): Promise<void> {
    if (restarting) return
    restarting = true
    try {
        await app.stop()
        await installStaged()
        becomeReplaced()
    } catch (thrown) {
        reportUnexpected(thrown)
        // Stopped, so there is no app to go back to: whoever supervises it starts what stands there.
        process.exit(1)
    }
}

/** The handlers abide mounts itself for a headless host's update: its account, and its install. */
export const UPDATE_MOUNTS = [
    mountedOwn(UPDATE_ADDRESS, 'readUpdate', readHandler),
    mountedOwn(UPDATE_INSTALL_ADDRESS, 'installUpdate', installHandler, 'POST'),
] as const
