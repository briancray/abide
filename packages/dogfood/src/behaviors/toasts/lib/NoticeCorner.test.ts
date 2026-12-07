import { afterEach, expect, test } from 'bun:test'

import { flushSync, toasts } from '@abide/abide'
import { measure, mount } from '@abide/harness/abide'
import { atMost } from '@abide/harness/gate'

import NoticeCorner from './NoticeCorner.abide'
import ShowOnce from './ShowOnce.abide'
import ToneEdges from './ToneEdges.abide'
import UndoAction from './UndoAction.abide'

const button = (name: string) =>
    [...document.querySelectorAll('button')].find(
        (each) => each.textContent?.trim() === name,
    ) as HTMLButtonElement
const notices = () =>
    [...document.querySelectorAll('[data-notices-notice]')].map((toast) => [
        toast.getAttribute('data-tone'),
        toast.querySelector('[data-notices-text]')?.textContent,
    ])
const press = (name: string) => {
    button(name).click()
    flushSync()
}

// The list is the app's: a notice left up would stand in the next test.
afterEach(() => {
    for (const notice of [...toasts.list.get()]) toasts.dismiss(notice.id)
    flushSync()
})

// 50.17 — NOTICES ON MARKUP THE APP WRITES: the host's region is the `status` the notices are read out
// from, and each lands as an item of the app's list carrying its tone. THE REVERT: spread no
// `shown.region` on the list, and it is no live region — `role` reads null.
test('a notice lands as an item of the list, in a status region', async () => {
    using _corner = await mount(NoticeCorner({}))
    using _tones = await mount(ToneEdges({}))
    const region = document.querySelector('ol') as HTMLElement
    expect(region.getAttribute('role')).toBe('status')
    expect(region.getAttribute('aria-label')).toBe('Notices')
    press("toasts.notify('Failed', { tone: 'error' })")
    expect(notices()).toEqual([['error', 'Failed']])
    expect(
        region.querySelector('li')?.hasAttribute('data-notices-notice'),
    ).toBe(true)
})

// 50.12, 50.71 — A NOTICE ALREADY SHOWING IS NOT ADDED AGAIN: with no `id` it is told apart by a hash
// of itself, so a second press's Sent is the first one's, and an `id` of its own repeats it. THE
// REVERT: have `notify` add a notice whose id the list holds — two Sent show.
test('notifying twice shows one notice, and an id of its own repeats it', async () => {
    using _corner = await mount(NoticeCorner({}))
    using _once = await mount(ShowOnce({}))
    press("toasts.notify('Sent')")
    press("toasts.notify('Sent')")
    expect(notices()).toEqual([['info', 'Sent']])
    toasts.notify('Sent', { id: 'sent-1' })
    toasts.notify('Sent', { id: 'sent-2' })
    flushSync()
    expect(notices().length).toBe(3)
})

// Each notice is its own row, so closing one touches no other. THE REVERT: drop the list's
// `key toast.id`, and closing the first rewrites the second into its place — `attributesSet` reads 1.
test('closing one notice leaves the others where they are', async () => {
    using _corner = await mount(NoticeCorner({}))
    using _tones = await mount(ToneEdges({}))
    press("toasts.notify('Saved')")
    press("toasts.notify('Failed', { tone: 'error' })")
    const [first] = document.querySelectorAll<HTMLButtonElement>(
        '[data-notices-close]',
    )
    const work = measure(() => {
        first?.click()
        flushSync()
    })
    expect(notices()).toEqual([['error', 'Failed']])
    // The one move is the closed notice leaving.
    atMost(work, { nodesCreated: 0, elementsMoved: 1, attributesSet: 0 })
})

// 50.36 — TWO HOSTS STANDING SHOW EACH NOTICE ONCE: the last mounted renders the list, and the other
// renders none rather than a second copy read out twice. THE REVERT: have `toasts.host` hand back the
// notices whether or not it is the last standing, and the notice shows twice.
test('a notice shows once where two hosts stand', async () => {
    using _first = await mount(NoticeCorner({}))
    using _second = await mount(NoticeCorner({}))
    toasts.notify('Saved')
    flushSync()
    expect(notices()).toEqual([['info', 'Saved']])
    expect(document.querySelectorAll('ol')).toHaveLength(2)
})

// 50.18 — THE ACTION PART TAKES THE NOTICE DOWN AND RUNS: Undo reads yes and the notice goes. THE
// REVERT: run the action without closing the notice — it stays in the list.
test('Undo runs the action and takes the notice down, and Close only takes it down', async () => {
    using _corner = await mount(NoticeCorner({}))
    using _undo = await mount(UndoAction({}))
    const undone = () => document.querySelector('p')?.textContent
    press("toasts.notify('Deleted', { action })")
    press('Close')
    expect(undone()).toBe('Undone: no')
    expect(notices()).toEqual([])
    press("toasts.notify('Deleted', { action })")
    expect(notices()).toEqual([['info', 'Deleted']])
    press('Undo')
    expect(undone()).toBe('Undone: yes')
    expect(notices()).toEqual([])
})
