import type { Mount } from '#server/mountHandlers.ts'

/** 19.9, 11.86 — what the annotation of each private handler a file declares derives, by its binding. */
export type DerivedHandlers = Readonly<
    Record<string, Pick<Mount, 'args' | 'takesRecord'>>
>
