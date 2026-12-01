// 18.11, 18.13 — WHAT A PATCH WROTE, KEPT AS DATA. The one property that matters: the ops, replayed on
// a copy of the value as it stood, make the value as the patch left it — or the sink says it could
// not keep them. Anything else is writes landing somewhere else on a browser, silently.

import { expect, test } from 'bun:test'

import { applyPatch } from '#shared/applyPatch.ts'
import {
    holdLog,
    logOf,
    PatchLog,
    type PatchOp,
} from '#shared/reactive/patchLog.ts'
import { patchEpoch, writtenAt } from '#shared/reactive/patchMarks.ts'
import { recordWrites } from '#shared/reactive/recordWrites.ts'

type Row = { id: string; name: string; place: { city: string } }

const rows = (): Row[] => [
    { id: 'ada', name: 'Ada', place: { city: 'London' } },
    { id: 'grace', name: 'Grace', place: { city: 'New York' } },
    { id: 'katherine', name: 'Katherine', place: { city: 'Hampton' } },
]

function replayed(mutate: (list: Row[]) => void): {
    kept: boolean
    same: boolean
    ops: PatchOp[]
} {
    return replayedOver(rows(), mutate)
}

function replayedOver<Value extends object>(
    value: Value,
    mutate: (value: Value) => void,
): {
    kept: boolean
    same: boolean
    ops: PatchOp[]
} {
    const before = structuredClone(value)
    const sink = new PatchLog()
    recordWrites(value, mutate, sink)
    if (sink.lost) return { kept: false, same: false, ops: sink.ops }
    // AS A BROWSER HAS THEM, which is parsed off the wire: the replay puts a pushed row into the copy,
    // and a write after it would otherwise reach back into the ops being inspected.
    const ops = structuredClone(sink.ops)
    applyPatch(before, sink.ops)
    return { kept: true, same: Bun.deepEquals(before, value), ops }
}

test('a nested write is kept at its path', () => {
    const result = replayed((list) => {
        ;(list[1] as Row).place.city = 'Arlington'
    })
    expect(result).toMatchObject({ kept: true, same: true })
    expect(result.ops).toEqual([
        { op: 'add', path: '/1/place/city', value: 'Arlington' },
    ])
})

// A SPLICE IS THE REMOVES AND ADDS IT MAKES, at the indices it touches, not a write for every element
// that moved up.
test('a reshape is kept as the JSON Patch it makes', () => {
    const result = replayed((list) => {
        list.splice(0, 1)
    })
    expect(result).toMatchObject({ kept: true, same: true })
    expect(result.ops).toEqual([{ op: 'remove', path: '/0' }])
})

// 18.11 — EACH KIND OF WRITE AS THE JSON PATCH OP RFC 6902 HAS FOR IT, read off the value before it
// lands, and replayed to the same result. A reorder is one `replace` of the array as it stands at the
// end, so the push after it rides in that copy rather than replaying twice. THE REVERT: drop the
// `placed` mark a reorder sets; the push replays a second time over the replace, `same: false`.
test('each write is kept as the JSON Patch op RFC 6902 has for it', () => {
    const result = replayedOver(
        { items: ['b', 'a', 'c'], name: 'shelf' } as {
            items: string[]
            name?: string
        },
        (value) => {
            value.items.push('d')
            value.items[0] = 'B'
            value.items.unshift('z')
            value.items.pop()
            value.items.length = 3
            delete value.name
            value.items.sort()
            value.items.push('e')
        },
    )
    expect(result).toMatchObject({ kept: true, same: true })
    expect(result.ops).toEqual([
        { op: 'add', path: '/items/-', value: 'd' },
        { op: 'replace', path: '/items/0', value: 'B' },
        { op: 'add', path: '/items/0', value: 'z' },
        { op: 'remove', path: '/items/4' },
        { op: 'remove', path: '/items/3' },
        { op: 'remove', path: '/name' },
        { op: 'replace', path: '/items', value: ['B', 'a', 'z', 'e'] },
    ])
})

// A HOLE IN AN ARRAY HAS NO JSON SPELLING, so a write that makes one is sent as the value.
test('a write that leaves a hole in an array is sent as the value', () => {
    const result = replayed((list) => {
        ;(list as unknown[])[10] = 'far'
    })
    expect(result.kept).toBe(false)
})

