// 49.3, 49.8, 49.9 — EVERY HEADLESS COMPONENT IN ONE SHAPE, listed here so a new one is a decision rather
// than an omission: each element's part names it under the attribute named for its function (49.3), each option an app binds is
// optional and handed back (49.8), and the parts are a member per element there is one of and a
// function per item, never a reader taking no argument or an optional one that changes the answer
// (49.9).

import { afterEach, expect, test } from 'bun:test'

import { rpc } from '#server'
import { addressed } from '#server/addressed.ts'
import {
    accordion,
    type Autoscroll,
    autoscroll,
    breadcrumbs,
    calendar,
    type Carousel,
    carousel,
    chart,
    type ChartParts,
    clamp,
    combobox,
    type ComboboxChip,
    type ComboboxParts,
    commandPalette,
    type CommandPaletteParts,
    type CommandParts,
    dialog,
    type DialogParts,
    disclosure,
    drawer,
    dropzone,
    type DropzoneParts,
    flushSync,
    type Form,
    form,
    type FormField,
    jsonInspector,
    type JsonRow,
    lightbox,
    type Listbox,
    listbox,
    type Menu,
    menu,
    pagination,
    pie,
    type PieParts,
    playback,
    popover,
    reactive,
    scrollSpy,
    type Sections,
    select,
    type SelectParts,
    slider,
    type SliderEnd,
    type SliderParts,
    sortableList,
    sortableTable,
    type SortableTableColumn,
    type SortableTableParts,
    type SortableTableRow,
    sparkline,
    type SparklineParts,
    type TabParts,
    type Tabs,
    tabs,
    time,
    type TimeAt,
    type TimeParts,
    toggleGroup,
    type Toolbar,
    toolbar,
    type Tree,
    tree,
    type TreeNode,
    type VirtualList,
    virtualList,
    wizard,
} from '#shared'
import { announce, type AnnouncerHost } from '#shared/announce.ts'
import {
    type NoticeParts,
    notices as noticesList,
    type NoticesHost,
} from '#shared/notices.ts'
import { host as promptsHost } from '#shared/prompts/host.ts'
import type { PromptsHost } from '#shared/prompts/host.ts'
import { collectWatches } from '#shared/reactive/watch.ts'
import { host as tooltipHost } from '#shared/tooltip/host.ts'
import type { TooltipHost } from '#shared/tooltip/host.ts'

afterEach(() => document.body.replaceChildren())

// A host stands as a component's setup stands it: its watches collected, and stopped after.
function standing<Parts>(make: () => Parts): Parts {
    const stops: (() => void)[] = []
    const previous = collectWatches(stops)
    const parts = make()
    collectWatches(previous)
    afterEach(() => {
        for (const stop of stops) stop()
    })
    return parts
}

type Row = { id: string; name: string }
const COLUMN = { key: 'name', label: 'Name' } as const
const ROW: Row = { id: 'ada', name: 'Ada' }
const COMMAND = { label: 'Open', run: () => {} }
// A handler, as `form` is handed one: what it posts to and how it is called.
const ADD = rpc.POST((args: { name: string }) => args)
addressed(ADD, '/deals/shape')

// 49.9 — the members a parts type may not have: a function taking nothing that answers a value, or
// one whose first argument is optional, so calling it two ways answers two things. A `Reactive`
// handed back is a value read by name, and a function answering nothing is an action.
type Misshapen<Parts> = {
    [Key in keyof Parts]-?: Parts[Key] extends { peek: unknown }
        ? never
        : Parts[Key] extends (...given: infer Given) => infer Answer
          ? Given extends []
              ? Answer extends void
                  ? never
                  : Key
              : [] extends Given
                ? Key
                : never
          : never
}[keyof Parts]

// Refused by the checker where `Parts` has a member 49.9 refuses, naming it.
function shaped<Parts>(
    ..._: [Misshapen<Parts>] extends [never] ? [] : [Misshapen<Parts>]
): void {}

