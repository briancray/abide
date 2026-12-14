import { type Dirent, readdirSync } from 'node:fs' // bun has no directory listing of its own

import type { Build } from '#shared/BUILDS.ts'
import { NATIVE_DIRECTORY } from '#shared/NATIVE_FILES.ts'

import { skipped } from './placement.ts'

/**
 * Whether the app under `root` has the native build: its `native` directory holds a file. 38.267.
 */
export function hasNative(root: string): boolean {
    return holdsFile(`${root}/${NATIVE_DIRECTORY}`)
}

/**
 * Every build the app under `root` has, the web one first: the web one where a file stands outside
 * `native` or the native one is not there, and the native one where `native` holds a file. 38.272,
 * 38.267, 38.278.
 */
export function buildsOf(root: string): Build[] {
    const native = hasNative(root)
    const builds: Build[] = !native || holdsOutsideNative(root) ? ['web'] : []
    if (native) builds.push('native')
    return builds
}

// Whether the app under `root` holds a file outside its `native` directory.
function holdsOutsideNative(root: string): boolean {
    let entries: Dirent[]
    try {
        entries = readdirSync(root, { withFileTypes: true })
    } catch {
        return false
    }
    for (const entry of entries) {
        if (skipped(entry.name) || entry.name === NATIVE_DIRECTORY) continue
        if (!entry.isDirectory()) return true
        if (holdsFile(`${root}/${entry.name}`)) return true
    }
    return false
}

/**
 * The build a reader that names none means: the native one where the app has it, else the web one.
 * 42.23.
 */
export function defaultBuild(root: string): Build {
    return hasNative(root) ? 'native' : 'web'
}

// Whether `directory` holds a file anywhere below it, a dot entry's and `node_modules`' aside.
function holdsFile(directory: string): boolean {
    let entries: Dirent[]
    try {
        entries = readdirSync(directory, { withFileTypes: true })
    } catch {
        return false
    }
    for (const entry of entries) {
        if (skipped(entry.name)) continue
        if (!entry.isDirectory()) return true
        if (holdsFile(`${directory}/${entry.name}`)) return true
    }
    return false
}