// A PLACED ROW IS SENT AS IT STANDS WHEN THE CALLBACK RETURNS, so a write under it is in the push and
// not an op of its own. THE REVERT: drop the `placed` answer in `pathTo`; the push carries the tag and
// the kept `push` of it replays a second time (`same: false`, ops 2).
test('a row pushed and then written is sent once, as it stands', () => {
    const result = replayed((list) => {
        list.push({
            id: 'dorothy',
            name: 'Dorothy',
            place: { city: 'Hampton' },
            tags: [] as string[],
        } as Row)
        ;(list[3] as Row & { tags: string[] }).tags.push('NACA')
    })
    expect(result).toMatchObject({ kept: true, same: true })
    expect(result.ops.length).toBe(1)
})

// The push carries the row as it ended, which it no longer is in the value — and the splice after
// it takes it out again, so the replay lands where the server did.
test('a row pushed, written and spliced out replays to the same value', () => {
    const result = replayed((list) => {
        const row = {
            id: 'dorothy',
            name: 'Dorothy',
            place: { city: 'Hampton' },
        }
        list.push(row)
        row.name = 'Dorothy Vaughan'
        list.splice(3, 1)
    })
    expect(result).toMatchObject({ kept: true, same: true })
})

test('a row pushed, then reordered under and written, replays to the same value', () => {
    const result = replayed((list) => {
        list.push({
            id: 'dorothy',
            name: 'Dorothy',
            place: { city: 'Hampton' },
        })
        list.reverse()
        ;(list[0] as Row).place.city = 'Los Angeles'
    })
    expect(result).toMatchObject({ kept: true, same: true })
})

test('an object placed, written, and its parent replaced replays to the same value', () => {
    const result = replayedOver(
        { place: { city: 'London' } as Record<string, unknown> },
        (value) => {
            const inner = { street: 'Marylebone' }
            value.place.inner = inner
            inner.street = 'Baker Street'
            value.place = { city: 'Hampton' }
        },
    )
    expect(result).toMatchObject({ kept: true, same: true })
})

// AN OBJECT IN TWO PLACES IS SENT AS EACH PLACE STANDS WHEN THE CALLBACK RETURNS: a placed row read
// back and put in a second place, a row an assignment puts where another stood, a row pushed twice.
// Each place's copy is taken after every write, so the replay lands where the server's did.
test('a placed row also put somewhere else is kept', () => {
    const result = replayedOver(
        { items: rows() } as { items: Row[]; pinned?: Row },
        (value) => {
            value.items.push({
                id: 'dorothy',
                name: 'Dorothy',
                place: { city: 'Hampton' },
            })
            value.pinned = value.items[3] as Row
            ;(value.items[3] as Row).name = 'Dorothy Vaughan'
        },
    )
    expect(result).toMatchObject({ kept: true, same: true })
})

// A ROW READ BEFORE ITS ARRAY WAS REORDERED MAY NO LONGER BE AT THE INDEX IT WAS READ FROM. THE
// REVERT (for this, the two assignments and the shortened array below): drop the identity read in
// `pathTo`; the write is kept at index 2 where the row now stands at 1, and the replay names the
// wrong contact.
test('a write through a row read before its array was reordered is not kept', () => {
    const result = replayed((list) => {
        const katherine = list[2] as Row
        list.splice(0, 1)
        katherine.name = 'Katherine Johnson'
    })
    expect(result.kept).toBe(false)
})

test('the same row read again after the reorder is kept at where it stands', () => {
    const result = replayed((list) => {
        list.splice(0, 1)
        ;(list[1] as Row).name = 'Katherine Johnson'
    })
    expect(result).toMatchObject({ kept: true, same: true })
})

test('a sort by a comparator is not kept', () => {
    expect(
        replayed((list) => {
            list.sort((a, b) => b.id.localeCompare(a.id))
        }).kept,
    ).toBe(false)
})

