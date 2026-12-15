/**
 * When each file `pattern` matches under `directory` was last modified, as one string a rebuild
 * compares with the last build's, and those files, sorted; `skipped` leaves out what a build writes
 * there. A native toolchain takes seconds to find nothing to do, and every save of the app asks.
 */
export async function sourceStamp(
    directory: string,
    pattern: string,
    skipped: (file: string) => boolean,
): Promise<{ stamp: string; files: string[] }> {
    const files: string[] = []
    for await (const file of new Bun.Glob(pattern).scan({
        cwd: directory,
        dot: true,
    }))
        if (!skipped(file)) files.push(file)
    files.sort()
    let stamp = ''
    for (const file of files)
        stamp += `${file}:${Bun.file(`${directory}/${file}`).lastModified}\n`
    return { stamp, files }
}
