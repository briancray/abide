/** RFC 6901 — a property name as one token of a JSON Pointer: `~` written `~0`, and `/` written `~1`. */
export function pointerToken(name: string | number): string {
    return typeof name === 'number'
        ? String(name)
        : name.replaceAll('~', '~0').replaceAll('/', '~1')
}

/** RFC 6901 — the property name one token of a JSON Pointer names: `pointerToken` undone. */
export function tokenName(token: string): string {
    return token.replaceAll('~1', '/').replaceAll('~0', '~')
}
