import { cookies, reactive } from '@abide/abide'

// THE INSPECT DRAWER IS ONE SETTING across the docs: every example's drawer and the home page's
// editor open and shut together, on the tab the reader last chose. Kept in a cookie the server reads,
// so a page is painted as the reader left the last one: `shut`, or the tab open.
export const INSPECT_KEPT = 'abide-docs-inspect'

// What the reader chose on this page, read by every drawer on it at once. Written only by a press,
// so on a server it is never set and every render reads the cookie.
const chosen = reactive<string | undefined>(undefined)

/** The drawer's setting: `shut`, the tab open, or `null` where the reader never chose (shut). */
export function inspectKept(): string | null {
    return chosen.get() ?? cookies().get(INSPECT_KEPT)
}

/** Keeps `value` — `shut` or the tab open — for every drawer, here and on the next page. */
export function keepInspect(value: string): void {
    chosen.set(value)
    cookies().set(INSPECT_KEPT, value, {
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 365,
    })
}
