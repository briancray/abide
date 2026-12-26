// 34.4, 34.5 — A COMPONENT'S `<style>`, SCOPED TO THE COMPONENT. Every element the component authors
// carries its scope token as a bare attribute, and every selector in its styles requires the token on
// its rightmost compound — so a rule in one component cannot reach an element another component wrote,
// and `:global(…)` is the one way to ask it to.
//
// THE TOKEN IS AN ATTRIBUTE rather than a class, because the `class` attribute is the author's and
// `class:` directives merge into it (32.10) — a token there would be one more writer of a value three
// mechanisms already share.

import { isComponentTag, isSlot } from './classifyTemplate.ts'
import {
    attribute,
    fileBody,
    type InlineComponent,
    type TemplateNode,
    visitBodies,
} from './TemplateNode.ts'
import { isSpace, skipQuoted } from './tokenize.ts'

// What never carries a token: the tags a head contributes, where one stands in the body. The head's
// own contributions never reach here — `parseAbide` splits them off the template, with the document's
// `<html>` and `<body>` and every `<style>`.
const UNSCOPED = new Set(['script', 'title', 'meta', 'link', 'base'])

/** The scope token for the component at `relative`: `a-` and six base-36 characters of its hash. */
export function scopeToken(relative: string): string {
    return `a-${Bun.hash(relative).toString(36).slice(0, 6)}`
}

/**
 * Adds the scope token to every element the component authors; returns each styled body's CSS and
 * token, and `unmark`, which takes every token off again: a parsed file is kept across compiles
 * (`openChecker`), so what one emit adds is that emit's alone.
 *
 * The token is added as a static bare attribute — so the server's markup, a row the browser builds
 * and hydration all carry it with nothing added to any of them.
 *
 * 34.11 — AND A BODY WITH A `<style>` OF ITS OWN adds a token of its own to every element it holds,
 * beside the component's and any enclosing body's, so its rules reach that body and nothing else
 * the component wrote. Numbered in the order the walk meets them, which is the file's, so a body's
 * token is stable across builds.
 *
 * 32.45, 32.47 — AN INLINE COMPONENT'S ELEMENTS ARE ITS FILE'S, marked with every token in force
 * where it is declared, and its own `<style>` is a body's.
 */
export function markScoped(
    file: { template: TemplateNode[]; components: InlineComponent[] },
    token: string,
    tokens: string[],
): { bodies: { css: string; token: string }[]; unmark: () => void } {
    const bodies: { css: string; token: string }[] = []
    const marked: { attributes: unknown[]; written: number }[] = []
    visitBodies(fileBody(file), tokens, (body, around) => {
        const own = bodyTokens(body.style, token, around, bodies)
        for (const node of body.children) {
            // A child's own elements are the child's; what the caller passes between its tags is
            // the caller's, and is marked as the caller's.
            if (
                node.kind !== 'element' ||
                isComponentTag(node.tag) ||
                isSlot(node) ||
                UNSCOPED.has(node.lowerTag)
            )
                continue
            if (own.length === 0) continue
            const { attributes } = node
            marked.push({ attributes, written: attributes.length })
            for (const each of own) attributes.push(attribute(each, '', false))
        }
        return own
    })
    return {
        bodies,
        unmark: () => {
            for (const { attributes, written } of marked)
                attributes.length = written
        },
    }
}

/** The tokens a body's elements carry: the ones around it, and its own where it has a `<style>`. */
function bodyTokens(
    style: string | null,
    token: string,
    tokens: string[],
    bodies: { css: string; token: string }[],
): string[] {
    if (style === null) return tokens
    const body = `${token}-${bodies.length}`
    bodies.push({ css: style, token: body })
    return [...tokens, body]
}

/** The styles, every selector made to require the token. */
export function scopeCss(css: string, token: string): string {
    return scopeRules(css, `[${token}]`)
}

/**
 * Whether a stylesheet names a view transition.
 *
 * 39.7 — a `view-transition-*` property, a `::view-transition*` pseudo-element or an
 * `@view-transition` rule. Comments and strings are skipped, so a rule that was commented out, or a
 * `content:` that spells the words, turns nothing on.
 */
