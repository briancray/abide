import { existsSync } from 'node:fs' // bun exposes no sync existence check of its own
import { dirname } from 'node:path' // bun exposes no path helpers of its own

import { nearest } from './nearest.ts'

/**
 * The app a file at `path` belongs to: the root 38.25 finds from the nearest package above it.
 *
 * That package's `src` where it has one, and the package itself where it does not — the same root
 * `abide dev` run in that package would find. `undefined` where no package lies above the file.
 */
export function appRootOf(path: string): string | undefined {
    const manifest = nearest(dirname(path), 'package.json')
    if (manifest === undefined) return undefined
    const at = dirname(manifest)
    return existsSync(`${at}/src`) ? `${at}/src` : at
}