// THE REVERT: type `Tabs`'s `panel` as `panel(key?: string)` again, and `bun run typecheck` names it.
test('every part is a member, a function of its item, or an action — 49.9', () => {
    shaped<Tabs<string>>()
    shaped<TabParts>()
    shaped<Menu>()
    shaped<Listbox<string>>()
    shaped<Tree<string>>()
    shaped<TreeNode>()
    shaped<SliderEnd>()
    shaped<CommandPaletteParts>()
    shaped<CommandParts>()
    shaped<ComboboxParts<string>>()
    shaped<ComboboxChip>()
    shaped<SelectParts<string>>()
    shaped<SelectParts<string, true>>()
    shaped<SortableTableParts<Row>>()
    shaped<SortableTableColumn>()
    shaped<SortableTableRow>()
    shaped<DialogParts>()
    shaped<TimeParts>()
    shaped<TimeAt>()
    shaped<NoticesHost>()
    shaped<NoticeParts>()
    shaped<PromptsHost>()
    shaped<TooltipHost>()
    shaped<ChartParts>()
    shaped<PieParts>()
    shaped<SparklineParts>()
    shaped<Form<typeof ADD>>()
    shaped<FormField>()
    shaped<DropzoneParts>()
    shaped<Autoscroll>()
    shaped<AnnouncerHost>()
    shaped<VirtualList<number>>()
    shaped<Sections<string>>()
    shaped<Carousel<string>>()
    shaped<Toolbar>()
    shaped<SliderParts>()
    shaped<SliderParts<true>>()
    expect(true).toBe(true)
})