// AN ASSIGNMENT MOVES A ROW AS A RESHAPE DOES. With the identity read out of `pathTo`, the write
// through Ada is kept at [0, 'name'] where Grace now stands, and the replay renames Grace.
test('a write through a row an assignment moved is not kept', () => {
    const result = replayed((list) => {
        const ada = list[0] as Row
        const grace = list[1] as Row
        list[0] = grace
        list[1] = ada
        ada.name = 'Ada Lovelace'
    })
    expect(result.kept).toBe(false)
})

test('nor through anything reached under it', () => {
    const result = replayed((list) => {
        const place = (list[0] as Row).place
        list[0] = list[1] as Row
        place.city = 'Marylebone'
    })
    expect(result.kept).toBe(false)
})

test('a swap with nothing written after it is kept', () => {
    const result = replayed((list) => {
        const ada = list[0] as Row
        list[0] = list[1] as Row
        list[1] = ada
    })
    expect(result).toMatchObject({ kept: true, same: true })
})

// THE REVERT (for this and the two beside it): copy each op's value at its write; the second place
// is sent as it stood before the write through the first, and the replay reads `same: false`.
test('a write through a row an assignment placed a second time is kept', () => {
    const result = replayed((list) => {
        const grace = list[1] as Row
        list[0] = grace
        grace.name = 'Grace Hopper'
    })
    expect(result).toMatchObject({ kept: true, same: true })
})

test('a write through a row a shortened array dropped is not kept', () => {
    const result = replayed((list) => {
        const katherine = list[2] as Row
        list.length = 1
        katherine.name = 'Katherine Johnson'
    })
    expect(result.kept).toBe(false)
})

// A ROW PUT BACK WHERE IT STOOD IS PLACED: its path reads true again, and the `push` sends it as it
// stands when the callback returns — so a write under it, through a list reached before the `pop`,
// is already in that copy. THE REVERT: drop the `placed` mark on a reached value in `stored`; the
// write is kept beside the copy that carries it, and the replay holds `z` twice (`same: false`).
test('a write under a row popped and put back is sent in its copy', () => {
    const result = replayedOver(
        [
            { id: 'a', tags: ['x'] },
            { id: 'b', tags: ['y'] },
        ],
        (list) => {
            const tags = (list[1] as { tags: string[] }).tags
            list.push(list.pop() as { id: string; tags: string[] })
            tags.push('z')
        },
    )
    expect(result).toMatchObject({ kept: true, same: true })
})

// 32.33 — NOTHING FROM A PATCH STAYS IN THE VALUE. A `filter` reads its rows through the patch's
// proxies and hands back a new array holding them, and a spread row holds the proxies of what it
// spread. THE REVERT: unwrap only the top of a stored value; the kept row is stored as a proxy
// (`same row: false`), and so is the spread row's place.
test('a value built from what the patch read is stored without its proxies', () => {
    const value = { items: rows() }
    const [ada, , katherine] = value.items as [Row, Row, Row]
    recordWrites(value, (held) => {
        held.items = held.items.filter((row) => row.id !== 'grace')
        held.items[1] = { ...(held.items[1] as Row), name: 'Katherine Johnson' }
    })
    expect(
        `same row: ${value.items[0] === ada}, same place: ${value.items[1]?.place === katherine.place}`,
    ).toBe('same row: true, same place: true')
})

// 18.13 — A RAW ROW THE CALLBACK PLACED IS WRITTEN THROUGH NO PROXY, and is in the push because the
// push is copied when the callback returns. THE REVERT: snapshot each op's value at its write; the
// push carries the name the row was pushed with, and the replay leaves Dorothy unrenamed
// (`same: false`).
test('a write to a row after it was pushed, through no proxy, is in the push', () => {
    const result = replayed((list) => {
        const row = {
            id: 'dorothy',
            name: 'Dorothy',
            place: { city: 'Hampton' },
        }
        list.push(row)
        ;(list[3] as Row).place.city = 'Los Angeles'
        row.name = 'Dorothy Vaughan'
    })
    expect(result).toMatchObject({ kept: true, same: true })
})

// THE ARRAY A `reverse` ANSWERS IS THE ONE IT WAS CALLED ON. THE REVERT: return the raw result; the
// write through it is made to no proxy, and the replay keeps Katherine's old name.
test('a write through the array a reshape answers is kept', () => {
    const result = replayed((list) => {
        ;(list.reverse()[0] as Row).name = 'Katherine Johnson'
    })
    expect(result).toMatchObject({ kept: true, same: true })
})

