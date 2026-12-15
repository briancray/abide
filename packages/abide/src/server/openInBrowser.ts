/** Opens `address` in the platform's browser. */
export function openInBrowser(address: string): void {
    const command =
        process.platform === 'darwin'
            ? ['open', address]
            : process.platform === 'win32'
              ? ['cmd', '/c', 'start', '', address]
              : ['xdg-open', address]
    Bun.spawn(command, { stdio: ['ignore', 'ignore', 'ignore'] }).unref()
}
