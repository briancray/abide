// The bun lane's traps, asserted AS traps. Two of them pass silently — a gate on
// `objectTypeCounts.Scope` reads 0 forever, and a total taken in a preloaded process
// moves with happy-dom's own objects — so each is checked by producing the number the
// trap would produce.

import { expect, test } from 'bun:test'

import { inAFreshProcess } from '@abide/harness/gate'
import { bytes, ticks } from '@abide/harness/server'

const SERVER = Bun.fileURLToPath(
    new URL('../src/server/index.ts', import.meta.url),
)

// Reverted — let it run — the totals move with happy-dom's own objects, because JSC
// buckets a plain class instance as `Object` and the emulator's implementation
// objects land in the same untyped bucket as the framework's.
test('retained() throws in a process with a DOM', async () => {
    const { GlobalRegistrator } = await import('@happy-dom/global-registrator')
    expect(typeof document).toBe('object')
    expect(GlobalRegistrator).toBeDefined()
    const { retained } = await import('@abide/harness/server')
    expect(() => retained(() => ({}))).toThrow(/ran in a process with a DOM/)
})

// THE TRAP, ASSERTED AS A TRAP. `Scope` is never a key, so a gate written against
// `objectTypeCounts.Scope` reads 0 with the mechanism in AND out. The diff is
// returned whole for the same reason a seven-type filter was refused: `Object` is
// where a plain class instance lands, and a filter is a second way to read 0 forever.
test('a class instance is bucketed as Object, and Scope is never a key', async () => {
    const run = await inAFreshProcess(`
import { retained } from '${SERVER}'
class Rung { constructor(public next) {} }
const diff = retained(() => {
    const out = []
    for (let index = 0; index < 500; index += 1) out.push(new Rung(index))
    return out
})
if ('Scope' in diff) throw new Error('Scope appeared as a key: ' + JSON.stringify(diff))
if (!(diff.Object >= 500)) throw new Error('a class instance did not land in Object: ' + JSON.stringify(diff))
console.log('Object=' + diff.Object)`)
    expect(run.output).toMatch(/Object=\d+/)
    expect(run.ok).toBe(true)
})

// `SERVER.md`'s onion gate is this pair and nothing else, which is why it has a name:
// confirmed under bun 1.4.2, five closures move it by exactly +5/+5 after a `fullGC`.
// Reverted to counting `Function` alone, a closure that captured nothing and one that
// captured its whole enclosing scope report the same number.
test('closures() reports the pair, and five closures move it by five', async () => {
    const run = await inAFreshProcess(`
import { closures } from '${SERVER}'
const held = []
const pair = closures(() => {
    for (let index = 0; index < 5; index += 1) {
        const captured = { index }
        held.push(() => captured.index)
    }
    return held
})
console.log(JSON.stringify(pair))`)
    expect(run.ok).toBe(true)
    const pair = JSON.parse(run.output.trim()) as Record<string, number>
    expect(pair.Function).toBeGreaterThanOrEqual(5)
    expect(pair.JSLexicalEnvironment).toBeGreaterThanOrEqual(5)
})

// A batch mean can never be compared with an exact integer, and the tag is what makes
// that structural rather than a convention. Reverted — return the record bare — the
// fractional `Object:3.09` reads as a count and gets `toBe(3)`d. An odd `reps` runs that many:
// reverted to two equal halves, 401 runs 400.
test('retainedPerRun() comes back tagged, with its rep count and its growth — 43.17', async () => {
    const run = await inAFreshProcess(`
import { retainedPerRun } from '${SERVER}'
let ran = 0
const answer = retainedPerRun(() => { ran += 1; return new URL('https://example.test/a') }, 401)
if (answer.tagged !== 'batch mean') throw new Error('untagged')
if (answer.reps !== 401 || ran !== 401) throw new Error('ran ' + ran + ', reported ' + answer.reps)
console.log(JSON.stringify({ tagged: answer.tagged, reps: answer.reps, growth: answer.growth }))`)
    expect(run.ok).toBe(true)
    expect(run.output).toContain('"tagged":"batch mean"')
})

// Reverted — count the awaits instead — a body that settles in one turn and one that
// re-queues per row report the same number.
test('ticks() counts the microtask turns an op took to settle', async () => {
    const immediate = await ticks(() => 1)
    const chained = await ticks(async () => {
        let value = 0
        for (let step = 0; step < 5; step += 1)
            value = await Promise.resolve(step)
        return value
    })
    expect(chained).toBeGreaterThan(immediate)
})

