import { withoutTrailingSlash } from './withoutTrailingSlash.ts'

/** `url` with every `/` it ends in taken off where it is an http or https URL, else `undefined`. */
export function httpBaseOf(url: string): string | undefined {
    return /^https?:\/\//.test(url) && URL.canParse(url)
        ? withoutTrailingSlash(url)
        : undefined
}
