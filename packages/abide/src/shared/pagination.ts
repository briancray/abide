// 51.125-51.129 — A RUN OF PAGE NUMBERS: the first, the last and the ones around the page on, the
// rest folded into gaps, with a link per page and one to the page before and after, as parts an app
// spreads onto a nav, links or buttons of its own. Given `href`, each is a link to its page's
// address, so it works before the page hydrates; without, a button that writes `page`.

import { handFocus, nearest } from './handFocus.ts'
import { isUnmodifiedClick } from './isPlainClick.ts'
import { keptFor } from './itemKey.ts'
import { type Live, live } from './live.ts'
import { marker } from './marker.ts'
import { type Bindable, bindable } from './reactive/bindable.ts'
import { type Reactive, reactive } from './reactive/index.ts'
import { untracked } from './reactive/tracking.ts'
import { withPart } from './withPart.ts'

/** How many pages there are, the one on, and where each lives. */
export type PaginationOptions = {
    /** How many pages there are; a function is read live. */
    count: Live<number>
    /** The page on, from `1`: a `Reactive` to read and set. Held by the parts, and handed back as `page`, where none is given. */
    page?: Bindable<number> | undefined
    /** How many pages either side of the page on are listed. `1` by default; a function is read live. */
    around?: Live<number> | undefined
    /** The address of a page, making each part a link to it rather than a button. */
    href?: ((page: number) => string) | undefined
    /** The nav's accessible name. `'Pages'` by default; a function is read live. */
    label?: Live<string> | undefined
}

/**
 * A page's link, or the step before or after it: a link to its address where `href` is given, else a
 * button. Each part adds the `data-pagination-` attribute naming it.
 */
export type PaginationLink = {
    /** `'button'` where no `href` is given. */
    readonly type?: 'button' | undefined
    /** Whether the button cannot turn the page, where no `href` is given. */
    readonly disabled?: boolean | undefined
    /** The page's address where `href` is given, none where the link cannot turn the page. */
    readonly href?: string | undefined
    /** `'true'` where `href` is given and the link cannot turn the page. */
    readonly 'aria-disabled'?: 'true' | undefined
    readonly onclick: (event?: MouseEvent) => void
}

/** The parts `pagination` hands back: `<nav {...list.nav}>`, `<a {...list.link(n)}>`. */
export type Pagination = {
    /** The nav's attributes. */
    readonly nav: {
        readonly 'data-pagination-nav': ''
        readonly 'aria-label': string
    }
    /** The pages listed in order, a `'gap'` standing where pages between two of them are left out. */
    get items(): readonly (number | 'gap')[]
    /** A page's link: to its address, or a button that turns to it. */
    link(page: number): PaginationLink & {
        readonly 'data-pagination-page': ''
        readonly 'aria-current': 'page' | undefined
        readonly 'data-current': '' | undefined
    }
    /** The link to the page before, disabled on the first. */
    readonly previous: PaginationLink & {
        readonly 'data-pagination-previous': ''
    }
    /** The link to the page after, disabled on the last. */
    readonly next: PaginationLink & { readonly 'data-pagination-next': '' }
    /** The page on; written, it turns to that page. */
    readonly page: Reactive<number>
}

/** Pagination over `count` pages, as parts to spread. */
export function pagination(options: PaginationOptions): Pagination {
    const page = bindable(options.page) ?? reactive(1)
    const count = () => Math.max(1, live(options.count))
    const on = () => Math.min(Math.max(1, page.get()), count())
    const { href } = options

    // 51.125 — always `2 × around + 5` entries once there are more pages than that, so the list
    // keeps its length as `page` moves: near an end, the run reaches it instead of a short gap.
    const items = (): (number | 'gap')[] => {
        const last = count()
        const near = Math.max(0, live(options.around) ?? 1)
        const listed: (number | 'gap')[] = []
        if (last <= 2 * near + 5) {
            for (let at = 1; at <= last; at += 1) listed.push(at)
            return listed
        }
        const at = on()
        const leftEdge = at - near <= 3
        const rightEdge = at + near >= last - 2
        const from = leftEdge ? 2 : rightEdge ? last - 2 * near - 2 : at - near
        const to = rightEdge ? last - 1 : leftEdge ? 2 * near + 3 : at + near
        listed.push(1)
        if (!leftEdge) listed.push('gap')
        for (let page = from; page <= to; page += 1) listed.push(page)
        if (!rightEdge) listed.push('gap')
        listed.push(last)
        return listed
    }

    // 51.126 — a link to its address where `href` is given, else a button; either writes `page`.
    const go = <Part extends 'page' | 'previous' | 'next'>(
        to: () => number,
        part: Part,
    ): PaginationLink & {
        readonly [Name in `data-pagination-${Part}`]: ''
    } => {
        const disabled = () => to() < 1 || to() > count() || to() === on()
        const onclick = (event?: MouseEvent): void => {
            // A modified click on a link is the reader asking the browser for it: this page stays on.
            if (
                href !== undefined &&
                event !== undefined &&
                !isUnmodifiedClick(event)
            )
                return
            if (disabled()) return
            page.set(to())
            handOn(event, part)
        }
        const named = marker(`data-pagination-${part}`)
        return href === undefined
            ? withPart({ type: 'button' }, named, {
                  get disabled() {
                      return part !== 'page' && disabled()
                  },
                  onclick,
              })
            : withPart(named, {
                  get href() {
                      return part !== 'page' && disabled()
                          ? undefined
                          : href(to())
                  },
                  get 'aria-disabled'(): 'true' | undefined {
                      return part !== 'page' && disabled() ? 'true' : undefined
                  },
                  onclick,
              })
    }

    // 49.15 — `previous` or `next` stepping to its end hands focus to the other.
    const handOn = (event: MouseEvent | undefined, part: string): void => {
        if (part === 'page') return
        const pressed = event?.currentTarget as HTMLElement | null | undefined
        const atEnd = part === 'next' ? on() >= count() : on() <= 1
        handFocus(pressed, atEnd, () =>
            nearest(
                pressed,
                `[data-pagination-${part === 'next' ? 'previous' : 'next'}]`,
            ),
        )
    }
    // Each page's link built once and kept, as long as the run listed holds it.
    const links = new Map<number, ReturnType<Pagination['link']>>()
    const madeLink = (at: number): ReturnType<Pagination['link']> =>
        withPart(
            go(() => at, 'page'),
            {
                // 51.127
                get 'aria-current'(): 'page' | undefined {
                    return on() === at ? 'page' : undefined
                },
                // 49.17
                get 'data-current'(): '' | undefined {
                    return on() === at ? '' : undefined
                },
            },
        )
    // Read untracked, as a link's spread is where `link` is asked and the run it lists is no part of
    // it; a gap names no link, so it keeps none.
    const listedNow = () =>
        untracked(items, undefined, undefined) as readonly number[]
    const link = (at: number): ReturnType<Pagination['link']> =>
        keptFor(links, at, () => listedNow().length, listedNow, madeLink)

    return {
        // 51.129
        nav: {
            'data-pagination-nav': '',
            get 'aria-label'() {
                return live(options.label) ?? 'Pages'
            },
        },
        get items() {
            return items()
        },
        link,
        // 51.128
        previous: go(() => on() - 1, 'previous'),
        next: go(() => on() + 1, 'next'),
        page,
    }
}
