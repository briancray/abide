// 16.126 — A CALL WHOSE ARGS HOLD A `Blob` IS SENT AS A FORM: the args as JSON in the `args` part,
// `null` where each `Blob` stood, and each `Blob` in a part of its own named by the JSON Pointer to
// that place, which the server lays it back in at (16.127). Named by its place rather than by a
// marker in the JSON, so nothing in the args themselves can be mistaken for a file — and a `curl -F`
// can write the same body by hand.

import { ARGS_PART } from './ARGS_PART.ts'
import { pointerToken } from './pointerToken.ts'

/** `args` as the form 16.126 sends them, or `undefined` where they hold no `Blob` and go as JSON. */
export function multipartArgs(args: unknown): FormData | undefined {
    const found: [pointer: string, blob: Blob][] = []
    blobsIn(args, '', found)
    if (found.length === 0) return undefined
    const form = new FormData()
    // A text part, not a `Blob`: one would be sent with a filename, and spooled as a file (16.129).
    form.set(
        ARGS_PART,
        JSON.stringify(args, (_key, value: unknown) =>
            value instanceof Blob ? null : value,
        ),
    )
    for (const [pointer, blob] of found) form.append(pointer, blob)
    return form
}

/** Whether `value` holds a `Blob` anywhere: what 11.88 keys and `heldArgs` leaves uncopied. */
export function holdsBlob(value: unknown): boolean {
    if (value instanceof Blob) return true
    if (value === null || typeof value !== 'object' || value instanceof Date)
        return false
    if (Array.isArray(value)) {
        for (const each of value) if (holdsBlob(each)) return true
        return false
    }
    for (const key of Object.keys(value))
        if (holdsBlob((value as Record<string, unknown>)[key])) return true
    return false
}

function blobsIn(
    value: unknown,
    pointer: string,
    found: [string, Blob][],
): void {
    if (value instanceof Blob) {
        found.push([pointer, value])
        return
    }
    if (value === null || typeof value !== 'object' || value instanceof Date)
        return
    if (Array.isArray(value)) {
        for (let at = 0; at < value.length; at += 1)
            blobsIn(value[at], `${pointer}/${at}`, found)
        return
    }
    for (const key of Object.keys(value))
        blobsIn(
            (value as Record<string, unknown>)[key],
            `${pointer}/${pointerToken(key)}`,
            found,
        )
}
