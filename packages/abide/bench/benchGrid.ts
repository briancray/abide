// WHAT A MARKER COSTS ON A PAGE BIG ENOUGH TO SHOW IT. Bytes and node counts only — this file has
// no clock in it, because a marker's cost in an emulated DOM is a fact about the emulator. The
// clock lives in the browser spec beside it.
//
// CLAUDE.md already records ONE marker-elision change that was tried and dropped: 998 fewer
// records measured at +0.053 ms and then -0.033 ms, under the noise floor. That was about MOVING
// markers in a reorder. This is a different question — what they cost to ship and to walk at
// hydration — and it has to answer in something other than a count or it goes the same way.
//
// What a marker earns its bytes by is an ANCHOR: a region whose shape depends on a value shifts its
// siblings' child indices (32.12, 32.13), and a comment is the one node no selector can see. What the walk
// costs either way is `grid.spec.ts`'s and `depth.spec.ts`'s to measure.

import { grid, type Shape, type Variant } from './gridPage.ts'

const VARIANTS: Variant[] = ['two-markers', 'one-marker', 'no-markers']
const SHAPES: [number, number][] = [
    [10, 10],
    [50, 20],
    [100, 50],
]

console.log('BYTES AND NODES — what the document carries\n')
for (const shape of ['simple', 'dense'] as Shape[]) {
    for (const [rows, columns] of SHAPES) {
        const base = grid(rows, columns, 'no-markers', shape)
        console.log(`  ${shape} ${rows}x${columns} = ${base.cells} slots`)
        for (const variant of VARIANTS) {
            const built = grid(rows, columns, variant, shape)
            const raw = new TextEncoder().encode(built.markup)
            const comments = (built.markup.match(/<!--/g) ?? []).length
            // WHAT SHIPS IS COMPRESSED, and a marker is the most compressible thing on the page: the
            // same token, thousands of times. The raw column overstates the cost by a lot, and
            // quoting it would be quoting the worst case as if it were the bill.
            const zipped = Bun.gzipSync(raw).length
            const zippedBase = Bun.gzipSync(
                new TextEncoder().encode(base.markup),
            ).length
            console.log(
                `    ${variant.padEnd(12)} raw ${String(raw.length).padStart(7)}  gzip ${String(zipped).padStart(6)}  ${String(comments).padStart(6)} comments  gzip +${String(zipped - zippedBase).padStart(5)} over none (${((zipped / zippedBase - 1) * 100).toFixed(1)}%)`,
            )
        }
        console.log('')
    }
}

/**
 * The link speeds bytes are converted to transfer time at, in bytes a second.
 *
 * THE TWO COSTS IN ONE CURRENCY. Bytes are only comparable to a walk once they are time, and they
 * become time at a bandwidth — so the bandwidth is stated rather than assumed. These are throughput
 * figures for a warm connection, not first-byte latency, which neither scheme changes.
 */
const LINKS: [string, number][] = [
    ['slow 4G, 1.5 Mbps', 1.5e6 / 8],
    ['median mobile, 5 Mbps', 5e6 / 8],
    ['home broadband, 25 Mbps', 25e6 / 8],
]

console.log('\nBYTES AS TIME — the 15,000-slot page, markers against none\n')
{
    const withMarkers = Bun.gzipSync(
        new TextEncoder().encode(grid(100, 50, 'two-markers', 'dense').markup),
    ).length
    const without = Bun.gzipSync(
        new TextEncoder().encode(grid(100, 50, 'no-markers', 'dense').markup),
    ).length
    const extra = withMarkers - without
    console.log(
        `  markers add ${(extra / 1024).toFixed(1)} KB gzipped (${(without / 1024).toFixed(1)} -> ${(withMarkers / 1024).toFixed(1)} KB)`,
    )
    for (const [name, bytesPerSecond] of LINKS)
        console.log(
            `    ${name.padEnd(24)} ${((extra / bytesPerSecond) * 1000).toFixed(0)} ms of transfer`,
        )
}
