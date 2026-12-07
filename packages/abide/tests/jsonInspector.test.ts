// 51.157-51.165 — `jsonInspector`'s parts, driven directly. What a template does with them is the
// docs page's examples'.

import { expect, test } from 'bun:test'

import { jsonInspector } from '#shared/jsonInspector.ts'
import { reactive } from '#shared/reactive/index.ts'

// 51.157, 51.164 — A ROW IS TOLD APART BY ITS JSON POINTER, a `/` in a key written `~1`, and the row
// inspected is the one `selected` names. THE REVERT: join keys with no escape — the row's pointer reads
// `/items/a/b`, and `inspected` finds nothing at `/items/a~1b`.
test('a `/` in a key is written `~1` in its pointer, and that pointer is inspected — 51.164', () => {
    const inspector = jsonInspector({
        id: 'value',
        value: { items: { 'a/b': 'Text 1', 'c~d': 'Text 2' } },
        expanded: reactive(['', '/items']),
    })
    expect(inspector.rows.map((row) => row.pointer)).toEqual([
        '',
        '/items',
        '/items/a~1b',
        '/items/c~0d',
    ])
    expect(inspector.inspected).toBeUndefined()
    inspector.selected.set('/items/a~1b')
    expect(inspector.inspected?.key).toBe('a/b')
    expect(inspector.inspected?.value).toBe('Text 1')
})