// Every element part each headless component hands back, built with the least each takes.
function elementParts(): Record<string, unknown> {
    const view = tabs({ items: ['a'] })
    const opener = menu()
    const nodes = tree<string>({ roots: ['a'], children: () => undefined })
    const thumbs = slider({ label: 'Amount', range: true })
    const palette = commandPalette({ commands: [COMMAND] })
    const box = combobox({ options: () => ['a'], multiple: true })
    const choose = select({ options: ['a'] })
    const table = sortableTable({
        rows: [ROW],
        columns: [COLUMN],
        key: (row) => row.id,
    })
    const modal = dialog()
    const seen = time()
    const notices = standing(() => noticesList().host())
    const asked = standing(() => promptsHost())
    const hints = standing(() => tooltipHost())
    const plot = chart({
        label: 'Won',
        series: () => [{ label: 'Won', values: [1, 2], kind: 'column' }],
    })
    const ring = pie({ label: 'Mix', slices: [{ label: 'a', value: 1 }] })
    const trend = sparkline({ label: 'Trend', values: [1, 2] })
    const deal = form(ADD)
    const drop = dropzone()
    const follow = autoscroll()
    const regions = standing(() => announce.host())
    const long = virtualList({ items: [1, 2, 3] })
    const keys = listbox({ options: ['a'] })
    const slides = carousel({ items: ['a', 'b'] })
    const spy = scrollSpy({ items: ['a', 'b'] })
    // Typed into, so each has a run of its label marked.
    for (const input of [palette.input, box.input])
        (input.oninput as (event: Event) => void)({
            currentTarget: { value: 'O' },
        } as unknown as Event)
    const notice = {
        id: 1,
        text: 'Saved',
        tone: 'info',
        attributes: {},
    } as unknown as Parameters<NoticesHost['notice']>[0]
    return {
        'accordion.item.button': accordion().item('a').button,
        'accordion.item.region': accordion().item('a').region,
        'listbox.listbox': keys.listbox,
        'listbox.option': keys.option('a'),
        'tabs.list': view.list,
        'tabs.panel': view.panel,
        'tabs.tab.button': view.tab('a').button,
        'tabs.tab.panel': view.tab('a').panel,
        'menu.trigger': opener.trigger,
        'menu.menu': opener.menu,
        'tree.tree': nodes.tree,
        'tree.node.item': nodes.node('a').item,
        'tree.node.group': nodes.node('a').group,
        'tree.node.expander': nodes.node('a').expander,
        'slider.root': thumbs.root,
        'slider.track': thumbs.track,
        'slider.fill': thumbs.fill,
        'slider.end.thumb': thumbs.end(0).thumb,
        'slider.end.input': thumbs.end(0).input,
        'slider.thumb': slider({ label: 'Amount' }).thumb,
        'toolbar.toolbar': toolbar().toolbar,
        'toolbar.item': toolbar().item,
        'toolbar.menubar': toolbar({ role: 'menubar' }).toolbar,
        'commandPalette.dialog': palette.dialog,
        'commandPalette.input': palette.input,
        'commandPalette.listbox': palette.listbox,
        'commandPalette.empty': palette.empty,
        'commandPalette.command.option': palette.command(COMMAND).option,
        'commandPalette.command.label': palette.command(COMMAND).label,
        'commandPalette.command.key': palette.command(COMMAND).key,
        'commandPalette.command.runs.match': palette
            .command(COMMAND)
            .runs.find((run) => run.match !== undefined)?.match,
        'combobox.root': box.root,
        'combobox.input': box.input,
        'combobox.popup': box.popup,
        'combobox.listbox': box.listbox,
        'combobox.empty': box.empty,
        'combobox.chips': box.chips,
        'combobox.option': box.option('a'),
        'combobox.runs.match': box
            .runs('o')
            .find((run) => run.match !== undefined)?.match,
        'combobox.chip.chip': box.chip('a').chip,
        'combobox.chip.remove': box.chip('a').remove,
        'select.root': choose.root,
        'select.trigger': choose.trigger,
        'select.popup': choose.popup,
        'select.listbox': choose.listbox,
        'select.option': choose.option('a'),
        'select.input': choose.input,
        'sortableTable.table': table.table,
        'sortableTable.column.header': table.column(COLUMN).header,
        'sortableTable.column.sort': table.column(COLUMN).sort,
        'sortableTable.column.cell': table.column(COLUMN).cell,
        'sortableTable.row.row': table.row(ROW).row,
        'sortableTable.row.select': table.row(ROW).select,
        'sortableTable.row.checkbox': table.row(ROW).checkbox,
        'sortableTable.row.detail': table.row(ROW).detail,
        'sortableTable.selectAll.select': table.selectAll.select,
        'sortableTable.selectAll.checkbox': table.selectAll.checkbox,
        'dialog.dialog': modal.dialog,
        'time.at.time': seen.at(0).time,
        'notices.host.region': notices.region,
        'notices.host.notice.notice': notices.notice(notice).notice,
        'notices.host.notice.text': notices.notice(notice).text,
        'notices.host.notice.action': notices.notice(notice).action,
        'notices.host.notice.close': notices.notice(notice).close,
        'prompts.host.dialog': asked.dialog,
        'prompts.host.form': asked.form,
        'prompts.host.title': asked.title,
        'prompts.host.body': asked.body,
        'prompts.host.field': asked.field,
        'prompts.host.input': asked.input,
        'prompts.host.error': asked.error,
        'prompts.host.confirm': asked.confirm,
        'prompts.host.cancel': asked.cancel,
        'prompts.host.actions': asked.actions,
        'tooltip.host.hint': hints.hint,
        'chart.root': plot.root,
        'chart.tip': plot.tip,
        'chart.yTicks.grid': plot.yTicks[0]?.grid,
        'chart.yTicks.text': plot.yTicks[0]?.text,
        'chart.xTicks.text': plot.xTicks[0]?.text,
        'chart.xTicks.grid': plot.xTicks[0]?.grid,
        'chart.marks.columns': plot.marks[0]?.columns,
        'chart.bars.rect': plot.bars[0]?.rect,
        'chart.points.circle': plot.points[0]?.circle,
        'pie.svg': ring.svg,
        'pie.slices.circle': ring.slices[0]?.circle,
        'sparkline.svg': trend.svg,
        'sparkline.line': trend.line,
        'sparkline.area': trend.area,
        'sparkline.bars': trend.bars,
        'sparkline.dot': trend.dot,
        'form.form': deal.form,
        'form.error': deal.error,
        'form.submit': deal.submit,
        'form.reset': deal.reset,
        'form.field.input': deal.field('name').input,
        'form.field.error': deal.field('name').error,
        'dropzone.host': drop.host,
        'dropzone.input': drop.input,
        'autoscroll.host': follow.host,
        'autoscroll.jump': follow.jump,
        'announce.host.polite': regions.polite,
        'announce.host.assertive': regions.assertive,
        'virtualList.host': long.host,
        'carousel.host': slides.host,
        'carousel.item': slides.item('a'),
        'carousel.previous': slides.previous,
        'carousel.next': slides.next,
        'virtualList.item': long.item({ item: 1, index: 0, key: '1' }),
        'virtualList.sections.host': long.sections.host,
        'virtualList.sections.jump': long.sections.jump({
            label: 'a',
            index: 0,
        }),
        'scrollSpy.host': spy.host,
        'scrollSpy.jump': spy.jump('a'),
    }
}

