import { rmSync } from 'node:fs' // bun has no recursive remove of its own, and an exit awaits none
import { mkdtemp, rm } from 'node:fs/promises' // bun has no temporary directory or recursive remove of its own
import { tmpdir } from 'node:os' // bun exposes no temporary directory of its own

/** An empty directory of the bridge's own, and the removal of it with all it holds. */
export async function scratchDirectory(): Promise<{
    directory: string
    remove: () => Promise<void>
    /** The same, done by the time it returns. */
    removeNow: () => void
}> {
    const directory = await mkdtemp(`${tmpdir()}/abide-bridge-`)
    return {
        directory,
        remove: () => rm(directory, { recursive: true, force: true }),
        removeNow: () => rmSync(directory, { recursive: true, force: true }),
    }
}
