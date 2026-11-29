// THE MARKUP AN EXAMPLE MADE, read off the live DOM rather than its source, so what a reader styles
// against is what the browser holds this moment — the parts a headless component spread, the state
// it set — and never a description of it. Comments are the anchors hydration walks, so they are dropped.

import { SITE } from './SITE.ts'
import { VOID_ELEMENTS } from './VOID_ELEMENTS.ts'

// Every name a part is spread under (49.3): `data-tabs-tab` is `tabs`'s tab, `data-tree` is `tree`'s
// own; any other `data-` attribute is a state. The components spreading parts are the pages of the
// two groups that document them, longest first so `data-toggle-group-item` is not `toggle`'s.
const PARTED = new Set(['Headless components', 'Element behaviors'])
const COMPONENTS: string[] = []
for (const group of SITE)
    if (PARTED.has(group.group))
        for (const page of group.pages) {
            const name = /^`(\w+)`$/.exec(page.title)?.[1]
            if (name !== undefined)
                COMPONENTS.push(
                    name.replace(
                        /[A-Z]/g,
                        (letter) => `-${letter.toLowerCase()}`,
                    ),
                )
        }
COMPONENTS.sort((one, other) => other.length - one.length)

// The piece a `data-` attribute names, or undefined where it names a state.
function pieceOf(name: string): string | undefined {
    for (const component of COMPONENTS) {
        if (name === `data-${component}`) return component
        if (name.startsWith(`data-${component}-`))
            return name.slice(`data-${component}-`.length)
    }
    return undefined
}

// A drawing's geometry is long and says nothing a stylesheet reaches, so it alone is cut short; a
// class or a style is what an example is about, and is shown whole.
const DRAWN = new Set(['d', 'points', 'transform'])
const LONG_DRAWING = 48
const INLINE_TEXT = 60
// The bare attribute a component's scoped `<style>` marks its elements with: compiled, never written.
const SCOPE_TOKEN = /^a-[0-9a-z]{6}$/

/** The markup under `root` as indented HTML, one element to a line. */
export function markupOf(root: Element): string {
    const lines: string[] = []
    for (const child of root.childNodes) write(child, 0, lines)
    return lines.join('\n')
}

function write(node: Node, depth: number, lines: string[]): void {
    const indent = '  '.repeat(depth)
    if (node.nodeType === Node.TEXT_NODE) {
        const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim()
        if (text !== '') lines.push(indent + text)
        return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const element = node as Element
    const tag = element.localName
    let open = `<${tag}`
    for (const attribute of element.attributes) {
        if (attribute.value === '' && SCOPE_TOKEN.test(attribute.name)) continue
        const value =
            DRAWN.has(attribute.name) && attribute.value.length > LONG_DRAWING
                ? `${attribute.value.slice(0, LONG_DRAWING)}…`
                : attribute.value
        open +=
            value === ''
                ? ` ${attribute.name}`
                : ` ${attribute.name}="${value}"`
    }
    open += '>'
    if (VOID_ELEMENTS.has(tag)) {
        lines.push(indent + open)
        return
    }
    // An element holding text alone stays on its line, as a reader would write it.
    let onlyText = true
    for (const child of element.childNodes)
        if (child.nodeType === Node.ELEMENT_NODE) onlyText = false
    const text = (element.textContent ?? '').replace(/\s+/g, ' ').trim()
    if (onlyText && text.length <= INLINE_TEXT) {
        lines.push(`${indent}${open}${text}</${tag}>`)
        return
    }
    lines.push(indent + open)
    for (const child of element.childNodes) write(child, depth + 1, lines)
    lines.push(`${indent}</${tag}>`)
}

/**
 * The selectors a stylesheet reaches the markup under `root` by: each part a headless component
 * named (`[data-tabs-tab]`), and each state set on that part — a `data-` attribute of its own (`[data-tabs-tab][data-selected]`), an ARIA state, or a
 * native one like `disabled`. Added to `into`, so a state the reader has only just caused stays
 * listed after it clears.
 */
export function hooksOf(root: Element, into: Set<string>): void {
    for (const element of root.querySelectorAll('*')) {
        const parts: string[] = []
        const states: string[] = []
        for (const attribute of element.attributes) {
            const { name, value } = attribute
            if (name.startsWith('data-')) {
                if (pieceOf(name) !== undefined) parts.push(`[${name}]`)
                else
                    states.push(`[${name}${value === '' ? '' : `="${value}"`}]`)
            } else if (ARIA_STATES.has(name))
                states.push(`[${name}="${value}"]`)
            else if (NATIVE_STATES.has(name)) states.push(`[${name}]`)
        }
        if (parts.length === 0 && states.length === 0) continue
        if (parts.length === 0) parts.push(element.localName)
        for (const part of parts) {
            if (part !== element.localName) into.add(part)
            for (const state of states) into.add(part + state)
        }
    }
}

/**
 * The states the parts under `root` hold right now, each beside the part it is on — `option
 * data-active`, `input aria-expanded` — once per pair, in document order: what a reader's last
 * press turned on, where `hooksOf` keeps every selector the example has ever carried. Only an
 * element carrying a part counts: an attribute on the example's own markup is not a state of the
 * component.
 */
export function statesOf(root: Element): string[] {
    const held = new Set<string>()
    for (const element of root.querySelectorAll('*')) {
        let part: string | undefined
        const on: string[] = []
        for (const { name, value } of element.attributes) {
            if (name.startsWith('data-')) {
                // An element two parts were spread on is named by the first, its own `item` before an
                // `expander` laid beside it.
                const piece = pieceOf(name)
                if (piece !== undefined) part ??= piece
                else if (value !== 'false' && value !== 'closed') on.push(name)
            } else if (ARIA_STATES.has(name)) {
                if (value !== 'false') on.push(name)
            } else if (name === 'open' || name === 'disabled') on.push(name)
        }
        if (part !== undefined)
            for (const state of on) held.add(`${part} ${state}`)
    }
    return [...held]
}

// The ARIA attributes that say what state a part is in, rather than what it names or controls.
const ARIA_STATES = new Set([
    'aria-busy',
    'aria-checked',
    'aria-current',
    'aria-disabled',
    'aria-expanded',
    'aria-invalid',
    'aria-pressed',
    'aria-selected',
])
const NATIVE_STATES = new Set(['disabled', 'open', 'hidden'])
