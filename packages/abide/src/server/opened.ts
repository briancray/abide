/**
 * Opens `target` — an address in the platform's browser, or an app or a folder — the way the
 * platform opens what is double-clicked; `flags` are macOS `open`'s own (`-g` in the background, `-n`
 * a new instance), which the other platforms' openers have no use for.
 */
export function opened(target: string, flags: readonly string[] = []): void {
    const command =
        process.platform === 'darwin'
            ? ['open', ...flags, target]
            : process.platform === 'win32'
              ? ['cmd', '/c', 'start', '', target]
              : ['xdg-open', target]
    Bun.spawn(command, { stdio: ['ignore', 'ignore', 'ignore'] }).unref()
}
