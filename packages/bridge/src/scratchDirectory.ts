import { mkdtempSync, rmSync } from 'node:fs' // bun has no temporary directory or recursive remove of its own, and an exit awaits none
import { rm } from 'node:fs/promises' // bun has no recursive remove of its own
import { tmpdir } from 'node:os' // bun exposes no temporary directory of its own

// The directories standing, each from the moment it is made: a signal may come before anyone else holds one.
const STANDING = new Set<string>()

/** Removes every directory standing, by the time it returns: what an exit awaiting nothing does. 44.30. */
export function removeEveryScratchDirectory(): void {
    for (const directory of STANDING)
        rmSync(directory, { recursive: true, force: true })
    STANDING.clear()
}

/** An empty directory of the bridge's own, and the removal of it with all it holds. */
export async function scratchDirectory(): Promise<{
    directory: string
    remove: () => Promise<void>
    /** The same, done by the time it returns. */
    removeNow: () => void
}> {
    const directory = mkdtempSync(`${tmpdir()}/abide-bridge-`)
    STANDING.add(directory)
    return {
        directory,
        // Standing until it is gone: an exit may come before the removal is done.
        remove: async () => {
            await rm(directory, { recursive: true, force: true })
            STANDING.delete(directory)
        },
        removeNow: () => {
            rmSync(directory, { recursive: true, force: true })
            STANDING.delete(directory)
        },
    }
}