// THE REVERT: write `tabs`'s list's `'data-tabs-list'` as `'data-part': 'list'` again, and `tabs.list` is
// named — as is a `combobox` option that carried only the `data-listbox-option` of the `listbox` part it is
// built on.
test("every element part names its element by an attribute under its function's name — 49.3", () => {
    const unnamed: string[] = []
    for (const [name, part] of Object.entries(elementParts())) {
        const base = `data-${(name.split('.')[0] as string).replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`
        const record = (part ?? {}) as Record<string, unknown>
        let named = false
        for (const attribute of Object.keys(record))
            if (
                (attribute === base || attribute.startsWith(`${base}-`)) &&
                record[attribute] === ''
            )
                named = true
        if (!named || record['data-part'] !== undefined) unnamed.push(name)
    }
    expect(unnamed).toEqual([])
})

// A `Reactive` the parts read and write: read through `get`, and set.
const held = (value: unknown): boolean =>
    typeof (value as { get?: unknown } | null)?.get === 'function' &&
    typeof (value as { set?: unknown }).set === 'function'

// THE REVERT: hand back `combobox`'s parts without `value`, and `combobox.value` is named.
test('every option an app binds is optional and handed back, and every id is made — 49.8', () => {
    const view = tabs({ items: ['a', 'b'] })
    const opener = menu()
    const nodes = tree<string>({ roots: ['a'], children: () => undefined })
    const thumbs = slider({ label: 'Amount', range: true, min: 10, max: 40 })
    const palette = commandPalette({ commands: [COMMAND] })
    const box = combobox({ options: () => ['a', 'b'] })
    const choose = select({ options: ['a', 'b'] })
    const table = sortableTable({
        rows: [ROW],
        columns: [COLUMN],
        key: (row) => row.id,
    })
    const modal = dialog()
    const keys = listbox({ options: () => ['a'] })
    const drop = dropzone()
    const follow = autoscroll()
    const slides = carousel({ items: ['a', 'b'] })
    const handed: Record<string, unknown> = {
        'tabs.selected': view.selected,
        'menu.open': opener.open,
        'tree.expanded': nodes.expanded,
        'tree.selected': nodes.selected,
        'slider.value': thumbs.value,
        'commandPalette.open': palette.open,
        'combobox.value': box.value,
        'select.value': choose.value,
        'listbox.selected': keys.selected,
        'sortableTable.sort': table.sort,
        'sortableTable.selected': table.selected,
        'dialog.open': modal.open,
        'dropzone.files': drop.files,
        'autoscroll.following': follow.following,
        'carousel.selected': slides.selected,
    }
    const missing: string[] = []
    for (const [name, value] of Object.entries(handed))
        if (!held(value)) missing.push(name)
    expect(missing).toEqual([])
    // Each starts from its default, and a write is what is read.
    expect(view.selected.get()).toBe('a')
    view.selected.set('b')
    expect(view.selected.get()).toBe('b')
    expect(thumbs.value.get()).toEqual([10, 40])
    expect(box.value.get()).toBeUndefined()
    expect(drop.files.get()).toEqual([])
    // An id made where none was given, readable among the parts.
    expect(box.id).toMatch(/^combobox-/)
    expect(box.input.id).toBe(box.id)
    expect(choose.id).toMatch(/^select-/)
    expect(choose.trigger.id).toBe(choose.id)
    expect(keys.id).toMatch(/^listbox-/)
    // A string is its own key and label.
    expect(box.option('a').id).toBe(
        keys.idOf('a').replace(keys.id, `${box.id}`),
    )
})

// 49.8, 32.6 — A `{ get, set }` PAIR BINDS AN OPTION AS ITS `Reactive` DOES: the parts read through
// `get` and write through `set`, and what they hand back is a `Reactive` over the pair — its value
// what `get` answers, moving when what `get` reads does, not when the write lands. THE REVERT: drop the
// `bindable` call in `toggleGroup` (or any one component) and the pair is called as a `Reactive`,
// throwing where the parts first read it.
test('every option an app binds takes a { get, set } pair — 49.8, 32.6', () => {
    const source = reactive<string | undefined>('a')
    const written: unknown[] = []
    const pair = {
        get: () => source.get(),
        set: (key: string | undefined) => {
            written.push(key)
        },
    }
    const view = tabs({ items: ['a', 'b'], selected: pair })
    expect(held(view.selected)).toBe(true)
    expect(view.selected.get()).toBe('a')
    view.selected.set('b')
    flushSync()
    // The write went through `set`, and the value stays `get`'s until the source moves.
    expect(written).toEqual(['b'])
    expect(view.selected.get()).toBe('a')
    source.set('b')
    flushSync()
    expect(view.selected.get()).toBe('b')
    const open = { get: () => true, set: () => {} }
    const bound: Record<string, unknown> = {
        'dialog.open': dialog({ open }).open,
        'commandPalette.open': commandPalette({ commands: [COMMAND], open })
            .open,
        'menu.open': menu({ open }).open,
        'autoscroll.following': autoscroll({ following: open }).following,
    }
    const unread: string[] = []
    for (const [name, value] of Object.entries(bound))
        if (!held(value) || (value as { get(): unknown }).get() !== true)
            unread.push(name)
    expect(unread).toEqual([])
})

