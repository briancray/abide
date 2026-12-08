// Where `scripts/memberDocs.ts` writes what each member of abide's and the harness's types is for,
// and where `memberDocsOf` reads it.
export const MEMBER_DOCS = Bun.fileURLToPath(
    new URL('../../.member-docs.json', import.meta.url),
)
