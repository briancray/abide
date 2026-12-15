import { chmod, mkdir, rm } from 'node:fs/promises' // bun exposes no mode change, directory creation or recursive removal of its own

import { messageOf } from '#shared/messageOf.ts'
import { INFO_PLIST } from '#shared/NATIVE_FILES.ts'

import { buildDirectory } from './buildDirectory.ts'
import { packageUnder } from './config.ts'
import { executableName } from './executableName.ts'
import { infoPlist } from './infoPlist.ts'
import { mergedPlist } from './mergedPlist.ts'
import { ran } from './ran.ts'
import { RESERVED_PLIST_KEYS } from './RESERVED_PLIST_KEYS.ts'

/**
 * 38.263 — the bundle `abide dev` runs its app and window as (`disclaimedExec`): the `Info.plist`
 * `abide build` writes, the app's own keys over abide's (38.225), around a copy of the bun running
 * the command, signed ad hoc so the platform reads the two as one app. Named as the app last said it
 * shows itself (`shown`), which only a booted app knows, so the first bundle ever written is named
 * by the executable and the next compile after the app boots names it as the `.app` is named.
 * Answers its executable, or `undefined` off macOS and where the app's `Info.plist` is refused or
 * the bundle could not be signed, which is said.
 *
 * WRITTEN AGAIN ONLY WHEN WHAT IT IS BUILT FROM MOVED — bun, `package.json`, the `Info.plist`, the
 * name — and that is read off their stamps before anything is merged, since this runs on every
 * compile: a copy and a signature take a quarter of a second, and each signature is a new app to
 * the platform, which asks again for what was granted to the last.
 */
export async function devHost(
    root: string,
    shown: string | undefined,
): Promise<string | undefined> {
    if (process.platform !== 'darwin') return undefined
    const identity = packageUnder(root)
    // 38.276 — an app of its own: not the installed one's executable, nor its identifier.
    const executable = `${executableName(identity.name)}-dev`
    const directory = `${buildDirectory(root)}/dev-host`
    const host = `${directory}/${executable}.app`
    const installed = `${host}/Contents/MacOS/${executable}`
    const namePath = `${directory}/name`
    const name =
        shown ??
        (await Bun.file(namePath)
            .text()
            .catch(() => executable))
    const bun = Bun.file(process.execPath)
    const authored = Bun.file(`${root}/${INFO_PLIST}`)
    const stamp = JSON.stringify([
        process.execPath,
        bun.lastModified,
        bun.size,
        identity,
        name,
        (await authored.exists()) ? authored.lastModified : 0,
    ])
    const stampPath = `${directory}/stamp`
    if (
        (await Bun.file(installed).exists()) &&
        (await Bun.file(stampPath)
            .text()
            .catch(() => '')) === stamp
    )
        return installed
    await mkdir(directory, { recursive: true })
    await rm(stampPath, { force: true })
    const staged = `${directory}/Info.plist`
    const refusal = await mergedPlist(
        staged,
        infoPlist(executable, name, identity, false),
        authored.name as string,
        RESERVED_PLIST_KEYS,
    )
    if (refusal !== undefined) {
        console.error(`abide dev: ${refusal}`)
        return undefined
    }
    await rm(host, { recursive: true, force: true })
    await mkdir(`${host}/Contents/MacOS`, { recursive: true })
    await Bun.write(`${host}/Contents/Info.plist`, Bun.file(staged))
    await Bun.write(installed, bun)
    await chmod(installed, 0o755)
    try {
        await ran(['codesign', '--force', '--sign', '-', host])
    } catch (thrown) {
        console.error(
            `abide dev: ${host} could not be signed, so the app runs as the terminal that started it: ${messageOf(thrown)}`,
        )
        return undefined
    }
    await Bun.write(namePath, name)
    await Bun.write(stampPath, stamp)
    return installed
}
