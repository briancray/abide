import { fence, type FenceEntry, promptOf } from './fence.ts'
import { markdownIncremental } from './markdownIncremental.ts'
import {
    inline,
    type LinkTarget,
    referencesOf,
    render,
    SCHEMES,
    sectionEnd,
    settled,
} from './sections.ts'

/**
 * Markdown as HTML that is safe to render as markup: paragraphs, headings, emphasis, code, fenced
 * code, lists and task lists, quotes, rules, tables, links, math kept as its TeX, character
 * references and a few formatting tags, with every other character escaped. Hand what it answers to
 * `raw`.
 */
export function markdown(
    text: string,
    options: {
        /**
         * The schemes a link's address may have, lowercase and without the colon. A link to any
         * other renders as its text, and an address with no scheme is a path on this origin.
         * `['http', 'https', 'mailto']` by default.
         */
        schemes?: readonly string[] | undefined
        /** The level a `#` heading renders at, the deeper ones below it, down to 6. 1 by default. */
        headingLevel?: number | undefined
        /**
         * Where each link `schemes` lets through goes: an address — a path under the app's mount,
         * say — or the address with the `target` and `rel` it opens with (52.40). A link it answers
         * `undefined` for renders as its text.
         */
        href?:
            ((address: string) => string | LinkTarget | undefined) | undefined
        /**
         * 52.42 — the fences drawn, each by the `markdown.fence` of its name. A fence that cannot be
         * read, and one a component draws, is written as code.
         */
        fences?: readonly FenceEntry[] | undefined
        /** Whether `text` is one line of inline marks — a title, a table cell — with no paragraph around it. */
        inline?: boolean | undefined
        /**
         * 52.50 — whether `text` is still being written, a model's answer as it streams: what its
         * end may yet turn into something else — an emphasis, a link, a table — is left out until it
         * can't.
         */
        streaming?: boolean | undefined
    } = {},
): string {
    const settings = {
        schemes: options.schemes ?? SCHEMES,
        headingLevel: options.headingLevel ?? 1,
        href: options.href,
        references: referencesOf(text),
        fences: options.fences ?? [],
        drawing: [],
        problems: undefined,
    }
    const streaming = options.streaming === true
    return options.inline === true
        ? inline(streaming ? settled(text) : text, settings, false)
        : render(text, settings, streaming)
}

// 52.18 — the same document rendered incrementally: sections an app renders itself, each kept while
// the text only grows.
markdown.incremental = markdownIncremental

// 52.130 — one fence declared: its name, what draws it and what an agent is told of it.
markdown.fence = fence

/** 52.135 — what to tell an agent of each of `fences` that carries a `description`: put it in its `system`. */
markdown.prompt = promptOf

/** 52.138 — what is wrong with each fence `text` holds, in words, `[]` where nothing is: what a save answers an agent. */
markdown.problems = function problems(
    text: string,
    options: { fences: readonly FenceEntry[] },
): string[] {
    const found: string[] = []
    render(
        text,
        {
            schemes: SCHEMES,
            headingLevel: 1,
            href: undefined,
            references: referencesOf(text),
            fences: options.fences,
            drawing: [],
            problems: found,
        },
        false,
    )
    return found
}

/**
 * 52.124 — `text` cut into the sections `markdown.incremental` renders it as: each one's source, in
 * order, so the pieces joined are `text`.
 */
markdown.split = function split(text: string): string[] {
    const pieces: string[] = []
    let at = 0
    while (at < text.length) {
        const end = sectionEnd(text, at)
        pieces.push(text.slice(at, end))
        at = end
    }
    return pieces
}

// What `markdown.escape` writes as a reference: the space and the bullet or number a text opens
// with, the space it ends with, every mark, and the colon a bare address is linked by.
const MARKS = /\r\n?|\n|^[\s+-]|^\d+[.)]|\s$|[\\`*_~[\]!<>&$#|]|:(?=\/\/)/g

/**
 * 52.128 — `text` as markdown that shows it exactly as written, on one line: a name or a title put
 * into a heading, a list item, a table cell, an emphasis or a link's text.
 */
// Numeric references and no backslashes: `\(` and `\[` open math (52.49), a backslash is read by a
// table's cells before its marks are, and `\$` still closes a `$$`.
markdown.escape = function escape(text: string): string {
    return text.replace(MARKS, (found) =>
        found[0] === '\n' || found[0] === '\r'
            ? '<br>'
            : `${found.slice(0, -1)}&#${found.charCodeAt(found.length - 1)};`,
    )
}
