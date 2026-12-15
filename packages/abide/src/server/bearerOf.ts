/** The token `request` carries as its `authorization` bearer, where it carries one. */
export function bearerOf(request: Request | undefined): string | undefined {
    const authorization = request?.headers.get('authorization')
    return authorization?.startsWith('Bearer ')
        ? authorization.slice('Bearer '.length).trim()
        : undefined
}
