import type { TestRow } from '@abide/harness/rows'
import type { Bench } from '@abide/harness/runner'

/**
 * What `bun run docs:tests` keeps: every test file a page cites, by its path from the repo's root,
 * and every bench of the docs app, by its path below the app.
 */
export type CitedResults = {
    ranAt: string
    files: Record<string, TestRow>
    benches: Record<string, Omit<Bench, 'file' | 'name' | 'over'>>
}
