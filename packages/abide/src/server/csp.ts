// SECTION 29 — THE SERVER HALF OF `csp` (`#shared/csp.ts`), as one rung (29.1) an app puts in its `middleware`. The
// policy is the baseline (29.5) with the app's `sources` over it, and it goes on a document alone
// (29.2): a policy on JSON or a script restricts nothing, since nothing is rendered from it.
//
// THE NONCE IS MINTED BY WHICHEVER ASKS FIRST — a page reading `csp.nonce` while it renders, or this
// rung writing a document's header — so the two agree, and an answer that is not a document mints none.

import { essenceOf } from '#shared/framing.ts'
import type { Rung } from '#shared/Middleware.ts'
import { randomToken } from '#shared/randomToken.ts'

import { EARLY_CALL_HASH, SCROLL_HASH } from './PageRender.ts'
import { within } from './requestScope.ts'

// 29.5.
const BASELINE: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': ["'self'"],
    'style-src': ["'self'"],
    'img-src': ["'self'", 'data:'],
    'font-src': ["'self'"],
    'connect-src': ["'self'"],
    'style-src-attr': ["'unsafe-inline'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'frame-ancestors': ["'none'"],
    'form-action': ["'self'"],
}

/**
 * This response's nonce, minted on first ask.
 *
 * 29.3, 29.4 — readable in a request scope alone.
 */
export function nonce(): string {
    const scope = within('csp.nonce')
    scope.nonce ??= randomToken(16, 'base64')
    return scope.nonce
}

function policy(
    sources: Record<string, string[]> | undefined,
): (nonce: string) => string {
    // 29.6 — A DIRECTIVE GIVEN IS REPLACED, not added to; 29.7 — an empty one is dropped; 29.8 — one
    // the baseline lacks is added. Merged once, when the rung is built.
    const merged: Record<string, string[]> = { ...BASELINE }
    for (const [name, values] of Object.entries(sources ?? {}))
        if (values.length === 0) delete merged[name]
        else merged[name] = values
    // 29.9 — the inlines `render` emits are permitted by their hashes, whatever `script-src` became.
    const script = merged['script-src']
    if (script !== undefined)
        merged['script-src'] = [...script, EARLY_CALL_HASH, SCROLL_HASH]
    const directives = Object.entries(merged)
    return (given) => {
        let header = ''
        for (const [name, values] of directives) {
            if (header !== '') header += '; '
            header += `${name} ${values.join(' ')}`
            if (name === 'script-src') header += ` 'nonce-${given}'`
        }
        return header
    }
}

export function cspRung(
    sources: Record<string, string[]> | undefined,
): Rung<{ request: Request }, Response> {
    const written = policy(sources)
    return async (next) => {
        const answer = await next()
        // 29.2.
        if (essenceOf(answer.headers.get('content-type')) === 'text/html')
            answer.headers.set('content-security-policy', written(nonce()))
        return answer
    }
}
