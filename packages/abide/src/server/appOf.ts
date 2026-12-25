import { dirname } from 'node:path' // bun has no path utilities of its own

import type { NativeBuild } from '#shared/BUILDS.ts'

/** The `.app` an executable at `executable` is inside, or `undefined` outside one. */
export function appOf(executable: string): string | undefined {
    return /^(.+\.app)\/Contents\/MacOS\/[^/]+$/.exec(executable)?.[1]
}

/**
 * The native app of `build` an executable at `executable` runs from: the Mac's `.app`, or
 * `undefined` outside one, and the Linux and Windows apps' directory, which holds it wherever it is.
 * 38.78, 38.370, 38.371.
 */
export function nativeAppOf(
    executable: string,
    build: NativeBuild,
): string | undefined {
    return build === 'macos' ? appOf(executable) : dirname(executable)
}

/** Opens the native app at `app` again, as a copy of its own (38.145): the executable in it is run. */
export function reopened(app: string, executable: string): void {
    Bun.spawn(
        app.endsWith('.app')
            ? ['open', '-n', app]
            : [`${app}/${executable.slice(dirname(executable).length + 1)}`],
        { stdio: ['ignore', 'ignore', 'ignore'] },
    ).unref()
}
