const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']

/** The hardest of `offered` no harder than `asked`, or `undefined` where a model offers none. */
export function effortWithin(
    asked: string,
    offered: readonly string[],
): string | undefined {
    for (let at = EFFORTS.indexOf(asked); at >= 0; at--)
        if (offered.includes(EFFORTS[at] as string)) return EFFORTS[at]
    return undefined
}
