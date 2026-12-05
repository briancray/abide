/**
 * What a router offers `navigate`: a way to go to a URL, and a way to step the history.
 *
 * Named for what it DOES rather than what it is: `Navigator` is a DOM global, and a routing file
 * is the one place a reader would take the two for each other.
 */
export type Navigable = {
    go(url: URL | string, options: NavigateOptions): Promise<void>
    /** 30.38 — steps the history by `by` entries, settling once the step has arrived. */
    step(by: number): Promise<void>
}

export type NavigateOptions = {
    /** Whether the navigation replaces the history's entry rather than pushing one. */
    replace?: boolean | undefined
    /** Whether the page keeps its scroll rather than going to the top. */
    keepScroll?: boolean | undefined
}

/**
 * The router this document has, or null.
 *
 * 30.7's `navigate` takes a URL and nothing else, so the router it drives cannot be an argument —
 * and a document has exactly one, which is what makes a single slot the honest shape rather than a
 * registry keyed on something.
 *
 * A LEAF, and that is what keeps `#ui` out of `#shared`'s graph: the client router WRITES this on
 * start and `navigate` READS it, so the app-facing name resolves through the shared seam while the
 * implementation stays on the side that has a document. On a server it is null and `navigate`
 * says so.
 */
export const CURRENT_ROUTER: { current: Navigable | null } = { current: null }