// 33.5, 49.11 — AN OPTION HANDED AS AN ACCESSOR STAYS LIVE: a component hands its props over as
// accessors, and the parts read them as they are used, so a prop that changes after mount reaches
// the markup. THE REVERT: destructure `labels` in `slider` (or `label` in `commandPalette`, or `key` in
// `combobox`) at setup -> the old value stays.
test('options handed as accessors are read as they are used — 33.5, 49.11', () => {
    let labels: readonly [string, string] = ['Least', 'Most']
    let named = 'Commands'
    let keyOf = (item: string) => item
    const thumbs = slider({
        label: 'Amount',
        range: true,
        get labels() {
            return labels
        },
    })
    const palette = commandPalette({
        commands: [COMMAND],
        get label() {
            return named
        },
    })
    const box = combobox({
        options: () => ['a'],
        get key() {
            return keyOf
        },
    })
    const before = [
        thumbs.end(0).thumb['aria-label'],
        palette.listbox['aria-label'],
        box.option('a').id,
    ]
    labels = ['Floor', 'Ceiling']
    named = 'Actions'
    keyOf = (item) => `${item}-moved`
    const after = [
        thumbs.end(0).thumb['aria-label'],
        palette.listbox['aria-label'],
        box.option('a').id,
    ]
    expect(before.slice(0, 2)).toEqual(['Least', 'Commands'])
    expect(after.slice(0, 2)).toEqual(['Floor', 'Actions'])
    expect(after[2]).not.toBe(before[2])
})

// 49.8 — EVERY HEADLESS COMPONENT THAT WRITES IDS TAKES ONE, and hands it back. THE REVERT: make `menu`'s id
// alone and ignore the option -> 'menu' answers its own id where 'given-menu' is due.
test('every headless component that writes ids takes the id given and hands it back — 49.8', () => {
    const made: Record<string, { id: string }> = {
        listbox: listbox({ id: 'given-listbox', options: ['a'] }),
        combobox: combobox({ id: 'given-combobox', options: ['a'] }),
        commandPalette: commandPalette({
            id: 'given-commandPalette',
            commands: [COMMAND],
        }),
        tabs: tabs({ id: 'given-tabs', items: ['a'] }),
        tree: tree<string>({
            id: 'given-tree',
            roots: ['a'],
            children: () => undefined,
        }),
        slider: slider({ id: 'given-slider', label: 'Amount' }),
        menu: menu({ id: 'given-menu' }),
        chart: chart({ id: 'given-chart', label: 'Won', series: [] }),
        carousel: carousel({ id: 'given-carousel', items: ['a'] }),
    }
    const wrong: string[] = []
    for (const [name, parts] of Object.entries(made))
        if (parts.id !== `given-${name}`) wrong.push(`${name}: ${parts.id}`)
    expect(wrong).toEqual([])
})

// 49.10 — A VALUE OPTION TAKES THE VALUE ITSELF as well as a function answering it: a list handed as a
// constant is listed. THE REVERT: call `options` as a function in `listbox` -> it throws on the array.
test('a value option takes the value itself or a function answering it — 49.10', () => {
    const constant = listbox({ options: ['a', 'b'] })
    const answered = listbox({ options: () => ['a', 'b'] })
    expect([constant.active, answered.active]).toEqual(['a', 'a'])
})

// 49.10 — A FUNCTION THAT ANSWERS NOTHING TAKES THE DEFAULT, as the option left out does: a component
// hands an unset prop over as `() => prop`. THE REVERT: apply the default before the read
// (`live(options.labels ?? DEFAULT_LABELS)`) -> the thumb's name throws on undefined.
test('an option answering undefined takes its default, as one left out does — 49.10', () => {
    const unset = (): undefined => undefined
    const thumbs = slider({
        label: 'Amount',
        range: true,
        labels: unset as never,
        min: unset as never,
        max: unset as never,
    })
    const palette = commandPalette({
        commands: [COMMAND],
        label: unset as never,
    })
    expect([
        thumbs.end(0).thumb['aria-label'],
        thumbs.end(0).thumb['aria-valuemin'],
        thumbs.end(1).thumb['aria-valuemax'],
        palette.listbox['aria-label'],
    ]).toEqual(['Minimum', 0, 100, 'Commands'])
})

