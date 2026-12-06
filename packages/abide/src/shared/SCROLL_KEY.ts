/**
 * The prefix of the `sessionStorage` key an entry's scroll is kept under.
 *
 * 30.30 — the router writes it as a document is left, and the script `render` writes after a page's
 * markup reads it back as the reloaded page parses: a leaf because the server writes the name into
 * the script and the browser writes the entries. The key goes on with the entry's history index and
 * the address it stands at, so two entries of one address keep a scroll each.
 */
export const SCROLL_KEY = 'abide-scroll:'
