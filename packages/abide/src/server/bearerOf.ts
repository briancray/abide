// RFC 9110 11.1 — a scheme's name is matched whatever its case.
const BEARER = /^bearer +(.+)$/i

/** The token `request` carries as its `authorization` bearer, where it carries one. 26.28. */
export function bearerOf(request: Request | undefined): string | undefined {
    return BEARER.exec(request?.headers.get('authorization') ?? '')?.[1]?.trim()
}
