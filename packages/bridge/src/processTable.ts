// THE PROCESSES ONE PROCESS STARTED, read off the system's table. Its process group is not all of them:
// Claude Code runs each shell in a session of its own, and what that shell leaves in the background has
// no parent but pid 1 once the shell exits. What such a process does keep is, on macOS, who is
// responsible for it — the agent, disclaimed by its spawner (44.125) — and on Linux the environment it
// was started with.

import { dlopen, FFIType } from 'bun:ffi'
import { readdirSync, readFileSync } from 'node:fs' // bun lists no directory synchronously, and an exit awaits none

import { RUN_VARIABLE } from './RUN_VARIABLE.ts'

type ProcessTable = {
    /** The pids `root` started and its own, each still running: `run` is its `RUN_VARIABLE`. */
    startedBy: (root: number, run: string) => number[]
    /** Whether `pid` still runs: one exited and not yet reaped does not. */
    isRunning: (pid: number) => boolean
}

function macTable(): ProcessTable {
    const system = dlopen('/usr/lib/libSystem.B.dylib', {
        proc_listallpids: {
            args: [FFIType.ptr, FFIType.i32],
            returns: FFIType.i32,
        },
        getpgid: { args: [FFIType.i32], returns: FFIType.i32 },
        responsibility_get_pid_responsible_for_pid: {
            args: [FFIType.i32],
            returns: FFIType.i32,
        },
    }).symbols
    return {
        startedBy(root) {
            // Room for what starts between the count and the listing.
            const pids = new Int32Array(system.proc_listallpids(null, 0) + 256)
            const count = system.proc_listallpids(pids, pids.byteLength)
            const started: number[] = []
            for (const pid of pids.subarray(0, count))
                // A responsibility ends with the process that held it, so it is read while `root` runs.
                if (
                    pid > 0 &&
                    (system.getpgid(pid) === root ||
                        system.responsibility_get_pid_responsible_for_pid(
                            pid,
                        ) === root)
                )
                    started.push(pid)
            return started
        },
        // No group is answered for one exited and not reaped.
        isRunning: (pid) => system.getpgid(pid) !== -1,
    }
}

/** The state and process group of `pid`, or `undefined` where it is gone. */
function linuxStat(pid: number): { state: string; group: number } | undefined {
    try {
        const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
        // Past the command's name, which is in parentheses and may hold anything.
        const [state = '', , group] = stat
            .slice(stat.lastIndexOf(')') + 2)
            .split(' ')
        return { state, group: Number(group) }
    } catch {
        return undefined
    }
}

const linuxTable: ProcessTable = {
    startedBy(root, run) {
        const marked = `${RUN_VARIABLE}=${run}`
        const started: number[] = []
        for (const name of readdirSync('/proc')) {
            const pid = Number(name)
            if (!Number.isInteger(pid) || !linuxTable.isRunning(pid)) continue
            let environment = ''
            try {
                environment = readFileSync(`/proc/${pid}/environ`, 'latin1')
            } catch {
                // Another user's, or gone since.
            }
            if (
                linuxStat(pid)?.group === root ||
                environment.split('\0').includes(marked)
            )
                started.push(pid)
        }
        return started
    },
    isRunning(pid) {
        const state = linuxStat(pid)?.state
        return state !== undefined && state !== 'Z' && state !== 'X'
    },
}

// Windows has no group to signal, and what a process started there is not found: it is ended alone.
const aloneTable: ProcessTable = {
    startedBy: (root) => (aloneTable.isRunning(root) ? [root] : []),
    isRunning(pid) {
        try {
            process.kill(pid, 0)
            return true
        } catch {
            return false
        }
    },
}

let table: ProcessTable | undefined

/** This system's table, opened by the first process that is ended. */
export function processTable(): ProcessTable {
    table ??=
        process.platform === 'darwin'
            ? macTable()
            : process.platform === 'linux'
              ? linuxTable
              : aloneTable
    return table
}
