// Where `bun run docs:tests` keeps what it ran (`CitedResults`), and where a page's Tests and the
// assistant's `results` tool read it.
export const CITED_RESULTS = Bun.fileURLToPath(
    new URL('../../.abide/tests.json', import.meta.url),
)
