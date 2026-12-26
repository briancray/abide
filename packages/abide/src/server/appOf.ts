import { basename, dirname } from 'node:path' // bun has no path utilities of its own

import { opened } from './opened.ts'

/** The `.app` an executable at `executable` is inside, or `undefined` outside one. */
export function appOf(executable: string): string | undefined {
    return /^(.+\.app)\/Contents\/MacOS\/[^/]+$/.exec(executable)?.[1]
}

/**
 * The native app an executable at `executable` runs from: the Mac's `.app`, or `undefined` outside
 * one, and the Linux and Windows apps' directory, which holds it wherever it is. 38.78, 38.370, 38.371.
 */
export function nativeAppOf(executable: string): string | undefined {
    return process.platform === 'darwin'
        ? appOf(executable)
        : dirname(executable)
}

/**
 * Opens the native app at `app`, the one this executable is of: `-n` a copy of its own (38.145), `-g`
 * in the background (38.281). The flags are the Mac's; elsewhere the executable in it is run.
 */
export function openedApp(app: string, flag: '-n' | '-g'): void {
    if (process.platform === 'darwin') return opened(app, [flag])
    Bun.spawn([`${app}/${basename(process.execPath)}`], {
        stdio: ['ignore', 'ignore', 'ignore'],
        detached: true,
    }).unref()
}
