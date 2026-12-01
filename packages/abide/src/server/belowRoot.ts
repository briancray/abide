/** `path` below `root`, as an error or a route names it, where it lies under it; one outside it as it is. */
export function belowRoot(root: string, path: string): string {
    return path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path
}
