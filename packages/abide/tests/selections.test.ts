// THE SELECTION INDEX ON ITS OWN, without the graph: the cells are built bare and never run, so
// what is asserted is which values a selection REACHES (13.1, 13.6, 13.8) — what it does to them is
// `bareSelection.test.ts`'s and `reactive.test.ts`'s. The tags carry a prefix no other file uses:
// the index is process-wide, and `bun run test:serial` runs every file in one process.

import { heapStats } from 'bun:jsc'
import { beforeEach, expect, test } from 'bun:test'

import { busy, watch } from '#shared'
import { CELL } from '#shared/reactive/CELL.ts'
import { Cell } from '#shared/reactive/cellShape.ts'
import {
    fileProducer,
    inReach,
    leaveSelections,
    markSignals,
    tagCell,
    unfileProducers,
} from '#shared/reactive/selections.ts'

function bareCell(label: string, tags?: string[]): Cell {
    const cell = new Cell(
        label,
        null,
        undefined,
        tags === undefined ? undefined : { tags },
        false,
    )
    if (cell.tags !== null) tagCell(cell)
    return cell
}

beforeEach(unfileProducers)

test('a tag selection reaches each value carrying any of its tags, once — 13.1', () => {
    const both = bareCell('both', ['index:a', 'index:b'])
    const onlyB = bareCell('onlyB', ['index:b'])
    bareCell('other', ['index:c'])
    expect(inReach(['index:a'])).toEqual([both])
    expect(inReach(['index:a', 'index:b'])).toEqual([both, onlyB])
})

test('the bare selection reaches what is filed and nothing merely tagged — 13.6', () => {
    const filed = bareCell('filed')
    bareCell('tagged', ['index:t'])
    fileProducer(filed)
    expect(inReach(null)).toEqual([filed])
})

test('an evicted value leaves every selection at once — 13.1, 13.6', () => {
    const cell = bareCell('evicted', ['index:gone'])
    fileProducer(cell)
    leaveSelections({ [CELL]: cell })
    expect(inReach(['index:gone'])).toEqual([])
    expect(inReach(null)).toEqual([])
    // Not filed again by a later load: `filed` stays set, and the dropped handle is what took it out.
    expect(cell.filed).toBe(true)
})

// A TAG NOBODY SWEEPS KEEPS NOTHING, its values gone. THE REVERT: drop `compactTagged` from `tagCell`; a
// handle and a set stand for every value there ever was, 19998 handles.
test('a tag keeps no handle to a value that was collected — 13.1', async () => {
    const before = heapStats().objectTypeCounts.WeakRef ?? 0
    for (let round = 0; round < 20; round += 1) {
        for (let at = 0; at < 1_000; at += 1)
            bareCell('row', [`selections-gone-${round}-${at}`])
        await Bun.sleep(0)
        Bun.gc(true)
    }
    const grown = (heapStats().objectTypeCounts.WeakRef ?? 0) - before
    expect(grown).toBeLessThan(6_000)
})

// 13.3 — NOR A SIGNAL PAST ITS LAST GUARD, and one still guarded hears its tag. THE REVERT: drop
// `compactSignals` from `trackSignal`; 181285 objects stand, one signal and its lists for each selection ever asked of.
test('a selection keeps no signal once nothing guards it — 13.3', () => {
    let woken = 0
    const stop = watch(() => {
        busy({ tags: ['selections-kept'] })
        woken += 1
    })
    const before = heapStats().objectCount
    for (let at = 0; at < 20_000; at += 1)
        watch(() => void busy({ tags: [`selections-asked-${at}`] }))()
    Bun.gc(true)
    expect(heapStats().objectCount - before).toBeLessThan(30_000)
    const ran = woken
    markSignals(['selections-kept'], (asked) => {
        expect(asked).toHaveLength(1)
    })
    expect(woken).toBe(ran)
    stop()
})
