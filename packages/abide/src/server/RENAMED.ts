// WHAT ABIDE ANSWERS FOR A NAME IT NO LONGER HAS: the one that took its place, by kind — a command
// `runCommands` refuses (38.273), a flag it refuses (38.48), a root directory or a Mac bundle file
// the app's walk refuses where it stands (38.265), and an `rpc` option the build refuses at its
// declaration (20.24). One table, so the next rename is a row.

export const RENAMED = {
    /** A command `abide build` replaced, to the command that does its work now. 38.273. */
    commands: {
        compile: 'build --web',
        native: 'build --macos',
        start: "build --web`, then the executable's `start",
    } as Readonly<Record<string, string>>,
    /** A flag, to the sentence naming what replaced it. 38.48. */
    flags: {
        platforms:
            '--target now, which takes several platforms comma-separated',
    } as Readonly<Record<string, string>>,
    /** An `rpc` option, to the sentence naming what replaced it. 20.24. */
    rpcOptions: {
        clients:
            '`publish: { mcp, cli, openapi }` now, which says which listings carry the handler; a page reaches it whatever `publish` says',
    } as Readonly<Record<string, string>>,
    /** A root directory, to where what it holds goes now. 23.34, 38.265. */
    directories: {
        native: 'src/macos/, and its bundle’s files to src/macos/lib/',
    } as Readonly<Record<string, string>>,
    /** A Mac bundle file directly in `src/macos/`, which stands in `src/macos/lib/` now. 38.265. */
    bundleFiles: new Set([
        'Info.plist',
        'entitlements.plist',
        'Package.swift',
        'Contents',
        'Sources',
    ]) as ReadonlySet<string>,
}
