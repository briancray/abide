/**
 * The starters the home page runs, in the order its editor's tabs show them: each the directory it is
 * scaffolded into under `.starters`, the flags `abide scaffold` writes it with, and its tab's label.
 * Each answers below the docs' mount at `/starter/<name>`.
 */
export const STARTERS = [
    { name: 'minimal', flags: ['--bare'], label: 'Minimal' },
    { name: 'todos', flags: [], label: 'Todos' },
] as const
