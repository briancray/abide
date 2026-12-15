import { lstat, mkdir, readlink, rm, symlink } from 'node:fs/promises' // bun exposes no symlink read, link or stat of its own

import { appOf } from './appOf.ts'

/**
 * Links `executable` as `name` into `directory`, replacing a link of that name abide made — one into
 * a `.app` — and refusing anything else there. Answers what to tell the person. 38.282.
 */
export async function installCommandLine(
    executable: string,
    name: string,
    directory: string,
    path: string,
): Promise<string> {
    const link = `${directory}/${name}`
    const standing = await lstat(link).catch(() => undefined)
    if (standing !== undefined) {
        const target = standing.isSymbolicLink()
            ? await readlink(link)
            : undefined
        if (target === undefined || appOf(target) === undefined)
            throw new Error(
                `${link} is already there, and was not made by an app — move it aside, then install again. RULEBOOK 38.282.`,
            )
        await rm(link)
    }
    await mkdir(directory, { recursive: true })
    await symlink(executable, link)
    return path.split(':').includes(directory)
        ? `Installed \`${name}\`: run it in a terminal.`
        : `Installed \`${name}\` in ${directory}, which your PATH does not hold — add it, then run \`${name}\`.`
}
