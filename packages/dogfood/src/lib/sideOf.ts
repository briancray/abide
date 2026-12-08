/**
 * The side a file's code runs on, read off its name: an rpc or server file's on the server, any
 * other `.ts` on both, a stylesheet in the browser, and a `.abide` as its blocks say.
 */
export function sideOf(
    name: string,
): 'server' | 'shared' | 'browser' | 'abide' {
    if (name.endsWith('.rpc.ts') || name.endsWith('.server.ts')) return 'server'
    if (name.endsWith('.ts')) return 'shared'
    if (name.endsWith('.css')) return 'browser'
    return 'abide'
}
