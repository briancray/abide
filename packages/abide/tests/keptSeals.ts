import { SEALS } from '#server/heldSeals.ts'

/**
 * A keychain a test stands in for: `SEALS` reads and writes the map handed back until `restore`
 * puts the real one back. No test touches the platform's keychain (38.287).
 */
export function keptSeals(): {
    kept: Map<string, string>
    restore: () => void
} {
    const kept = new Map<string, string>()
    const real = { ...SEALS }
    SEALS.get = async (app) => kept.get(app) ?? null
    SEALS.set = async (app, seal) => {
        kept.set(app, seal)
    }
    SEALS.delete = async (app) => {
        kept.delete(app)
    }
    return { kept, restore: () => Object.assign(SEALS, real) }
}
