// 38.263 — `abide dev`'s app and window RUN AS THE BUNDLE `devHost` WRITES: this entry replaces its
// own process with the executable `argv[2]` names, given the rest of `argv`, as the process
// responsible for itself. macOS asks for a privacy permission on behalf of the RESPONSIBLE process,
// and one started from a terminal answers to that terminal, whose `Info.plist` names no reason for
// Photos or Contacts, so the request is refused without a prompt — where the built `.app`, started
// by the platform, is responsible for itself.
//
// REPLACED RATHER THAN SPAWNED (`POSIX_SPAWN_SETEXEC`): the process keeps its pid and every
// descriptor, so the listener's IPC channel and the stdio it handed over stay as they were. Bun reads
// nothing from that channel until a listener is attached, and none is here, so a message the
// listener sends before the replacement waits in the socket for it. The environment passed is the
// C library's, not `process.env`: bun has already taken its IPC channel's variables out of
// `process.env`, and the replacement finds the channel by them.
//
// The disclaim is `responsibility_spawnattrs_setdisclaim`, private to libSystem, which LLDB and Xcode
// use for the same reason and Bun.spawn does not expose. Where it cannot be had the process is still
// replaced, answering to the terminal as before, and says so.

import { dlopen, FFIType, type Pointer, ptr, read } from 'bun:ffi'

import { messageOf } from '#shared/messageOf.ts'

const POSIX_SPAWN_SETEXEC = 0x40
const SYSTEM = '/usr/lib/libSystem.B.dylib'

const system = dlopen(SYSTEM, {
    posix_spawnattr_init: { args: [FFIType.ptr], returns: FFIType.i32 },
    posix_spawnattr_setflags: {
        args: [FFIType.ptr, FFIType.i16],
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
    _NSGetEnviron: { args: [], returns: FFIType.ptr },
})

const [, , executable, ...rest] = process.argv
if (executable === undefined)
    throw new Error('disclaimedExec: name the executable to run.')

/** Says why, and ends the process, where it could not be replaced. */
function failed(what: string, code: number): never {
    console.error(
        `abide dev: ${executable} could not be started (${what}, error ${code}).`,
    )
    process.exit(1)
}

// Each string, NUL-terminated, kept reachable until the process is replaced.
const strings: Buffer[] = []
const argv = new BigUint64Array(rest.length + 2)
for (const [index, argument] of [executable, ...rest].entries()) {
    const text = Buffer.from(`${argument}\0`)
    strings.push(text)
    argv[index] = BigInt(ptr(text))
}

// `posix_spawnattr_t` is a pointer on Darwin, which `init` allocates.
const attributes = new BigUint64Array(1)
let code = system.symbols.posix_spawnattr_init(ptr(attributes))
if (code !== 0) failed('posix_spawnattr_init', code)
code = system.symbols.posix_spawnattr_setflags(
    ptr(attributes),
    POSIX_SPAWN_SETEXEC,
)
if (code !== 0) failed('posix_spawnattr_setflags', code)
let disclaimed: number | string
try {
    disclaimed = dlopen(SYSTEM, {
        responsibility_spawnattrs_setdisclaim: {
            args: [FFIType.ptr, FFIType.i32],
            returns: FFIType.i32,
        },
    }).symbols.responsibility_spawnattrs_setdisclaim(ptr(attributes), 1)
} catch (thrown) {
    disclaimed = messageOf(thrown)
}
if (disclaimed !== 0)
    console.warn(
        `abide dev: the app could not be made responsible for itself (${disclaimed}), so macOS asks for its permissions as the terminal that started it.`,
    )
const environment = read.ptr(
    system.symbols._NSGetEnviron() as Pointer,
    0,
) as Pointer
// Returns only where the process was not replaced.
failed(
    'posix_spawn',
    system.symbols.posix_spawn(
        ptr(new Int32Array(1)),
        strings[0] as Buffer,
        null,
        ptr(attributes),
        ptr(argv),
        environment,
    ),
)
