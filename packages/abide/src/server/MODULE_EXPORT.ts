/**
 * 34.33 — the prefix a `<script module>`'s top-level bindings are re-exported under by its server
 * module, and the mark around that block in its browser module: what a browser module loaded outside
 * a bundle binds the block from, so one process evaluates it once.
 */
export const MODULE_EXPORT = '__module_'
