// A BEHAVIOR'S ANATOMY: the markup the page's first example made, read live, trimmed to what a
// stylesheet selects on — the elements carrying an attribute the page's Styling names, and those
// holding them — with every other attribute, class and word left out, so the parts and their states
// read at a glance. Each named attribute is a button; a press of one says what it marks.

import { escapeHtml } from './escapeHtml.ts'
import { kebab } from './kebab.ts'
import { VOID_ELEMENTS } from './VOID_ELEMENTS.ts'

// An attribute a stylesheet can select a part or a state by.
const KEPT = /^(data-|aria-|role$|open$|hidden$|disabled$)/
/** Whether a stylesheet can select a part or a state by the attribute `name`: what the anatomy shows. */
export function isKept(name: string): boolean {
    return KEPT.test(name)
}

// Past this many alike siblings — a list's rows — the rest are a count.
const SHOWN_ALIKE = 2
const INDENT = '  '

/** A spread in an example's source: the tag it is written on, and what it spreads. */
export type Spread = { tag: string; expression: string }

/** Every `{...expression}` an example's source writes on an element, with that element's tag. */
export function spreadsIn(source: string): Spread[] {
    const found: Spread[] = []
    for (const element of source.matchAll(/<([a-z][\w-]*)\b([^<]*?)\/?>/gs))
        for (const [, expression] of (element[2] as string).matchAll(
            /\{\.\.\.([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g,
        ))
            found.push({
                tag: element[1] as string,
                expression: (expression as string).trim(),
            })
    return found
}

/**
 * The spread of `spreads` that put `element`'s parts on it: one written on its tag whose path names
 * the part a `data-` attribute of it ends in — `data-tabs-list` by `panes.list` — its last name
 * ahead of one it names on the way.
 */
function spreadOf(
    element: Element,
    named: ReadonlySet<string>,
    spreads: readonly Spread[],
    used: Set<Spread>,
): Spread | undefined {
    const tag = element.tagName.toLowerCase()
    let best: Spread | undefined
    let bestScore = 0
    for (const spread of spreads) {
        if (spread.tag !== tag) continue
        const names = [...spread.expression.matchAll(/[A-Za-z_$][\w$]*/g)].map(
            (one) => one[0],
        )
        for (const attribute of element.attributes) {
            if (
                !named.has(attribute.name) ||
                !attribute.name.startsWith('data-')
            )
                continue
            for (let at = 0; at < names.length; at += 1) {
                const part = names[at] as string
                if (!attribute.name.endsWith(`-${kebab(part)}`)) continue
                // a spread not yet placed ahead of one already placed, so two fields written apart
                // read apart, and a spread in a loop still names every row it made
                const score =
                    (at === names.length - 1 ? 2 : 1) +
                    (used.has(spread) ? 0 : 0.5)
                if (score > bestScore) {
                    best = spread
                    bestScore = score
                }
            }
        }
    }
    // A spread under a name of the source's own — `{...hint}` — names no part: where it is the one
    // spread written on the element's tag, and the element carries a part, it is that spread.
    if (best === undefined) {
        const onTag = spreads.filter((spread) => spread.tag === tag)
        const carries = [...element.attributes].some(
            (attribute) =>
                named.has(attribute.name) && attribute.name.startsWith('data-'),
        )
        if (onTag.length === 1 && carries) best = onTag[0]
    }
    if (best !== undefined) used.add(best)
    return best
}

/** The attribute names a selector names: `[data-open]`, `[aria-expanded='true']`, `[role=switch]`. */
export function attributesOf(selector: string): string[] {
    const names: string[] = []
    for (const [, name] of selector.matchAll(/\[([\w:-]+)/g))
        names.push(name as string)
    return names
}

/** Whether `element` or anything inside it carries one of `named`. */
function holds(element: Element, named: ReadonlySet<string>): boolean {
    for (const attribute of element.attributes)
        if (named.has(attribute.name)) return true
    for (const child of element.children) if (holds(child, named)) return true
    return false
}

/** What `element` looks like to a stylesheet: its tag and the names of what it carries. */
function shapeOf(element: Element): string {
    const names: string[] = []
    for (const attribute of element.attributes)
        if (KEPT.test(attribute.name)) names.push(attribute.name)
    return `${element.tagName}:${names.sort().join(',')}`
}

function attributeMarkup(attribute: Attr, named: ReadonlySet<string>): string {
    const name = named.has(attribute.name)
        ? `<button type="button" class="anatomy-attr" data-attribute="${escapeHtml(attribute.name)}">${escapeHtml(attribute.name)}</button>`
        : `<span class="anatomy-name">${escapeHtml(attribute.name)}</span>`
    // An id read live is the page's own, and says nothing about the part.
    const value =
        attribute.value === ''
            ? ''
            : /^(aria-(labelledby|describedby|controls|owns|activedescendant))$/.test(
                    attribute.name,
                )
              ? '="…"'
              : `="<span class="t-string">${escapeHtml(attribute.value.length > 24 ? `${attribute.value.slice(0, 22)}…` : attribute.value)}</span>"`
    return ` ${name}${value}`
}

function linesOf(
    element: Element,
    named: ReadonlySet<string>,
    spreads: readonly Spread[],
    used: Set<Spread>,
    depth: number,
    out: string[],
): void {
    const tag = element.tagName.toLowerCase()
    // Where the source put the parts this element carries, as a comment over it.
    const spread = spreadOf(element, named, spreads, used)
    if (spread !== undefined)
        out.push(
            `${INDENT.repeat(depth)}<span class="t-comment">&lt;!-- &lt;${tag} {...${escapeHtml(spread.expression)}}&gt; --&gt;</span>`,
        )
    let attributes = ''
    for (const attribute of element.attributes)
        if (KEPT.test(attribute.name))
            attributes += attributeMarkup(attribute, named)
    const open = `${INDENT.repeat(depth)}&lt;<span class="t-tag">${tag}</span>${attributes}&gt;`
    const kept: Element[] = []
    for (const child of element.children)
        if (holds(child, named)) kept.push(child)
    const worded = (element.textContent ?? '').trim() !== ''
    if (kept.length === 0) {
        out.push(
            VOID_ELEMENTS.has(tag)
                ? open
                : `${open}${worded ? '…' : ''}&lt;/<span class="t-tag">${tag}</span>&gt;`,
        )
        return
    }
    out.push(open)
    let alike = 0
    let previous = ''
    let hidden = 0
    for (const child of kept) {
        const shape = shapeOf(child)
        alike = shape === previous ? alike + 1 : 0
        previous = shape
        if (alike >= SHOWN_ALIKE) {
            hidden += 1
            continue
        }
        if (hidden > 0) {
            out.push(
                `${INDENT.repeat(depth + 1)}<span class="t-comment">… ${hidden} more</span>`,
            )
            hidden = 0
        }
        linesOf(child, named, spreads, used, depth + 1, out)
    }
    if (hidden > 0)
        out.push(
            `${INDENT.repeat(depth + 1)}<span class="t-comment">… ${hidden} more</span>`,
        )
    out.push(
        `${INDENT.repeat(depth)}&lt;/<span class="t-tag">${tag}</span>&gt;`,
    )
}

/** The anatomy of what `frame` holds, as HTML lines, or `''` where nothing in it is named. */
export function anatomyOf(
    frame: Element,
    named: ReadonlySet<string>,
    spreads: readonly Spread[] = [],
): string {
    const out: string[] = []
    for (const child of frame.children)
        if (holds(child, named))
            linesOf(child, named, spreads, new Set(), 0, out)
    return out.join('\n')
}

/** Which of `named` the anatomy of `frame` shows. */
export function shownIn(
    frame: Element,
    named: ReadonlySet<string>,
): Set<string> {
    const shown = new Set<string>()
    for (const element of frame.querySelectorAll('*'))
        for (const attribute of element.attributes)
            if (named.has(attribute.name)) shown.add(attribute.name)
    return shown
}
