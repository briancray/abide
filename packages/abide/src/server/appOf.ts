/** The `.app` an executable at `executable` is inside, or `undefined` outside one. */
export function appOf(executable: string): string | undefined {
    return /^(.+\.app)\/Contents\/MacOS\/[^/]+$/.exec(executable)?.[1]
}
