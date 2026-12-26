/**
 * 38.174 — what every native window and the iOS and visionOS shell load themselves; any other scheme is
 * the system's to open.
 */
export const WEB_SCHEMES = new Set([
    'http',
    'https',
    'about',
    'blob',
    'data',
    'file',
])
