import { lstat, mkdir, readlink, rm, symlink } from 'node:fs/promises' // bun exposes no symlink read, link or stat of its own

import { appOf } from './appOf.ts'
import { powershellQuoted } from './powershellQuoted.ts'
import { ran } from './ran.ts'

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

/**
 * 38.282 — on Windows, adds `directory`, the one the native app's executable stands in, to the
 * user's `Path` through PowerShell, which writes the variable every new terminal reads. Answers what
 * to tell the person.
 */
export async function addedToPath(
    directory: string,
    name: string,
): Promise<string> {
    const quoted = powershellQuoted(directory)
    const script = `$path = [Environment]::GetEnvironmentVariable('Path', 'User'); if ($null -eq $path) { $path = '' }; $parts = $path -split ';' | Where-Object { $_ -ne '' }; if ($parts -notcontains ${quoted}) { [Environment]::SetEnvironmentVariable('Path', (($parts + ${quoted}) -join ';'), 'User') }`
    await ran(['powershell.exe', '-NoProfile', '-Command', script])
    return `Installed \`${name}\`: run it in a new terminal.`
}
