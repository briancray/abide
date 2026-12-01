// 51.125-51.129 — `pagination`, its parts read as a template reads them.

import { expect, test } from 'bun:test'

import { flushSync, pagination, reactive } from '#shared'

const click = (part: Record<string, unknown>): void => {
    ;(part.onclick as () => void)()
    flushSync()
}

// THE REVERT: list only the pages within `around` of the page on, and page 1 of ten reads
// [1, 2, 'gap', 10] — four entries where page 5 reads seven.
test('the pages listed hold one length whatever the page on, the rest gaps — 51.125', () => {
    const page = reactive(5)
    const list = pagination({ count: 10, page })
    expect(list.items).toEqual([1, 'gap', 4, 5, 6, 'gap', 10])
    page.set(4)
    flushSync()
    expect(list.items).toEqual([1, 2, 3, 4, 5, 'gap', 10])
    page.set(1)
    flushSync()
    expect(list.items).toEqual([1, 2, 3, 4, 5, 'gap', 10])
    page.set(8)
    flushSync()
    expect(list.items).toEqual([1, 'gap', 6, 7, 8, 9, 10])
    expect(pagination({ count: 3 }).items).toEqual([1, 2, 3])
    expect(pagination({ count: 7 }).items).toEqual([1, 2, 3, 4, 5, 6, 7])
    for (const around of [0, 1, 2, 3]) {
        for (const count of [8, 9, 10, 20, 50]) {
            const lengths = new Set<number>()
            for (let on = 1; on <= count; on += 1) {
                const items = pagination({
                    count,
                    page: reactive(on),
                    around,
                }).items
                lengths.add(items.length)
                expect(items).toContain(on)
                expect([items[0], items.at(-1)]).toEqual([1, count])
                for (let index = 1; index < items.length; index += 1) {
                    const before = items[index - 1] as number | 'gap'
                    const item = items[index]
                    if (item === 'gap' || before === 'gap') continue
                    expect(item).toBe(before + 1)
                }
                for (let index = 1; index < items.length - 1; index += 1) {
                    if (items[index] !== 'gap') continue
                    const span =
                        (items[index + 1] as number) -
                        (items[index - 1] as number)
                    expect(span).toBeGreaterThan(2)
                }
            }
            expect([...lengths]).toEqual([Math.min(count, 2 * around + 5)])
        }
    }
})

// THE REVERT: drop `aria-current` from a page's link, and the page on reads like every other.
test('a page link turns to its page, and the page on is current — 51.126, 51.127', () => {
    const list = pagination({ count: 4 })
    expect(list.link(1)['aria-current']).toBe('page')
    click(list.link(3))
    expect(list.page.get()).toBe(3)
    expect([
        list.link(1)['aria-current'],
        list.link(3)['aria-current'],
    ]).toEqual([undefined, 'page'])
    const linked = pagination({
        count: 4,
        href: (page) => `/deals?page=${page}`,
    })
    expect(linked.link(2).href).toBe('/deals?page=2')
})

// THE REVERT: let `previous` write `page - 1` on the first page, and it turns to page 0.
test('previous and next step one page, and stop at the ends — 51.128, 51.129', () => {
    const list = pagination({ count: 3, label: 'Deal pages' })
    expect([list.previous.disabled, list.next.disabled]).toEqual([true, false])
    click(list.previous)
    expect(list.page.get()).toBe(1)
    click(list.next)
    click(list.next)
    expect([list.page.get(), list.next.disabled]).toEqual([3, true])
    click(list.next)
    expect(list.page.get()).toBe(3)
    const linked = pagination({ count: 3, href: (page) => `?page=${page}` })
    expect([linked.previous.href, linked.previous['aria-disabled']]).toEqual([
        undefined,
        'true',
    ])
    expect(list.nav['aria-label']).toBe('Deal pages')
})

// 51.126 — A MODIFIED CLICK ON A LINK OPENS IT ELSEWHERE, and turns no page here. THE REVERT: write `page`
// whatever the click; the page behind the new tab turns to 3, and then to 4.
test('a modified click on a link turns no page — 51.126', () => {
    const page = reactive(2)
    const list = pagination({ count: 9, page, href: (n) => `?page=${n}` })
    const press = (part: Record<string, unknown>, init: MouseEventInit) =>
        (part.onclick as (event: MouseEvent) => void)(
            new MouseEvent('click', init),
        )
    press(list.link(3), { metaKey: true })
    press(list.next, { ctrlKey: true })
    expect(page.peek()).toBe(2)
    press(list.link(3), {})
    expect(page.peek()).toBe(3)
    const buttons = pagination({ count: 9, page })
    press(buttons.next, { shiftKey: true })
    expect(page.peek()).toBe(4)
})

// 51.126 — ONE ALREADY TAKEN STILL TURNS THE PAGE: an app paging in place keeps its router off the link. THE
// REVERT: ask `isPlainClick`; nothing is written, and the page stays at 2.
test('a plain click whose default is prevented turns the page — 51.126', () => {
    const page = reactive(2)
    const list = pagination({ count: 9, page, href: (n) => `?page=${n}` })
    const taken = new MouseEvent('click', { cancelable: true })
    taken.preventDefault()
    ;(list.link(3).onclick as (event: MouseEvent) => void)(taken)
    expect(page.peek()).toBe(3)
})
