// 52.17, 52.18, 52.43 — MARKDOWN RENDERED INCREMENTALLY, as blocks an app renders itself: a block a
// stream has moved past is the SAME OBJECT on every later read, so `{#for block of blocks key
// block}` keeps its nodes and a chunk re-renders only the block still growing.

import { type Live, live } from '../live.ts'
import { reactive } from '../reactive/index.ts'
import {
    blocksIn,
    drawnFence,
    fenceIn,
    type LinkTarget,
    referencesOf,
    renderBlock,
    SCHEMES,
    type Settings,
    settled,
    withLater,
} from './blocks.ts'
import { type FenceEntry, fenceNamed } from './fence.ts'

/** One block of a document: its markup, and the fence it is where it is one `fences` names. */
export type MarkdownBlock = {
    /** The block as markup safe to hand `raw`: a fence as its code, where the app draws it. */
    readonly html: string
    /** 52.43 — the fence the block is, where it is one closed fence `fences` names. */
    readonly fence:
        | {
              /** The first word of its info. */
              readonly name: string
              readonly source: string
              /** The rest of its info. */
              readonly info: string
              /** The component that draws it, for a tag: `undefined` where `html` is the drawing. */
              readonly component:
                  ((props: Record<string, unknown>) => object) | undefined
              /** What to spread on `component`. */
              readonly props: Readonly<Record<string, unknown>> | undefined
              /** 52.133 — why it cannot be read, in words. */
              readonly problem: string | undefined
          }
        | undefined
}

/** `source` is what it was rendered from, without the blank lines after it. */
type Block = MarkdownBlock & { readonly source: string }

/** The blocks `source` renders as, each kept while its own text stands. */
export function markdownIncremental(options: {
    /** The markdown to render, as it stands: a stream hands it the text so far. */
    source: Live<string>
    /** As `markdown` takes it. */
    schemes?: Live<readonly string[] | undefined> | undefined
    /** As `markdown` takes it. */
    headingLevel?: Live<number | undefined> | undefined
    /** As `markdown` takes it (52.40). A new function renders every block again. */
    href?: ((address: string) => string | LinkTarget | undefined) | undefined
    /**
     * 52.42, 52.43 — as `markdown` takes it, and the name of a fence the app draws itself. A changed
     * one renders every block again.
     */
    fences?: Live<readonly FenceEntry[] | undefined> | undefined
    /** 52.50 — as `markdown` takes it. */
    streaming?: Live<boolean | undefined> | undefined
}): {
    /** The blocks, in order: each the same object while its own text stands. */
    readonly blocks: readonly MarkdownBlock[]
} {
    // The blocks no later text can change, and the source and settings they were rendered from.
    let closed: Block[] = []
    let closedSource = ''
    // The link definitions `closedSource` holds, so a chunk scans only the text past it for more: a
    // block ends outside any fence, so the scan starts there as it would at the top.
    let closedReferences: ReadonlyMap<string, string> = new Map()
    let closedSettings: Settings | undefined
    // The blocks after those as the last text left them: the one still growing, and one before it
    // that a line half written may yet join.
    let open: Block[] = []

    // 52.18 — the block `source` renders as: one of `standing` where its text is the same.
    function blockOf(
        source: string,
        settings: Settings,
        standing: Map<string, Block[]>,
    ): Block {
        const stood = standing.get(source)?.shift()
        if (stood !== undefined) return stood
        const found = settings.fences.length === 0 ? undefined : fenceIn(source)
        if (
            found === undefined ||
            fenceNamed(settings.fences, found.name) === undefined
        )
            return {
                source,
                html: renderBlock(source, settings),
                fence: undefined,
            }
        const drawn = drawnFence(found.name, found.source, found.info, settings)
        return {
            source,
            html: drawn.html,
            fence: {
                name: found.name,
                source: found.source,
                info: found.info,
                component: drawn.component as NonNullable<
                    MarkdownBlock['fence']
                >['component'],
                props: drawn.props,
                problem: drawn.problem,
            },
        }
    }

    const blocks = reactive((): readonly MarkdownBlock[] => {
        const text = live(options.source) ?? ''
        const grows =
            closedSettings !== undefined && text.startsWith(closedSource)
        const settings: Settings = {
            schemes: live(options.schemes) ?? SCHEMES,
            headingLevel: live(options.headingLevel) ?? 1,
            href: options.href,
            references: grows
                ? withLater(
                      closedReferences,
                      referencesOf(text.slice(closedSource.length)),
                  )
                : referencesOf(text),
            fences: live(options.fences) ?? [],
            drawing: [],
            problems: undefined,
        }
        // 52.41 — a definition landing later names links in blocks already rendered.
        const sameSettings =
            closedSettings !== undefined &&
            closedSettings.schemes.join() === settings.schemes.join() &&
            closedSettings.headingLevel === settings.headingLevel &&
            closedSettings.href === settings.href &&
            sameFences(closedSettings.fences, settings.fences) &&
            sameReferences(closedSettings.references, settings.references)
        const standing = bySource(
            !sameSettings ? [] : grows ? open : [...closed, ...open],
        )
        if (!sameSettings || !grows) {
            closed = []
            closedSource = ''
            closedReferences = new Map()
        }
        closedSettings = settings
        open = []
        const from = closedSource.length
        let at = from
        let closedTo = from
        for (const span of blocksIn(text, from)) {
            let source = text.slice(at, span.end)
            if (span.end === text.length && live(options.streaming) === true)
                source = settled(source)
            const block = blockOf(
                span.unclosed ? source : withoutBlanksAfter(source),
                settings,
                standing,
            )
            at = span.end
            if (span.settled) {
                closed.push(block)
                closedTo = at
            } else open.push(block)
        }
        if (closedTo > from)
            closedReferences = withLater(
                closedReferences,
                referencesOf(text.slice(from, closedTo)),
            )
        closedSource = text.slice(0, closedTo)
        return [...closed, ...open]
    })

    return {
        get blocks() {
            return blocks.get()
        },
    }
}

/** `source` up to the end of its last line that is not blank. */
function withoutBlanksAfter(source: string): string {
    const newline = source.indexOf('\n', source.trimEnd().length)
    return newline === -1 ? source : source.slice(0, newline)
}

// Each of `blocks` under its source, two of one source in the order they stand.
function bySource(blocks: readonly Block[]): Map<string, Block[]> {
    const found = new Map<string, Block[]>()
    for (const block of blocks) {
        const same = found.get(block.source)
        if (same === undefined) found.set(block.source, [block])
        else same.push(block)
    }
    return found
}

function sameFences(
    held: readonly FenceEntry[],
    now: readonly FenceEntry[],
): boolean {
    if (held.length !== now.length) return false
    for (let at = 0; at < held.length; at += 1)
        if (held[at] !== now[at]) return false
    return true
}

function sameReferences(
    held: ReadonlyMap<string, string>,
    now: ReadonlyMap<string, string>,
): boolean {
    if (held.size !== now.size) return false
    for (const [label, url] of now) if (held.get(label) !== url) return false
    return true
}