// AND IT TERMINATES ON A BODY THAT SETTLES ON A MACROTASK. The microtask queue is
// drained to exhaustion before a timer runs, so a probe that only re-queues a
// microtask starves the timer the body is waiting on. Reverted — drop the yield —
// this child never exits and the run throws at its deadline: measured that way first,
// and `bun test`'s own 5s per-test timeout did not fire either, because the timeout
// is a timer too. A hung suite reports nothing at all, which is why the gate has to
// be taken in a child the OS can kill.
test('ticks() terminates on a body that settles on a macrotask', async () => {
    const run = await inAFreshProcess(
        `
import { ticks } from '${SERVER}'
const turns = await ticks(() => new Promise((resolve) => setTimeout(resolve, 10)))
if (!(turns > 0)) throw new Error('no turns counted: ' + turns)
console.log('turns=' + turns)`,
        undefined,
        5000,
    )
    expect(run.ok).toBe(true)
    expect(run.output).toMatch(/turns=\d+/)
})

test('bytes() measures a payload by its payload and an object by its retention', async () => {
    expect(await bytes(new Response('hello'))).toBe(5)
    expect(await bytes('héllo')).toBe(6)
    expect(await bytes(new Uint8Array(12))).toBe(12)
    expect(await bytes({ a: 1 })).toBeGreaterThan(0)
})

// AND IT ENDS WITH A BODY THAT REJECTS. THE REVERT: settle on the fulfilment alone; the probe queues itself for
// good, the child never exits, and the run throws at its deadline.
test('ticks() ends with a body that rejects', async () => {
    const run = await inAFreshProcess(
        `
import { ticks } from '${SERVER}'
const said = await ticks(() => Promise.reject(new Error('refused'))).catch((thrown) => thrown.message)
console.log('said=' + said)`,
        undefined,
        5000,
    )
    expect(run.output).toContain('said=refused')
})

// 43.54-43.56, in a child: `stalls` throws in a parallel worker (43.57). A body that blocks the
// thread for 60 ms inside a span named `parse`, then waits 60 ms on a timer inside `fetch`: the
// block is one stall laid in `parse`, the wait is none, and both spans are summed by name.
// THE REVERTS: record no gap between the last probe and the settle, and a body that never yields
// reports `longest` 0; read every measure in the buffer rather than the body's, and the span
// `earlier` recorded before the call is summed too.
test('stalls() lays a blocked stretch in the span it fell in, and a timer wait in none — 43.54, 43.55, 43.56', async () => {
    const run = await inAFreshProcess(`
import { stalls } from '${SERVER}'
const block = (ms) => { const until = performance.now() + ms; while (performance.now() < until); }
performance.mark('earlier'); performance.measure('earlier', 'earlier')
const report = await stalls(async () => {
    performance.mark('parse')
    block(60)
    performance.measure('parse', 'parse')
    await new Promise((resolve) => setTimeout(resolve, 5))
    performance.mark('fetch')
    await new Promise((resolve) => setTimeout(resolve, 60))
    performance.measure('fetch', 'fetch')
})
const neverYields = await stalls(() => block(40))
console.log(JSON.stringify({ report, neverYields }))`)
    expect(run.ok).toBe(true)
    const { report, neverYields } = JSON.parse(
        run.output.trim().split('\n').at(-1) as string,
    )
    type Stall = { nanoseconds: number; during: string[] }
    const stalls = report.stalls as Stall[]
    // A LOADED MACHINE STALLS THE CHILD TOO, wherever it takes the core away, so what is held is the
    // stall the block made and that the wait made none, never how many there were.
    const blocked = stalls.filter((stall) => stall.during.includes('parse'))
    expect(blocked.length).toBe(1)
    expect(blocked[0]?.nanoseconds).toBeGreaterThanOrEqual(60e6)
    // A wait taken for a stall is one as long as the span it fills.
    for (const stall of stalls)
        if (stall.during.includes('fetch'))
            expect(stall.nanoseconds).toBeLessThan(report.spans.fetch * 0.9)
    expect(report.longest).toBe(
        Math.max(...stalls.map((stall) => stall.nanoseconds)),
    )
    expect(Object.keys(report.spans).sort()).toEqual(['fetch', 'parse'])
    expect(report.spans.fetch).toBeGreaterThanOrEqual(55e6)
    expect(report.nanoseconds).toBeGreaterThanOrEqual(120e6)
    expect(neverYields.longest).toBeGreaterThanOrEqual(40e6)
})

test('stalls() throws in a parallel worker, and not outside one — 43.57', async () => {
    const source = `
import { stalls } from '${SERVER}'
await stalls(() => undefined)
console.log('ran')`
    const marked = await inAFreshProcess(source, '3')
    expect(marked.ok).toBe(false)
    expect(marked.output).toContain('parallel worker 3')
    const unmarked = await inAFreshProcess(source)
    expect(unmarked.output).toContain('ran')
})