// 49.17 — WHAT A PART SAYS IN ARIA IT SAYS IN A `data-` ATTRIBUTE TOO: `data-current` beside an
// `aria-current`, and `data-open` beside an `aria-expanded` of `true`. Each part is read in both states.
// THE REVERT: drop `data-open` from `tree`'s item, and `tree.node.item open` is named.
test('a part carrying aria-current or aria-expanded carries data-current or data-open with it — 49.17', () => {
    const named = (crumb: string) => `/${crumb}`
    const crumbs = breadcrumbs({ trail: ['home', 'deals'], href: named })
    const list = pagination({ count: 3 })
    const steps = wizard({ steps: ['plan', 'pay'] })
    // With no month written it shows today's, so today is among its cells.
    const days = calendar()
    const cells = days.months[0]?.weeks.flat() ?? []
    const today = cells.find((day) => day.cell['aria-current'] !== undefined)
    const other = cells.find((day) => day !== today)
    const nodes = tree<string>({
        roots: ['a', 'b'],
        children: (node) => (node === 'a' ? ['a1'] : undefined),
        expanded: reactive<readonly string[]>(['a']),
    })
    const long = virtualList({ items: [1, 2], section: (item) => `s${item}` })
    const spy = scrollSpy({ items: ['a', 'b'] })
    const shown = popover()
    const box = combobox({ options: () => ['a'] })
    const choose = select({ options: ['a'] })
    const palette = commandPalette({ commands: [COMMAND] })
    const more = disclosure({ open: reactive(true) })
    const opener = menu()
    const parts: Record<string, unknown> = {
        'breadcrumbs.link current': crumbs.link('deals'),
        'breadcrumbs.link': crumbs.link('home'),
        'pagination.link current': list.link(1),
        'pagination.link': list.link(2),
        'wizard.step current': steps.step('plan'),
        'wizard.step': steps.step('pay'),
        'calendar.day today': today?.cell,
        'calendar.day': other?.cell,
        'virtualList.sections.jump current': long.sections.jump({
            label: 's1',
            index: 0,
        }),
        'virtualList.sections.jump': long.sections.jump({
            label: 's2',
            index: 1,
        }),
        'scrollSpy.jump current': spy.jump('a'),
        'scrollSpy.jump': spy.jump('b'),
        'tree.node.item open': nodes.node('a').item,
        'tree.node.item leaf': nodes.node('b').item,
        'popover.trigger': shown.trigger,
        'popover.anchor': shown.anchor,
        'menu.trigger': opener.trigger,
        'combobox.input': box.input,
        'select.trigger': choose.trigger,
        'commandPalette.input': palette.input,
        'disclosure.button open': more.button,
    }
    const unpaired: string[] = []
    const check = (name: string, part: Record<string, unknown>): void => {
        if (
            'aria-current' in part &&
            (part['aria-current'] !== undefined) !==
                (part['data-current'] === '')
        )
            unpaired.push(`${name}: data-current`)
        if (
            'aria-expanded' in part &&
            (part['aria-expanded'] === 'true') !== (part['data-open'] === '')
        )
            unpaired.push(`${name}: data-open`)
    }
    for (const [name, part] of Object.entries(parts))
        check(name, part as Record<string, unknown>)
    // Closed, then: what was open reads closed, and what was shut reads open.
    shown.open.set(true)
    more.open.set(false)
    nodes.expanded.set([])
    check('popover.trigger opened', shown.trigger)
    check('popover.anchor opened', shown.anchor)
    check('disclosure.button shut', more.button)
    check('tree.node.item shut', nodes.node('a').item)
    ;(box.input.oninput as (event: Event) => void)({
        currentTarget: { value: 'a' },
    } as unknown as Event)
    check('combobox.input opened', box.input)
    choose.open.set(true)
    check('select.trigger opened', choose.trigger)
    expect(unpaired).toEqual([])
    // Each state read here holds in one of the two, so the check above is not vacuous.
    expect([
        crumbs.link('deals')['aria-current'],
        list.link(1)['aria-current'],
        steps.step('plan')['aria-current'],
        today?.date !== undefined,
        long.sections.jump({ label: 's1', index: 0 })['aria-current'],
        spy.jump('a')['aria-current'],
        shown.trigger['aria-expanded'],
        box.input['aria-expanded'],
    ]).toEqual(['page', 'page', 'step', true, 'true', 'true', 'true', 'true'])
})

