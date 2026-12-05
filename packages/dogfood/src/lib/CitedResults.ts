import type { TestRow } from '@abide/harness/rows'

/** What `bun run docs:tests` keeps: every test file a page cites, by its path from the repo's root. */
export type CitedResults = {
    ranAt: string
    files: Record<string, TestRow>
}
