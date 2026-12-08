// 51.77-51.84, 51.98-51.103 — `tree`'s parts, driven directly: a listener called with the event a
// browser would send, and focus read off the document. What a template does with them is the CRM's
// tests'.

import { afterEach, expect, test } from 'bun:test'

import { flushSync, jsonSchema, reactive, tree, watch } from '#shared'

afterEach(() => document.body.replaceChildren())

// THE REVERT: focus the next item whatever `extend` answered, and the refused Shift+ArrowDown takes
// focus to `b`; focus the clicked item whatever `press` answered, and the refused click takes it to `c`.
test('a refused selection leaves focus on the item it was on — 49.19', () => {
    const view = tree({
        id: 'refused',
        items: ['a', 'b', 'c'],
        key: (letter) => letter,
        label: (letter) => letter,
        children: () => undefined,
        multiple: true,
        selected: reactive<readonly string[]>(['a'], {
            schema: jsonSchema<readonly string[]>({
                type: 'array',
                maxItems: 1,
            }),
        }),
    })
    for (const letter of ['a', 'b', 'c']) {
        const item = document.createElement('div')
        item.id = view.node(letter).item.id as string
        item.setAttribute('role', 'treeitem')
        item.tabIndex = -1
        document.body.append(item)
    }
    const first = document.getElementById('refused-a') as HTMLElement
    first.focus()
    const keydown = new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        shiftKey: true,
        cancelable: true,
    })
    first.addEventListener('keydown', (event) =>
        (view.tree.onkeydown as (event: KeyboardEvent) => void)(event),
    )
    first.dispatchEvent(keydown)
    flushSync()
    expect([view.selected.get(), document.activeElement?.id]).toEqual([
        ['a'],
        'refused-a',
    ])
    const last = document.getElementById('refused-c') as HTMLElement
    ;(view.node('c').item.onclick as (event: MouseEvent) => void)(
        Object.defineProperty(
            new MouseEvent('click', { shiftKey: true }),
            'target',
            { value: last },
        ),
    )
    flushSync()
    expect([view.selected.get(), document.activeElement?.id]).toEqual([
        ['a'],
        'refused-a',
    ])
})

// THE REVERT: drop `stopPropagation` from the expander's click, and the chevron selects `fruit` as
// well as opening it; drop the branch guard, and a click on the leaf `apple`'s row puts it in
// `expanded`; drop the check of the item it landed in, and a click on `apple` inside `fruit`'s row
// closes `fruit`.
test('an expander opens and closes its node, stops its click at itself, and does nothing on a leaf — 51.205', () => {
    type Food = { id: string; under?: Food[] }
    const apple: Food = { id: 'apple' }
    const fruit: Food = { id: 'fruit', under: [apple] }
    const view = tree<Food, false, string>({
        id: 'foods',
        items: [fruit],
        key: (food) => food.id,
        label: (food) => food.id,
        children: (food) => food.under,
    })
    const listen = (element: Element, part: Record<string, unknown>) => {
        for (const [name, value] of Object.entries(part))
            if (name.startsWith('on'))
                element.addEventListener(name.slice(2), value as EventListener)
    }
    const row = (food: Food, expanding: boolean) => {
        const element = document.createElement('li')
        element.id = view.node(food).item.id as string
        element.setAttribute('role', 'treeitem')
        listen(element, view.node(food).item)
        if (expanding) listen(element, view.node(food).expander)
        document.body.append(element)
        return element
    }
    expect(view.node(fruit).expander).toEqual({
        'data-tree-expander': '',
        onclick: expect.any(Function),
    })
    const chevron = document.createElement('span')
    row(fruit, false).append(chevron)
    listen(chevron, view.node(fruit).expander)
    chevron.click()
    flushSync()
    expect([view.expanded.get(), view.selected.get()]).toEqual([
        ['fruit'],
        undefined,
    ])
    chevron.click()
    flushSync()
    expect(view.expanded.get()).toEqual([])
    row(fruit, true).click()
    flushSync()
    expect([view.expanded.get(), view.selected.get()]).toEqual([
        ['fruit'],
        'fruit',
    ])
    row(apple, true).click()
    flushSync()
    expect([view.expanded.get(), view.selected.get()]).toEqual([
        ['fruit'],
        'apple',
    ])
    // A row holds its children's rows, so a click on one of them reaches it, and opens nothing there.
    const opened = row(fruit, true)
    const inside = document.createElement('li')
    inside.id = view.node(apple).item.id as string
    inside.setAttribute('role', 'treeitem')
    opened.append(inside)
    inside.click()
    flushSync()
    expect(view.expanded.get()).toEqual(['fruit'])
})

// 51.192 — A NODE'S PARTS ARE KEPT, AND A CHANGE WAKES THE NODES IT CHANGES: each item and group read
// as a spread reads it, inside a watch that asks `node` for its parts again on every run. Picking one
// node (taking the tab order from the first), stepping the tab order to another and opening a branch
// wake 2 of 42 bindings each, and no rerun hands back a new listener. THE REVERT: build a node's parts
// afresh at each call, reading the one walk, the selection and the current key, and the three wake
// 21, 21 and 42 bindings and hand back 63 new listeners.
test('a pick, a step and an expand wake only the nodes they change, and rebind no listener — 51.192', () => {
    type Leaf = { id: string; under?: Leaf[] }
    const inside: Leaf = { id: 'inside' }
    const branch: Leaf = { id: 'branch', under: [inside] }
    const leaves: Leaf[] = Array.from({ length: 19 }, (_, at) => ({
        id: `leaf${at}`,
    }))
    const view = tree<Leaf, false, string>({
        items: [branch, ...leaves],
        key: (leaf) => leaf.id,
        label: (leaf) => leaf.id,
        children: (leaf) => leaf.under,
    })
    let wakes = 0
    let rebound = 0
    const stops: (() => void)[] = []
    for (const leaf of [branch, inside, ...leaves])
        for (const part of ['item', 'group'] as const) {
            let listener: unknown
            stops.push(
                watch(() => {
                    wakes += 1
                    const spread = view.node(leaf)[part] as Record<
                        string,
                        unknown
                    >
                    for (const name in spread) void spread[name]
                    if (listener !== undefined && listener !== spread.onclick)
                        rebound += 1
                    listener = spread.onclick
                }),
            )
        }
    flushSync()
    const woken = (change: () => void) => {
        wakes = 0
        change()
        flushSync()
        return wakes
    }
    const fifth = leaves[5] as Leaf
    expect([
        woken(() => view.selected.set('leaf3')),
        woken(() => (view.node(fifth).item.onfocus as () => void)()),
        woken(() => view.node(branch).toggle()),
        rebound,
    ]).toEqual([2, 2, 2, 0])
    for (const stop of stops) stop()
})
