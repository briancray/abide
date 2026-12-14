import { type Dirent, readdirSync } from 'node:fs' // bun has no directory listing of its own

import type { Build } from '#shared/BUILDS.ts'
import { NATIVE_DIRECTORY } from '#shared/NATIVE_FILES.ts'

const WEB_DIRECTORY: Build = 'web'

import { skipped } from './placement.ts'

/**
 * Whether the app under `root` has the native build: its `native` directory holds a file. 38.267.
 */
export function hasNative(root: string): boolean {
    return holdsFile(`${root}/${NATIVE_DIRECTORY}`)
}

/** Whether the app under `root` carries files the web build alone has: its `web` directory holds one. */
export function hasWeb(root: string): boolean {
    return holdsFile(`${root}/${WEB_DIRECTORY}`)
}

/**
 * Whether the app under `root` holds a file outside its `native` directory — the web build has
 * something of its own to serve. 38.272.
 */
export function holdsOutsideNative(root: string): boolean {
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
 * The builds whose files are every file of the app's, fewest first: the native one, holding all but
 * the `web` directory's, and the web one where that holds a file or there is no native build.
 * 38.267.
 */
export function buildsCovering(root: string): Build[] {
    const native = hasNative(root)
    const builds: Build[] = native ? ['native'] : []
    if (!native || hasWeb(root)) builds.push('web')
    return builds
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