// 49.18 — A COMPONENT BUILT ON ANOTHER MERGES THAT ONE'S PART WHERE THEY SHARE AN ELEMENT, and hands
// its parts back whole, under its name, where they go on elements of their own: a merged part carries
// both `data-` attributes, a handed-back one the other's own, and no member of the one built on it
// holds the other's parts flat or under another name. THE REVERT: hand back `menu`'s trigger as the
// menu's own part alone, not laid over the popover's, and `menu.trigger` is named for `data-popover`;
// lay `lightbox`'s carousel flat again, `withPart({}, pictures)` under its own parts, and ten are
// named — its four element parts flat, `lightbox.carousel` missing and its five parts; hand
// `playback`'s toggle group back as `speed`, and four are — that name, the missing
// `playback.toggleGroup` and its two parts.
test("a component built on another merges that one's part or hands its parts back under its name — 49.18", () => {
    const inspected = jsonInspector({ value: { a: 1 } })
    const asked = standing(() => promptsHost())
    const sorted = sortableList({ items: ['a'] })
    const merged: [string, Record<string, unknown>, readonly string[]][] = [
        ['menu.trigger', menu().trigger, ['popover', 'menu']],
        ['menu.menu', menu().menu, ['popover', 'menu']],
        ['drawer.drawer', drawer({}).drawer, ['dialog', 'resizable', 'drawer']],
        ['drawer.handle', drawer({}).handle, ['resizable', 'drawer']],
        [
            'lightbox.dialog',
            lightbox({ items: ['a'] }).dialog,
            ['dialog', 'lightbox'],
        ],
        [
            'combobox.option',
            combobox({ options: ['a'] }).option('a'),
            ['listbox', 'combobox'],
        ],
        [
            'combobox.listbox',
            combobox({ options: ['a'] }).listbox,
            ['listbox', 'combobox'],
        ],
        [
            'commandPalette.listbox',
            commandPalette({ commands: [COMMAND] }).listbox,
            ['listbox', 'command-palette'],
        ],
        ['clamp.text', clamp().text, ['disclosure', 'clamp']],
        [
            'commandPalette.dialog',
            commandPalette({ commands: [COMMAND] }).dialog,
            ['dialog', 'command-palette'],
        ],
        ['sortableList.list', sorted.list, ['listbox', 'sortable-list']],
        [
            'sortableList.item',
            sorted.item('a').item,
            ['listbox', 'sortable-list'],
        ],
        ['jsonInspector.tree', inspected.tree, ['tree', 'json-inspector']],
        [
            'jsonInspector.row.expander',
            inspected.row(inspected.rows[0] as JsonRow).expander,
            ['tree', 'json-inspector'],
        ],
        ['prompts.host.dialog', asked.dialog, ['dialog', 'prompts']],
        [
            'accordion.item.button',
            accordion().item('a').button,
            ['disclosure', 'accordion'],
        ],
        ['clamp.button', clamp().button, ['disclosure', 'clamp']],
        [
            'toggleGroup.item',
            toggleGroup({ items: ['a'], multiple: true }).item('a'),
            ['toggle', 'toggle-group'],
        ],
        [
            'carousel.play',
            carousel({ items: ['a'] }).play,
            ['toggle', 'carousel'],
        ],
        [
            'playback.play',
            playback({ duration: 1 }).play,
            ['toggle', 'playback'],
        ],
    ]
    const crumbs = breadcrumbs({
        trail: ['home'],
        href: (crumb) => `/${crumb}`,
    })
    const steps = wizard({ steps: ['plan'] })
    const viewer = lightbox({ items: ['a'] })
    const replay = playback({ duration: 1 })
    // `?.` so a component missing the member reports it below rather than throwing here.
    const handedBack: [string, unknown, string][] = [
        ['breadcrumbs.menu.trigger', crumbs.menu?.trigger, 'menu'],
        ['breadcrumbs.menu.menu', crumbs.menu?.menu, 'menu'],
        ['wizard.meter.meter', steps.meter?.meter, 'meter'],
        ['wizard.meter.fill', steps.meter?.fill, 'meter'],
        ['lightbox.carousel.host', viewer.carousel?.host, 'carousel'],
        ['lightbox.carousel.item', viewer.carousel?.item('a'), 'carousel'],
        ['lightbox.carousel.previous', viewer.carousel?.previous, 'carousel'],
        ['lightbox.carousel.next', viewer.carousel?.next, 'carousel'],
        ['lightbox.carousel.play', viewer.carousel?.play, 'carousel'],
        [
            'playback.toggleGroup.group',
            replay.toggleGroup?.group,
            'toggle-group',
        ],
        [
            'playback.toggleGroup.item',
            replay.toggleGroup?.item(1),
            'toggle-group',
        ],
    ]
    // Each component built on another, and the other's attribute: a member holding a part of the
    // other's alone is that part laid flat, and one holding the other's parts is named for it.
    const builtOn: [string, Record<string, unknown>, string][] = [
        ['breadcrumbs', crumbs, 'menu'],
        ['wizard', steps, 'meter'],
        ['lightbox', viewer, 'carousel'],
        ['playback', replay, 'toggle-group'],
    ]
    const missing: string[] = []
    const isPart = (value: unknown, component: string) =>
        typeof value === 'object' &&
        value !== null &&
        Object.keys(value).some(
            (attribute) =>
                attribute === `data-${component}` ||
                attribute.startsWith(`data-${component}-`),
        )
    for (const [owner, parts, component] of builtOn) {
        const name = component.replace(/-(\w)/g, (_, letter) =>
            letter.toUpperCase(),
        )
        if (!(name in parts)) missing.push(`${owner}.${name}`)
        for (const [key, value] of Object.entries(parts)) {
            if (isPart(value, component) && !isPart(value, owner))
                missing.push(`${owner}.${key}: data-${owner}`)
            else if (
                key !== name &&
                !isPart(value, component) &&
                typeof value === 'object' &&
                value !== null &&
                Object.values(value).some((part) => isPart(part, component))
            )
                missing.push(`${owner}.${key}: named ${name}`)
        }
    }
    for (const [name, part, components] of merged)
        for (const component of components)
            if (!isPart(part, component))
                missing.push(`${name}: data-${component}`)
    for (const [name, part, component] of handedBack)
        if (!isPart(part, component)) missing.push(`${name}: data-${component}`)
    expect(missing).toEqual([])
})

