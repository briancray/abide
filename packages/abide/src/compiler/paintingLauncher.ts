import { LAUNCHER_PAGE } from '#shared/NATIVE_FILES.ts'

import { paints } from './appLayout.ts'
import { parseAbide } from './parseAbide.ts'

/**
 * `src/macos/launcher.abide`'s path where the app compiled one that paints, else `undefined`: one of
 * its script blocks alone keeps the built-in page, and what its `onLauncher` answers is filed by the
 * boot (37.1). 38.82.
 */
export async function paintingLauncher(
    root: string,
    files: Record<string, unknown>,
): Promise<string | undefined> {
    if (files[LAUNCHER_PAGE] === undefined) return undefined
    const path = `${root}/${LAUNCHER_PAGE}`
    return paints(parseAbide(await Bun.file(path).text())) ? path : undefined
}
