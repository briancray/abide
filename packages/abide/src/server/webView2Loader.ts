// WebView2's loader, which Windows does not ship: taken once from the `Microsoft.Web.WebView2`
// package on NuGet, at the version pinned here, into a cache a build copies it from and a dev
// window opens it in.

import { mkdir, rename, rm } from 'node:fs/promises' // bun has no mkdir, rename or rm of its own
import { homedir } from 'node:os' // bun exposes no home directory of its own
import { join } from 'node:path' // bun has no path api of its own

import { ran } from './ran.ts'
import { WEBVIEW2_LOADER } from './WEBVIEW2_LOADER.ts'

const WEBVIEW2_VERSION = '1.0.4443.33'

/** Where the loader for this machine's architecture is kept once taken. */
export function webView2LoaderPath(): string {
    return join(
        process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'),
        'abide',
        'webview2',
        WEBVIEW2_VERSION,
        process.arch,
        WEBVIEW2_LOADER,
    )
}

/** The loader's path, taken from NuGet first where it is not kept yet. */
export async function webView2Loader(): Promise<string> {
    const kept = webView2LoaderPath()
    if (await Bun.file(kept).exists()) return kept
    const folder = join(kept, '..')
    const unpacking = `${folder}.unpacking`
    await rm(unpacking, { recursive: true, force: true })
    await mkdir(unpacking, { recursive: true })
    const response = await fetch(
        `https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/${WEBVIEW2_VERSION}`,
    )
    if (!response.ok)
        throw new Error(
            `abide: ${WEBVIEW2_LOADER} could not be taken from NuGet (${response.status}). RULEBOOK 38.373.`,
        )
    const archive = join(unpacking, 'webview2.zip')
    await Bun.write(archive, response)
    // A NuGet package is a zip, which the `tar` Windows ships reads.
    await ran([
        'tar',
        '-xf',
        archive,
        '-C',
        unpacking,
        `runtimes/win-${process.arch}/native/${WEBVIEW2_LOADER}`,
    ])
    await mkdir(folder, { recursive: true })
    await rename(
        join(
            unpacking,
            'runtimes',
            `win-${process.arch}`,
            'native',
            WEBVIEW2_LOADER,
        ),
        kept,
    )
    await rm(unpacking, { recursive: true, force: true })
    return kept
}