export function namesViewTransition(css: string): boolean {
    for (let at = 0; at < css.length; at += 1) {
        const past = skipOpaque(css, at)
        if (past !== at) {
            at = past - 1
            continue
        }
        if (
            css.startsWith('view-transition', at) &&
            !/[\w-]/.test(css[at - 1] ?? '')
        )
            return true
    }
    return false
}

// Whitespace and comments ahead of a statement, which do not decide whether it is an at-rule.
const LEADING_COMMENTS = /^(?:\s|\/\*[\s\S]*?\*\/)*/

// The block at-rules that hold rules, which `scopeRules` walks into.
const NESTING =
    /^@(media|supports|container|layer|document|starting-style|scope)\b/i

/**
 * `css` with every selector at every level made to require `attribute`.
 *
 * Statements at one level: declarations, at-rules, and qualified rules whose preludes are selector
 * lists. Block at-rules holding rules — `@media`, `@supports`, `@container`, `@layer`,
 * `@document`, `@starting-style`, `@scope` — are walked into; every other at-rule is copied as
 * written, a `@keyframes`' selectors being percentages rather than elements.
 *
 * A QUALIFIED RULE'S BODY IS WALKED TOO, because CSS nests: `.card { .title {…} }` is `.card .title`,
 * and a nested selector left as written reaches a child component's `.title` inside the card. A
 * declaration is a statement ending at its `;` or at the body's end, so it is copied as it stands.
 */
function scopeRules(css: string, attribute: string): string {
    let out = ''
    let at = 0
    while (at < css.length) {
        const open = nextOf(css, at, '{;')
        if (open === -1) {
            out += css.slice(at)
            break
        }
        const prelude = css.slice(at, open)
        if (css[open] === ';') {
            out += css.slice(at, open + 1)
            at = open + 1
            continue
        }
        const close = matching(css, open)
        const body = css.slice(open + 1, close)
        const trimmed = prelude.replace(LEADING_COMMENTS, '').trim()
        if (trimmed.startsWith('@'))
            out += NESTING.test(trimmed)
                ? `${prelude}{${scopeRules(body, attribute)}}`
                : `${prelude}{${body}}`
        else
            out += `${scopeSelectorList(prelude, attribute)}{${scopeRules(body, attribute)}}`
        at = close + 1
    }
    return out
}

/** The index of the next of `stops` at depth zero, outside strings and comments, or -1. */
function nextOf(css: string, from: number, stops: string): number {
    let depth = 0
    for (let at = from; at < css.length; at += 1) {
        const past = skipOpaque(css, at)
        if (past !== at) {
            at = past - 1
            continue
        }
        const char = css[at] as string
        if (char === '(' || char === '[') depth += 1
        else if (char === ')' || char === ']') depth -= 1
        else if (depth === 0 && stops.includes(char)) return at
    }
    return -1
}

/** The offset past the comment, string or escaped character starting at `at`, or `at` when none does. */
function skipOpaque(css: string, at: number): number {
    const char = css[at]
    if (char === '/' && css[at + 1] === '*') {
        const end = css.indexOf('*/', at + 2)
        return end === -1 ? css.length : end + 2
    }
    if (char === '"' || char === "'") return skipQuoted(css, at)
    if (char === '\\') return Math.min(at + 2, css.length)
    return at
}

/** The index of the `}` closing the block the `{` at `open` opens. */
function matching(css: string, open: number): number {
    let depth = 0
    for (let at = open; at < css.length; at += 1) {
        const past = skipOpaque(css, at)
        if (past !== at) {
            at = past - 1
            continue
        }
        const char = css[at] as string
        if (char === '{') depth += 1
        else if (char === '}') {
            depth -= 1
            if (depth === 0) return at
        }
    }
    return css.length
}

