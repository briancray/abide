/** Whether a directory stands at `path`. */
export async function isDirectory(path: string): Promise<boolean> {
    return (
        (
            await Bun.file(path)
                .stat()
                .catch(() => undefined)
        )?.isDirectory() === true
    )
}