// THE REVERT: give `tabs`'s list part a `class: 'tabs'`; `tabs.list` is named where `[]` is due.
test('no element part carries a class — 49.2', () => {
    const classed: string[] = []
    for (const [name, part] of Object.entries(elementParts()))
        if (
            typeof part === 'object' &&
            part !== null &&
            ('class' in part || 'className' in part)
        )
            classed.push(name)
    expect(classed).toEqual([])
})

// THE REVERT: write a `src/shared/parts.css`; it is listed where `[]` is due. `scaffold/` is the new
// app's own stylesheet, copied into it, and not one abide ships.
test('nothing the package ships is a stylesheet — 49.4', async () => {
    const root = new URL('..', import.meta.url).pathname
    const { files } = (await Bun.file(`${root}package.json`).json()) as {
        files: string[]
    }
    const stylesheets: string[] = []
    for (const path of new Bun.Glob('**/*.{css,scss,sass,less}').scanSync({
        cwd: root,
        onlyFiles: true,
    })) {
        const shipped = files.some(
            (listed) => path === listed || path.startsWith(`${listed}/`),
        )
        if (shipped && !path.startsWith('scaffold/')) stylesheets.push(path)
    }
    expect(files).toContain('src')
    expect(stylesheets).toEqual([])
})

// 51.55 — A COMBOBOX PICKING MANY SAYS WHAT IS PICKED: its listbox is `aria-multiselectable`, so each
// option's `aria-selected` is whether its item is held, not whether the arrows are on it. THE REVERT:
// drop the `aria-selected` override from `combobox`'s option — the held option reads `'false'`.
test("a combobox picking many writes each option's aria-selected from what it holds — 51.55", () => {
    const parts = combobox({
        options: ['Lead', 'Won', 'Lost'],
        multiple: true,
        value: reactive(['Won', 'Lost']),
    })
    const selected = (item: string) => parts.option(item)['aria-selected']
    expect([selected('Lead'), selected('Won'), selected('Lost')]).toEqual([
        'false',
        'true',
        'true',
    ])
})