function scopeSelectorList(list: string, attribute: string): string {
    const selectors: string[] = []
    let from = 0
    for (;;) {
        const comma = nextOf(list, from, ',')
        const one = list.slice(from, comma === -1 ? list.length : comma)
        selectors.push(scopeSelector(one, attribute))
        if (comma === -1) break
        from = comma + 1
    }
    return selectors.join(',')
}

/**
 * One selector with the token on its rightmost compound and every `:global(…)` unwrapped.
 *
 * 34.4 — THE RIGHTMOST COMPOUND carries the token, ahead of any pseudo-element; 34.5 — one inside
 * `:global(…)` does not, and every `:global(…)` is unwrapped to what it holds.
 */
function scopeSelector(selector: string, attribute: string): string {
    const lead = selector.match(/^\s*/)?.[0] ?? ''
    // A comment after the compound is no part of it, and the space before one no combinator.
    const end = compoundEnd(selector)
    const trail = selector.slice(end)
    const body = selector.slice(0, end).trim()
    if (body === '') return selector
    const split = lastCombinator(body)
    const before = body.slice(0, split)
    const compound = body.slice(split)
    const scoped = compound.startsWith(':global(')
        ? unwrapGlobal(compound)
        : withToken(unwrapGlobal(compound), attribute)
    return `${lead}${unwrapGlobal(before)}${scoped}${trail}`
}

/** Where the last of the selector ends: past it stand only space and comments. */
function compoundEnd(selector: string): number {
    let end = 0
    for (let at = 0; at < selector.length; at += 1) {
        const past = skipOpaque(selector, at)
        if (past === at) {
            if (!isSpace(selector[at] as string)) end = at + 1
            continue
        }
        if (selector[at] !== '/') end = past
        at = past - 1
    }
    return end
}

/**
 * Where the rightmost compound starts: just past the last combinator at depth zero.
 *
 * A comment ends a compound and is never inside one, so its own spaces are not combinators.
 */
function lastCombinator(selector: string): number {
    let depth = 0
    let start = 0
    for (let at = 0; at < selector.length; at += 1) {
        const past = skipOpaque(selector, at)
        if (past !== at) {
            if (selector[at] === '/') start = past
            at = past - 1
            continue
        }
        const char = selector[at] as string
        if (char === '(' || char === '[') depth += 1
        else if (char === ')' || char === ']') depth -= 1
        else if (
            depth === 0 &&
            (isSpace(char) || char === '>' || char === '+' || char === '~')
        )
            start = at + 1
    }
    return start
}

const PSEUDO_ELEMENT = /::|:(before|after|first-line|first-letter)\b/iy

// 34.31 — the `::view-transition…` tree hangs off the document root, which never carries a token.
const VIEW_TRANSITION_PSEUDO = /^::view-transition/i

function withToken(compound: string, attribute: string): string {
    if (VIEW_TRANSITION_PSEUDO.test(compound)) return compound
    for (let at = nextOf(compound, 0, ':'); at !== -1;) {
        PSEUDO_ELEMENT.lastIndex = at
        if (PSEUDO_ELEMENT.test(compound))
            return compound.slice(0, at) + attribute + compound.slice(at)
        at = nextOf(compound, at + 1, ':')
    }
    return compound + attribute
}

/** Where the next `:global(` outside a comment and a string starts, or -1. */
function globalAt(text: string, from: number): number {
    for (let at = from; at < text.length; at += 1) {
        const past = skipOpaque(text, at)
        if (past !== at) at = past - 1
        else if (text.startsWith(':global(', at)) return at
    }
    return -1
}

function unwrapGlobal(text: string): string {
    let out = ''
    let at = 0
    for (;;) {
        const found = globalAt(text, at)
        if (found === -1) return out + text.slice(at)
        out += text.slice(at, found)
        const from = found + ':global('.length
        let depth = 0
        let end = from
        while (end < text.length) {
            const past = skipOpaque(text, end)
            if (past !== end) {
                end = past
                continue
            }
            if (text[end] === '(') depth += 1
            else if (text[end] === ')') {
                if (depth === 0) break
                depth -= 1
            }
            end += 1
        }
        out += text.slice(from, end)
        at = end + 1
    }
}
