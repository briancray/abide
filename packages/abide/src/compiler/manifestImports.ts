import { readFileSync } from 'node:fs' // bun exposes no sync read of its own
import { dirname } from 'node:path' // bun exposes no path helpers of its own

import { nearest } from './nearest.ts'

/**
 * The `imports` of the nearest `package.json` at or above `from`: the directory its targets are
 * relative to, and each key's targets that are paths — a conditions object names none of its own and
 * is passed over. `undefined` where there is no manifest.
 */
export function manifestImports(
    from: string,
): { base: string; imports: Record<string, string[]> } | undefined {
    const manifest = nearest(from, 'package.json')
    if (manifest === undefined) return undefined
    const declared = (
        JSON.parse(readFileSync(manifest, 'utf8')) as {
            imports?: Record<string, unknown> | undefined
        }
    ).imports
    const imports: Record<string, string[]> = {}
    for (const [key, targets] of Object.entries(declared ?? {})) {
        const paths: string[] = []
        for (const target of [targets].flat())
            if (typeof target === 'string') paths.push(target)
        if (paths.length > 0) imports[key] = paths
    }
    return { base: dirname(manifest), imports }
}
