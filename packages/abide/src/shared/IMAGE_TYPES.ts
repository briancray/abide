/**
 * The image types a model is shown (44.36). A leaf, because `assistant` refuses a transcript image of
 * any other and `/__abide/mcp` answers one of any other as its text (20.20).
 */
const NAMES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const

/** One of them: what an image block's `media_type` is typed as. */
export type ImageType = (typeof NAMES)[number]

export const IMAGE_TYPES: ReadonlySet<string> = new Set(NAMES)
