import { lastAtOrBefore } from '#shared/lastAtOrBefore.ts'

import type { Read } from './classifyRead.ts'
import type { Span } from './projectShadow.ts'

/**
 * What the checker answered about one `.abide`: its reads, and the template positions it proved.
 *
 * TWO ANSWERS, KEPT APART. A READ is an occurrence the splice rewrites (`Lowering`); a PROOF is
 * about a whole position — 14.2's "reads nothing reactive" (`proveSlots`) — and rewrites nothing.
 * Both are offsets into the file's projection (`projectShadow`), so an answer holds for any parse
 * of the same source, and every question about a span is asked here rather than re-scanned by
 * each reader.
 */
export class CheckerAnswer {
    /** Ascending by `start`, so a span with none in it is one binary search. */
    readonly reads: readonly Read[]
    /** 14.2 — the start of every template position the checker proved reads nothing reactive. */
    private readonly statics: ReadonlySet<number>
    /**
     * 10.3 — whether the file calls a `reactive.shared` handle, and so opens a share scope of its own.
     * A file with nothing to check declares no handle to call.
     */
    readonly shares: boolean
    /** 34.33 — the names the file's `<script module>` declares at its top, where its server module can hand them to its browser module. */
    readonly moduleNames: readonly string[]

    constructor(
        reads: readonly Read[],
        statics: ReadonlySet<number>,
        shares: boolean,
        moduleNames: readonly string[],
    ) {
        this.reads = reads
        this.statics = statics
        this.shares = shares
        this.moduleNames = moduleNames
    }

    /**
     * Whether the checker proved the position at `span` static.
     *
     * ABSENCE IS LIVE: a file lowered with no checker binds every position, which is the safe side
     * of a question nobody asked.
     */
    isStatic(span: Span): boolean {
        return this.statics.has(span.start)
    }

    /** Whether a read starts inside `span` — one `matches`, where given. */
    holdsRead(span: Span, matches?: (read: Read) => boolean): boolean {
        for (
            let at = this.firstRead(span.start);
            at < this.reads.length;
            at += 1
        ) {
            const read = this.reads[at] as Read
            if (read.start >= span.end) return false
            if (matches === undefined || matches(read)) return true
        }
        return false
    }

    /** The index of the first read starting at or after `offset`: past the last before it, offsets being whole. */
    firstRead(offset: number): number {
        return lastAtOrBefore(this.reads, startOf, offset - 1) + 1
    }
}

const startOf = (read: Read): number => read.start

/** The answer where no checker was asked: no reads, and no position proven. */
export const UNCHECKED = new CheckerAnswer([], new Set(), false, [])
