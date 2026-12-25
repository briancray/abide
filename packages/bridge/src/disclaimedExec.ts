// 44.125 — BECOMES THE COMMAND ITS ARGUMENTS NAME, answering for itself to macOS, where
// `DISCLAIMED_VARIABLE` is set (`disclaimed`), and does nothing otherwise. `POSIX_SPAWN_SETEXEC`
// replaces this process rather than starting another, so it keeps its pid and its pipes, and the
// `Bun.Subprocess` that started it is the command's. A child of its own instead would leave the pipes
// on a process between the two.
//
// bun runs this file by its path. A compiled app holds it as its entry's FIRST import
// (`compiledEntry`), evaluated before any module of the app's: an executable is built without bun's
// command line (38.349), so it cannot be handed a script to run. IT IMPORTS NOTHING THAT DOES WORK,
// for the same reason.

import { dlopen, FFIType, ptr } from 'bun:ffi'

import { DISCLAIMED_VARIABLE } from './DISCLAIMED_VARIABLE.ts'

const POSIX_SPAWN_SETEXEC = 0x40

function become(file: string, args: string[]): never {
    const path = Bun.which(file, { PATH: process.env.PATH ?? '' })
    if (path === null) {
        console.error(`abide-bridge: no ${file} on the PATH`)
        process.exit(127)
    }
    const system = dlopen('/usr/lib/libSystem.B.dylib', {
        posix_spawnattr_init: { args: [FFIType.ptr], returns: FFIType.i32 },
        posix_spawnattr_setflags: {
            args: [FFIType.ptr, FFIType.i16],
            returns: FFIType.i32,
        },
        responsibility_spawnattrs_setdisclaim: {
            args: [FFIType.ptr, FFIType.i32],
            returns: FFIType.i32,
        },
        posix_spawn: {
            args: [
                FFIType.ptr,
                FFIType.ptr,
                FFIType.ptr,
                FFIType.ptr,
                FFIType.ptr,
                FFIType.ptr,
            ],
            returns: FFIType.i32,
        },
    }).symbols
    // Each string, NUL-terminated, kept reachable until the process is replaced.
    const held: Buffer[] = []
    const strings = (list: string[]): BigUint64Array => {
        const pointers = new BigUint64Array(list.length + 1)
        for (const [index, item] of list.entries()) {
            const text = Buffer.from(`${item}\0`)
            held.push(text)
            pointers[index] = BigInt(ptr(text))
        }
        return pointers
    }
    const environment: string[] = []
    for (const [name, value] of Object.entries(process.env))
        if (name !== DISCLAIMED_VARIABLE) environment.push(`${name}=${value}`)
    const attributes = new BigUint64Array(1)
    system.posix_spawnattr_init(ptr(attributes))
    system.posix_spawnattr_setflags(ptr(attributes), POSIX_SPAWN_SETEXEC)
    system.responsibility_spawnattrs_setdisclaim(ptr(attributes), 1)
    // Returns only where the process was not replaced.
    const failed = system.posix_spawn(
        null,
        ptr(Buffer.from(`${path}\0`)),
        null,
        ptr(attributes),
        ptr(strings([file, ...args])),
        ptr(strings(environment)),
    )
    console.error(`abide-bridge: could not start ${path}: errno ${failed}`)
    process.exit(126)
}

if (process.env[DISCLAIMED_VARIABLE] !== undefined) {
    const [, , file = '', ...args] = process.argv
    become(file, args)
}
