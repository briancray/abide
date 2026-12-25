// 38.367, 38.368 — AN EXECUTABLE THAT REPLACED ITSELF, and the way back where the new one never serves.
// The first import of a headless executable's entry (`compiledEntry`), evaluated before any module of
// the app's: a build that throws as it is imported is one of those it has to put back. IT IMPORTS
// NOTHING THAT DOES WORK, for the same reason, and works synchronously, being ahead of everything.
//
// THREE FILES BESIDE THE EXECUTABLE, on its volume: `.replaced`, the build before; `.trying`, the version
// being tried, with a mark once a `start` of it has begun; `.refused`, the version that was put back.

import { dlopen, FFIType, ptr } from 'bun:ffi'
import {
    appendFileSync,
    existsSync,
    readFileSync,
    renameSync,
    rmSync,
    writeFileSync,
} from 'node:fs' // bun reads, writes, renames and removes no file synchronously

const BEGUN = '\nbegun'

// Read once: Linux spells a running file that was renamed by its new name.
const EXECUTABLE = process.execPath
const REPLACED = `${EXECUTABLE}.replaced`
const TRYING = `${EXECUTABLE}.trying`
const REFUSED = `${EXECUTABLE}.refused`

/** Marks `version` as the one the executable is about to be replaced by. */
export function trying(version: string): void {
    writeFileSync(TRYING, version)
}

/** The app served: the version tried is the one kept, and the build before it goes. */
export function served(): void {
    if (!existsSync(TRYING)) return
    rmSync(TRYING, { force: true })
    rmSync(REPLACED, { force: true })
    rmSync(REFUSED, { force: true })
}

/** The version that was put back for never serving, or `undefined`. */
export function refusedVersion(): string | undefined {
    return existsSync(REFUSED) ? readFileSync(REFUSED, 'utf8') : undefined
}

/**
 * Replaces this process with the executable that stands at its path now, given the arguments this one
 * was: the same pid, so a container or a supervisor sees no exit. Throws where it could not.
 */
export function becomeReplaced(): never {
    const execv = { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.i32 }
    let system: { execv: (path: number, argv: number) => number } | undefined
    for (const library of process.platform === 'darwin'
        ? ['/usr/lib/libSystem.B.dylib']
        : [
              'libc.so.6',
              `libc.musl-${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}.so.1`,
          ])
        try {
            system = dlopen(library, { execv }).symbols as never
            break
        } catch {
            // The other C library's name.
        }
    // Each string, NUL-terminated, kept reachable until the process is replaced.
    const held = [EXECUTABLE, ...Bun.argv.slice(2)].map((word) =>
        Buffer.from(`${word}\0`),
    )
    const words = new BigUint64Array(held.length + 1)
    for (const [index, word] of held.entries()) words[index] = BigInt(ptr(word))
    // Returns only where the process was not replaced.
    system?.execv(ptr(held[0] as Buffer), ptr(words))
    throw new Error(`${EXECUTABLE} could not be started in this one's place`)
}

/** 38.368 — a `start` of a version whose last `start` never served puts the build before it back. */
function putBack(): void {
    if (!existsSync(TRYING) || !existsSync(REPLACED)) return
    const tried = readFileSync(TRYING, 'utf8')
    if (!tried.endsWith(BEGUN)) return appendFileSync(TRYING, BEGUN)
    const version = tried.slice(0, -BEGUN.length)
    renameSync(REPLACED, EXECUTABLE)
    writeFileSync(REFUSED, version)
    rmSync(TRYING, { force: true })
    console.error(
        `abide: ${version} stopped before it served, so the version before it is back. RULEBOOK 38.368.`,
    )
    becomeReplaced()
}

// Alone among the commands: a `call` made while the app boots is not the boot failing.
if (Bun.argv[2] === 'start') putBack()
