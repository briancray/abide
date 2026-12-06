// A BEHAVIOR'S ANATOMY: the markup the page's first example made, read live, trimmed to what a
// stylesheet selects on — the elements carrying an attribute the page's Styling names, and those
// holding them — with every other attribute, class and word left out, so the parts and their states
// read at a glance. Each named attribute is a button; a press of one says what it marks.

import { escapeHtml } from './escapeHtml.ts'

// An attribute a stylesheet can select a part or a state by.
const KEPT = /^(data-|aria-|role$|open$|hidden$|disabled$)/
// Past this many alike siblings — a list's rows — the rest are a count.
const SHOWN_ALIKE = 2
const INDENT = '  '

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

function attributeMarkup(
    attribute: Attr,
    named: ReadonlySet<string>,
): string {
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
    depth: number,
    out: string[],
): void {
    const tag = element.tagName.toLowerCase()
    let attributes = ''
    for (const attribute of element.attributes)
        if (KEPT.test(attribute.name))
            attributes += attributeMarkup(attribute, named)
    const open = `${INDENT.repeat(depth)}&lt;<span class="t-tag">${tag}</span>${attributes}&gt;`
    const kept: Element[] = []
    for (const child of element.children) if (holds(child, named)) kept.push(child)
    const worded = (element.textContent ?? '').trim() !== ''
    if (kept.length === 0) {
        out.push(
            `${open}${worded ? '…' : ''}&lt;/<span class="t-tag">${tag}</span>&gt;`,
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
            out.push(`${INDENT.repeat(depth + 1)}<span class="t-comment">… ${hidden} more</span>`)
            hidden = 0
        }
        linesOf(child, named, depth + 1, out)
    }
    if (hidden > 0)
        out.push(`${INDENT.repeat(depth + 1)}<span class="t-comment">… ${hidden} more</span>`)
    out.push(`${INDENT.repeat(depth)}&lt;/<span class="t-tag">${tag}</span>&gt;`)
}

/** The anatomy of what `frame` holds, as HTML lines, or `''` where nothing in it is named. */
export function anatomyOf(frame: Element, named: ReadonlySet<string>): string {
    const out: string[] = []
    for (const child of frame.children)
        if (holds(child, named)) linesOf(child, named, 0, out)
    return out.join('\n')
}

/** Which of `named` the anatomy of `frame` shows. */
export function shownIn(frame: Element, named: ReadonlySet<string>): Set<string> {
    const shown = new Set<string>()
    for (const element of frame.querySelectorAll('*'))
        for (const attribute of element.attributes)
            if (named.has(attribute.name)) shown.add(attribute.name)
    return shown
}
