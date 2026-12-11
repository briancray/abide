import { isRecord } from './isRecord.ts'
import type { JsonValue } from './JsonValue.ts'

/**
 * The path to the first member `document` declares of `format` — `''` where the document is one —
 * or `undefined` where none is: `date-time`, which a `Date` is derived as (19.32), or `binary`,
 * which a `Blob` is (19.33).
 */
export function formatAt(
    document: JsonValue,
    format: string,
    path = '',
): string | undefined {
    if (!isRecord(document)) return undefined
    if (document.format === format) return path
    for (const key in document) {
        const held = document[key] as JsonValue
        if (key === 'properties' && isRecord(held)) {
            for (const name in held) {
                const found = formatAt(
                    held[name] as JsonValue,
                    format,
                    path === '' ? name : `${path}.${name}`,
                )
                if (found !== undefined) return found
            }
            continue
        }
        const at = key === 'items' ? `${path}[]` : path
        if (Array.isArray(held)) {
            for (const each of held) {
                const found = formatAt(each, format, at)
                if (found !== undefined) return found
            }
        } else {
            const found = formatAt(held, format, at)
            if (found !== undefined) return found
        }
    }
    return undefined
}
