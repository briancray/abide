/**
 * 49.3 — `{ [name]: '' }`, typed by `name`'s literal: a part's `data-` attribute spelled from its
 * name, which a computed key alone would type as any string.
 */
export function marker<const Name extends string>(
    name: Name,
): { readonly [Key in Name]: '' } {
    return { [name]: '' } as { readonly [Key in Name]: '' }
}