test('a write to a row pushed twice is kept', () => {
    const result = replayed((list) => {
        const row = {
            id: 'dorothy',
            name: 'Dorothy',
            place: { city: 'Hampton' },
        }
        list.push(row, row)
        ;(list[4] as Row).name = 'Dorothy Vaughan'
    })
    expect(result).toMatchObject({ kept: true, same: true })
})

// A RESHAPE MOVES WHAT IS UNDER AN ARRAY, NOT THE ARRAY. THE REVERT: stale every path through an
// array once it is reshaped, its own included, as the one count of reshapes across the patch did;
// the second push reads its list's path as stale, and the whole value is sent (`kept: false`).
test('two pushes to one nested list are both kept', () => {
    const result = replayedOver({ items: rows() }, (value) => {
        value.items.push({
            id: 'dorothy',
            name: 'Dorothy',
            place: { city: 'Hampton' },
        })
        value.items.push({
            id: 'mary',
            name: 'Mary',
            place: { city: 'Hampton' },
        })
    })
    expect(result).toMatchObject({ kept: true, same: true })
    expect(result.ops.length).toBe(2)
})

// 18.9 — A BROWSER'S OPS ARE A STRANGER'S, so the replay walks own properties alone, an array step
// is an index, and an op RFC 6902 does not name is refused. THE REVERT, run: drop the
// `Object.hasOwn` check in `stepInto`; the first write lands on `Object.prototype`.
test('a replay refuses a path through __proto__, a non-index array step and an unknown op', () => {
    const outcomes: string[] = []
    for (const ops of [
        [{ op: 'add', path: '/__proto__/polluted', value: true }],
        [{ op: 'add', path: '/constructor/prototype/polluted', value: true }],
        [{ op: 'copy', from: '/items/length', path: '/stolen' }],
        [{ op: 'call', path: '/items' }],
    ] as unknown as PatchOp[][]) {
        try {
            applyPatch({ items: [] }, ops)
            outcomes.push('applied')
        } catch {
            outcomes.push('refused')
        }
    }
    expect(outcomes).toEqual(['refused', 'refused', 'refused', 'refused'])
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined()
})

// RFC 6902's other three ops, which a client may send: `move` and `copy` by pointer, and `test` as a
// precondition that refuses the whole patch at 409 rather than writing part of it.
test('a replay applies move and copy, and a failed test refuses at 409', () => {
    const value = { items: ['a', 'b'], kept: { n: 1 } }
    applyPatch(value, [
        { op: 'move', from: '/items/0', path: '/items/-' },
        { op: 'copy', from: '/kept', path: '/copied' },
    ])
    expect(value as unknown).toEqual({
        items: ['b', 'a'],
        kept: { n: 1 },
        copied: { n: 1 },
    })
    let status: unknown
    try {
        applyPatch(value, [{ op: 'test', path: '/kept/n', value: 2 }])
    } catch (refusal) {
        status = (refusal as { status: number }).status
    }
    expect(status).toBe(409)
})

type Entry = { id: number; n: number }

// How many of `rows` the last patch marked written.
function markedOf(rows: readonly Entry[]): number {
    let marked = 0
    for (const row of rows) if (writtenAt(row) === patchEpoch()) marked += 1
    return marked
}

// 32.33 — A `Map` NO PROXY CAN WATCH MARKS WHAT THE CALLBACK TAKES OUT OF IT, not all it holds: a
// stream patching one entry a message would otherwise walk the whole Map a message. THE REVERT: mark
// every key and value of the container where it is reached (`markHeld`) — 1000 marked, not 1.
test('a patch through a Map marks the entry it took out, not every entry — 32.33', () => {
    const rows: Entry[] = []
    for (let id = 0; id < 1000; id += 1) rows.push({ id, n: 0 })
    const byId = new Map(rows.map((row) => [row.id, row]))
    recordWrites(byId, (held) => {
        const row = held.get(7)
        if (row) row.n = 1
    })
    expect(`marked: ${markedOf(rows)}`).toBe('marked: 1')
    recordWrites({ byId }, (state) => {
        const row = state.byId.get(8)
        if (row) row.n = 1
    })
    expect(`marked: ${markedOf(rows)}`).toBe('marked: 1')
})

