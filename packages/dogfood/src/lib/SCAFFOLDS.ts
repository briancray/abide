/** The two starters `abide scaffold` writes, each with the command that writes it: the toggle after Copy picks one. */
export const SCAFFOLDS = [
    { label: 'Minimal', command: 'bunx @abide/abide scaffold my-app' },
    { label: 'Todo', command: 'bunx @abide/abide scaffold my-app --todo' },
] as const
