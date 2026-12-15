/** The environment's value for `key`, trimmed, or `undefined` where it is unset or blank. */
export function envNamed(key: string): string | undefined {
    return process.env[key]?.trim() || undefined
}
