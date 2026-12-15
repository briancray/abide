/**
 * The options of a handler abide mounts itself: listed on no generated surface (20.1), since abide
 * mounts it rather than the app's tree.
 */
export const UNLISTED = {
    publish: { mcp: false, cli: false, openapi: false },
} as const
