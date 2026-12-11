import { rm } from 'node:fs/promises' // bun exposes no file removal of its own

import { ran } from './ran.ts'

/**
 * Writes to `target` the property list `defaults` holds with every top-level key of the one at
 * `authored` in place of abide's, answering the refusal where `authored` is no dictionary or sets
 * one of `reserved`. 38.225-38.228.
 *
 * The authored file is converted rather than parsed, so any format `plutil` reads, and any value
 * type, passes through as written; `PlistBuddy`'s Merge skips a key already standing, so abide's
 * defaults are merged UNDER the author's.
 */
export async function mergedPlist(
    target: string,
    defaults: string,
    authored: string,
    reserved: readonly string[],
): Promise<string | undefined> {
    if (!(await Bun.file(authored).exists())) {
        await Bun.write(target, defaults)
        return undefined
    }
    let converted: string
    try {
        converted = await ran([
            'plutil',
            '-convert',
            'xml1',
            '-o',
            '-',
            authored,
        ])
    } catch {
        return `${authored} is not a property list.`
    }
    if (!/<plist[^>]*>\s*<dict\s*\/?>/.test(converted))
        return `${authored} holds no dictionary at its root.`
    for (const key of reserved)
        if (
            await ran(['plutil', '-type', key, authored]).then(
                () => true,
                () => false,
            )
        )
            return `${authored} sets ${key}, which abide writes itself.`
    await Bun.write(target, converted)
    const merged = `${target}.defaults`
    await Bun.write(merged, defaults)
    try {
        await ran([
            '/usr/libexec/PlistBuddy',
            '-c',
            `Merge "${merged}"`,
            target,
        ])
    } finally {
        await rm(merged, { force: true })
    }
    return undefined
}

/** The value at `key` — a dotted key path — of the property list `path`, as text. */
export async function plistValue(path: string, key: string): Promise<string> {
    return (
        await ran(['plutil', '-extract', key, 'raw', '-o', '-', path])
    ).trim()
}
