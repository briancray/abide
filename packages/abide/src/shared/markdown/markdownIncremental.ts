// 52.17, 52.18, 52.43 — MARKDOWN RENDERED INCREMENTALLY, as sections an app renders itself: a section a
// stream has moved past is the SAME OBJECT on every later read, so `{#for section of sections key
// section}` keeps its nodes and a chunk re-renders only the section still growing.

import { type Live, live } from '../live.ts'
import { reactive } from '../reactive/index.ts'
import { type FenceEntry, fenceNamed } from './fence.ts'
import {
    drawnFence,
    fenceIn,
    type LinkTarget,
    referencesOf,
    renderSection,
    SCHEMES,
    sectionEnd,
    type Settings,
    settled,
    withLater,
} from './sections.ts'

/** One section of a document: its markup, and the fence it is where it is one `fences` names. */
export type MarkdownSection = {
    /** The section as markup safe to hand `raw`: a fence as its code, where the app draws it. */
    readonly html: string
    /** 52.43 — the fence the section is, where it is one closed fence `fences` names. */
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

type Section = MarkdownSection & { readonly source: string }

/** The sections `source` renders as, kept across every change that only adds to its end. */
export function markdownIncremental(options: {
    /** The markdown to render, as it stands: a stream hands it the text so far. */
    source: Live<string>
    /** As `markdown` takes it. */
    schemes?: Live<readonly string[] | undefined> | undefined
    /** As `markdown` takes it. */
    headingLevel?: Live<number | undefined> | undefined
    /** As `markdown` takes it (52.40). A new function renders every section again. */
    href?: ((address: string) => string | LinkTarget | undefined) | undefined
    /**
     * 52.42, 52.43 — as `markdown` takes it, and the name of a fence the app draws itself. A changed
     * one renders every section again.
     */
    fences?: Live<readonly FenceEntry[] | undefined> | undefined
    /** 52.50 — as `markdown` takes it. */
    streaming?: Live<boolean | undefined> | undefined
}): {
    /** The sections, in order: one kept as the same object while `source` only grows past it. */
    readonly sections: readonly MarkdownSection[]
} {
    // The sections no later text can change, the source and settings they were rendered from, and
    // the section still growing as the last text left it.
    let closed: Section[] = []
    let closedSource = ''
    // The link definitions `closedSource` holds, so a chunk scans only the text past it for more: a
    // section ends outside any fence, so the scan starts there as it would at the top.
    let closedReferences: ReadonlyMap<string, string> = new Map()
    let closedSettings: Settings | undefined
    let open: Section | undefined
    // What an edit inside the text left behind, by source, for the sections it only moved.
    let kept: Map<string, Section[]> | undefined

    // The section `text` renders as — the growing one itself where it closed as the last text left
    // it. 52.43 — `fenceIn` answers nothing for a fence still open, so one still being written
    // renders as `markdown` renders it.
    function sectionOf(text: string, settings: Settings): Section {
        // 52.18 — a section closing as it stood keeps the nodes it rendered while open.
        if (open?.source === text) return open
        const moved = kept?.get(text)?.shift()
        if (moved !== undefined) return moved
        const found = settings.fences.length === 0 ? undefined : fenceIn(text)
        if (
            found === undefined ||
            fenceNamed(settings.fences, found.name) === undefined
        )
            return {
                source: text,
                html: renderSection(text, settings),
                fence: undefined,
            }
        // And a fence the text ended on is the same one once text goes on past it, the blank line
        // after it joining the section.
        const held = open?.fence
        if (
            held !== undefined &&
            held.name === found.name &&
            held.source === found.source &&
            held.info === found.info
        )
            return open as Section
        const drawn = drawnFence(found.name, found.source, found.info, settings)
        return {
            source: text,
            html: drawn.html,
            fence: {
                name: found.name,
                source: found.source,
                info: found.info,
                component: drawn.component as NonNullable<
                    MarkdownSection['fence']
                >['component'],
                props: drawn.props,
                problem: drawn.problem,
            },
        }
    }

    const sections = reactive((): readonly MarkdownSection[] => {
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
        // 52.41 — a definition landing later names links in sections already rendered.
        const sameSettings =
            closedSettings !== undefined &&
            closedSettings.schemes.join() === settings.schemes.join() &&
            closedSettings.headingLevel === settings.headingLevel &&
            closedSettings.href === settings.href &&
            sameFences(closedSettings.fences, settings.fences) &&
            sameReferences(closedSettings.references, settings.references)
        kept = undefined
        if (!sameSettings || !grows) {
            if (sameSettings) kept = bySource(open ? [...closed, open] : closed)
            closed = []
            closedSource = ''
            closedReferences = new Map()
            open = undefined
        }
        closedSettings = settings
        let at = closedSource.length
        let end = sectionEnd(text, at)
        while (end < text.length) {
            closed.push(sectionOf(text.slice(at, end), settings))
            at = end
            end = sectionEnd(text, at)
        }
        if (at > closedSource.length)
            closedReferences = withLater(
                closedReferences,
                referencesOf(text.slice(closedSource.length, at)),
            )
        closedSource = text.slice(0, at)
        const shown: Section[] = closed.slice()
        if (at < text.length) {
            const growing = text.slice(at)
            open = sectionOf(
                live(options.streaming) === true ? settled(growing) : growing,
                settings,
            )
            shown.push(open)
        }
        return shown
    })

    return {
        get sections() {
            return sections.get()
        },
    }
}

// Each of `sections` under its source, two of one source in the order they stand.
function bySource(sections: readonly Section[]): Map<string, Section[]> {
    const found = new Map<string, Section[]>()
    for (const section of sections) {
        const same = found.get(section.source)
        if (same === undefined) found.set(section.source, [section])
        else same.push(section)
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