// What a callback walks, it may have written: every value a Map or a Set hands out is marked.
test('a patch walking a Map or a Set marks everything it walked — 32.33', () => {
    const rows: Entry[] = [
        { id: 0, n: 0 },
        { id: 1, n: 0 },
    ]
    recordWrites(new Map(rows.map((row) => [row.id, row])), (held) => {
        for (const row of held.values()) row.n += 1
    })
    expect(markedOf(rows)).toBe(2)
    recordWrites(new Map(rows.map((row) => [row.id, row])), (held) => {
        for (const [, row] of held) row.n += 1
    })
    expect(markedOf(rows)).toBe(2)
    recordWrites(new Map(rows.map((row) => [row.id, row])), (held) => {
        held.forEach((row) => {
            row.n += 1
        })
    })
    expect(markedOf(rows)).toBe(2)
    recordWrites(new Set(rows), (held) => {
        for (const row of held) row.n += 1
    })
    expect(markedOf(rows)).toBe(2)
    // And the Map itself is what it is: its own methods run on it, and handing it back stores it.
    const byId = new Map(rows.map((row) => [row.id, row]))
    const state = { byId, again: undefined as Map<number, Entry> | undefined }
    recordWrites(state, (held) => {
        held.byId.set(2, { id: 2, n: 0 })
        held.again = held.byId
    })
    expect(byId.size).toBe(3)
    expect(state.again).toBe(byId)
})

// 18.11 — A RELEASE RUN TWICE LEAVES A LOG ANOTHER FOLLOWER OPENED SINCE. THE REVERT: drop the
// `LOGS.get(cell) === held` check from `holdLog`'s release; the second follower's log is gone.
test('a release run again does not drop the log a later follower holds — 18.11', () => {
    const cell = {}
    const release = holdLog(cell, () => {})
    release()
    const live = holdLog(cell, () => {})
    const held = logOf(cell)
    release()
    expect(logOf(cell)).toBe(held)
    live()
    expect(logOf(cell)).toBeUndefined()
})

// 18.11 — A MEMBER HOLDING `undefined` IS NOT IN THE COPY, JSON sending none. THE REVERT: keep a `remove`
// for any own member; the copy refuses it, and one op stands where none is due.
test('deleting a member that held undefined sends nothing — 18.11', () => {
    const sink = new PatchLog()
    const held: { a?: number | undefined; k: number } = { a: undefined, k: 1 }
    recordWrites(
        held,
        (value) => {
            delete value.a
        },
        sink,
    )
    expect(sink.ops).toEqual([])
    expect(sink.lost).toBe(false)
    expect('a' in held).toBe(false)
})

// 18.11 — AS JSON HAS IT: a member assigned `undefined` is gone, and an index holds `null`. THE REVERT: keep
// the assignment as it is written; an op with no `value` leaves the copy a member holding `undefined`.
test('assigning undefined is sent as the value it leaves — 18.11', () => {
    const sink = new PatchLog()
    const held: {
        a?: number | undefined
        b?: number | undefined
        rows: unknown[]
    } = {
        a: 1,
        rows: [1, 2],
    }
    recordWrites(
        held,
        (value) => {
            value.a = undefined
            value.b = undefined
            value.rows[0] = undefined
        },
        sink,
    )
    expect(sink.ops).toEqual([
        { op: 'remove', path: '/a' },
        { op: 'replace', path: '/rows/0', value: null },
    ])
})

// THE REVERT: hand a method's `undefined` on as it came; each of the three adds has no `value`.
test('undefined pushed, unshifted or spliced in is sent as null — 18.11', () => {
    const sink = new PatchLog()
    recordWrites(
        [1] as unknown[],
        (rows) => {
            rows.push(undefined)
            rows.splice(0, 1, undefined)
            rows.unshift(undefined)
        },
        sink,
    )
    expect(
        sink.ops
            .filter((op) => op.op === 'add')
            .map((op) => (op as { value: unknown }).value),
    ).toEqual([null, null, null])
})
