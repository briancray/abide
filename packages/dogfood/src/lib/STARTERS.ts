/**
 * The starters `abide scaffold` writes, in the order the home page's editor tabs and its command
 * toggle show them: each the directory it is scaffolded into under `.starters`, the flags it is
 * written with, its label, and the command that writes it. Each answers below the docs' mount at
 * `/starter/<name>`.
 */
export const STARTERS = [
    {
        name: 'minimal',
        flags: [],
        label: 'Minimal',
        command: 'bunx @abide/abide scaffold my-app',
    },
    {
        name: 'todos',
        flags: ['--todo'],
        label: 'Todos',
        command: 'bunx @abide/abide scaffold my-app --todo',
    },
] as const
