/**
 * How long to wait for the tree to stop moving before rebuilding.
 *
 * A save from an editor is more than one event — a write, a rename, an attribute change — and one
 * rebuild per event is several rebuilds for one keystroke. A change is often more than one save:
 * a formatter's pass, a tool writing several files, a branch switched, each a burst tens of
 * milliseconds apart and more. At 25 each landed apart, a rebuild and a reload of every open page a
 * file, so a page reloaded again and again; this long, a burst is one.
 */
export const SETTLE_MILLISECONDS = 150
