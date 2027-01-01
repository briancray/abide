// A PROCESS OF THE BRIDGE'S, ENDED WITH ALL IT STARTED. A signal reaches one process and nothing under
// it, so an agent ended alone leaves every command it ran in the background running for good (44.152).
// Each is found while the process still runs (`processTable`), told to end, and killed where it has not.

import { processTable } from './processTable.ts'
import { RUN_VARIABLE } from './RUN_VARIABLE.ts'

// 44.153 — what a process is given to end in, told to, before it is killed.
const GRACE_MILLISECONDS = 2_000
// How often what was told to end is looked at again: well inside the time a pid takes to be reused.
const POLL_MILLISECONDS = 25

export type StartedProcess = {
    child: Bun.Subprocess<'pipe', 'pipe', 'pipe'>
    /** Tells it and all it started to end, and kills what has not within the grace. */
    end: () => void
    /** Whether it was told to end, or ended. */
    ending: () => boolean
    /** Settled once it and all it started are gone. */
    gone: Promise<void>
}

// What is not yet gone, for an exit, which awaits nothing.
const STANDING = new Set<Ending>()

/** The ending of one process, and of all it started. */
class Ending {
    #root: number
    #run: string
    // What was told to end and has not yet.
    #told = new Set<number>()
    #killAt = 0
    begun = false

    constructor(root: number, run: string) {
        this.#root = root
        this.#run = run
    }

    /** One look: what is new is told, and past the grace all are killed. Answers whether none is left. */
    look(): boolean {
        const now = performance.now()
        if (!this.begun) {
            this.begun = true
            this.#killAt = now + GRACE_MILLISECONDS
        }
        const table = processTable()
        for (const pid of this.#told)
            if (!table.isRunning(pid)) this.#told.delete(pid)
        const killing = now >= this.#killAt
        // Looked for again each time: one told to end may start another as it does.
        for (const pid of table.startedBy(this.#root, this.#run))
            if (!this.#told.has(pid)) {
                this.#told.add(pid)
                if (!killing) signal(pid, 'SIGTERM')
            }
        if (killing) for (const pid of this.#told) signal(pid, 'SIGKILL')
        // One a kill does not end, nothing does: it is not waited for.
        return this.#told.size === 0 || now >= this.#killAt + GRACE_MILLISECONDS
    }
}

function signal(pid: number, name: NodeJS.Signals): void {
    try {
        process.kill(pid, name)
    } catch {
        // Gone since it was listed.
    }
}

/**
 * Ends all that stands, by the time it returns. 44.30.
 *
 * ON EXIT, so whatever ends the bridge does it: a signal, its site, or the native app quitting.
 */
function endAllNow(): void {
    for (;;) {
        for (const ending of STANDING)
            if (ending.look()) STANDING.delete(ending)
        if (STANDING.size === 0) return
        Bun.sleepSync(POLL_MILLISECONDS)
    }
}

let endsOnExit = false

/** Starts `cmd`, its stdio piped. Throws where it cannot be started. */
export function startProcess(
    cmd: string[],
    options: { cwd: string; env: Record<string, string | undefined> },
): StartedProcess {
    const run = crypto.randomUUID()
    const child = Bun.spawn({
        cmd,
        cwd: options.cwd,
        env: { ...options.env, [RUN_VARIABLE]: run },
        stdin: 'pipe',
        stdout: 'pipe',
        stderr: 'pipe',
        // A group of its own to be found by. On Windows it would be a console window of its own.
        detached: process.platform !== 'win32',
    })
    if (!endsOnExit) {
        endsOnExit = true
        process.once('exit', endAllNow)
    }
    const ending = new Ending(child.pid, run)
    STANDING.add(ending)
    const { promise: gone, resolve } = Promise.withResolvers<void>()
    const look = (): void => {
        if (ending.look()) {
            STANDING.delete(ending)
            resolve()
        } else setTimeout(look, POLL_MILLISECONDS)
    }
    const end = (): void => {
        if (!ending.begun) look()
    }
    // One that ended by itself may have left something running.
    void child.exited.then(end)
    return { child, end, ending: () => ending.begun, gone }
}
