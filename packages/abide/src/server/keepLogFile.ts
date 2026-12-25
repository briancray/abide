// 38.186 — WHAT A NATIVE APP OPENED FROM THE FINDER PRINTS, kept for whoever reads it after — most
// often an agent, so the file is found by a fixed path, says at its top what wrote it and how its
// lines read, and is never bigger than one read.
//
// THE DESCRIPTORS, NOT `console`: launchd points stdout and stderr at /dev/null, and both are pointed
// at the file instead — every write lands there, either thread's `console`, `log` and bun's own crash
// report alike, as the two threads share them. Opened on the launcher's thread once `onConfig` is
// filed, so the folder follows `ABIDE_DATA_DIR` as `native.json` does (38.73), and checked for size
// there too, since the window MUST NOT wake for a timer (38.179).

import { dlopen, FFIType } from 'bun:ffi'
import { closeSync, mkdirSync, openSync, renameSync, writeSync } from 'node:fs' // bun exposes no directory creation, rename or open answering a descriptor of its own
import { homedir } from 'node:os' // bun exposes no home directory of its own
import { isatty } from 'node:tty' // bun exposes no terminal check by descriptor, and a worker's `process.stdout` is not the process's

/**
 * Points stdout and stderr at the open file `file`: `dup2` on macOS and Linux; on Windows the C
 * runtime's `_dup2`, and the process's standard handles, which bun writes through, set to the file's.
 */
function pointOutputAt(file: number): void {
    if (process.platform === 'win32') {
        const runtime = dlopen('ucrtbase.dll', {
            _dup2: { args: [FFIType.i32, FFIType.i32], returns: FFIType.i32 },
            _get_osfhandle: { args: [FFIType.i32], returns: FFIType.ptr },
        })
        const kernel = dlopen('kernel32.dll', {
            SetStdHandle: {
                args: [FFIType.u32, FFIType.ptr],
                returns: FFIType.i32,
            },
        })
        runtime.symbols._dup2(file, 1)
        runtime.symbols._dup2(file, 2)
        const handle = runtime.symbols._get_osfhandle(file)
        // STD_OUTPUT_HANDLE and STD_ERROR_HANDLE, as the unsigned words -11 and -12 are.
        kernel.symbols.SetStdHandle(0xfffffff5, handle)
        kernel.symbols.SetStdHandle(0xfffffff4, handle)
        return
    }
    const system = dlopen(
        process.platform === 'darwin'
            ? '/usr/lib/libSystem.B.dylib'
            : 'libc.so.6',
        { dup2: { args: [FFIType.i32, FFIType.i32], returns: FFIType.i32 } },
    )
    system.symbols.dup2(file, 1)
    system.symbols.dup2(file, 2)
}

/**
 * 38.186 — the folder a native app's log is kept in: under `~/Library/Logs` on macOS,
 * `$XDG_STATE_HOME`'s on Linux and `%LOCALAPPDATA%`'s on Windows.
 */
export function logDirectory(folder: string): string {
    if (process.platform === 'darwin')
        return `${homedir()}/Library/Logs/${folder}`
    if (process.platform === 'win32')
        return `${process.env.LOCALAPPDATA ?? `${homedir()}\\AppData\\Local`}\\${folder}\\Logs`
    return `${process.env.XDG_STATE_HOME || `${homedir()}/.local/state`}/${folder}/logs`
}

/** A file past this is set aside for a new one. */
const MAXIMUM_BYTES = 5 * 1024 * 1024
/** The files set aside, `<name>.1.log` the newest. */
const KEPT = 4
const CHECK_MILLISECONDS = 60_000

/**
 * Sets the last launch's log aside, points stdout and stderr at `<name>.log` in the folder
 * `logDirectory` names for the last folder of `dataDirectory`, and sets it aside again whenever it outgrows
 * one read — or leaves them, answering `undefined`, where either is a terminal, which already shows
 * them.
 */
export function keepLogFile(
    dataDirectory: string,
    name: string,
    version: string,
): string | undefined {
    if (isatty(1) || isatty(2)) return undefined
    const folder = dataDirectory.split(/[\\/]/).findLast((part) => part !== '')
    const directory = logDirectory(folder ?? name)
    mkdirSync(directory, { recursive: true })
    const path = `${directory}/${name}.log`
    begin(path, `${name} ${version} launched`)
    setInterval(() => {
        if (Bun.file(path).size > MAXIMUM_BYTES)
            begin(path, `${name} ${version} continued from ${name}.1.log`)
    }, CHECK_MILLISECONDS).unref()
    return path
}

/** Shifts the files set aside one older, dropping the oldest, and points output at a new `path`. */
function begin(path: string, opening: string): void {
    const stem = path.slice(0, -'.log'.length)
    for (let older = KEPT; older >= 1; older -= 1)
        try {
            renameSync(
                older === 1 ? path : `${stem}.${older - 1}.log`,
                `${stem}.${older}.log`,
            )
        } catch {
            // Fewer launches than `KEPT` have written one.
        }
    const file = openSync(path, 'w')
    writeSync(file, header(opening))
    pointOutputAt(file)
    // The descriptors 1 and 2 hold the file now; on Windows the standard handles are the file's own.
    if (process.platform !== 'win32') closeSync(file)
}

// How a reader who has never seen the file reads it: what wrote it and when, how a `log` line is
// laid out in the format 36.7 picks off a terminal, and where the older files are.
function header(opening: string): string {
    const lines =
        process.env.ABIDE_LOG_FORMAT === 'json'
            ? 'a line from `log` is a JSON object: time, level, namespace, trace, message.'
            : 'a line from `log` is tab-separated: time, level, namespace, trace, message, a newline in the message written as \\n.'
    return `# ${opening} ${new Date().toISOString()}, pid ${process.pid}.
# ${lines} any other line is the app's own console, or the runtime's.
# older output is in the .1.log beside this file, then .2.log, up to .${KEPT}.log.
`
}
