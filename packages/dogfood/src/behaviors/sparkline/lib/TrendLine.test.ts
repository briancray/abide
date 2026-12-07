import { expect, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import CountBars from './CountBars.abide'
import EndMark from './EndMark.abide'
import GapForMissing from './GapForMissing.abide'
import TrendColors from './TrendColors.abide'
import TrendLine from './TrendLine.abide'

const svgs = () => [...document.querySelectorAll('svg')]
const line = () => document.querySelector('[data-sparkline-line]')

// THE REVERT: fill the missing value in GapForMissing, and its line is one run where two are due.
test('a sparkline carries its trend, its label, a break where a value is missing and its end mark', async () => {
    {
        using _trend = await mount(TrendLine({}))
        expect(document.querySelector('p')?.textContent).toBe('Trend: up')
        const svg = svgs()[0]
        expect(svg?.getAttribute('role')).toBe('img')
        expect(svg?.getAttribute('aria-label')).toBe('Values, 4 months')
        expect(line()?.getAttribute('d')?.match(/M/g)).toHaveLength(1)
    }
    {
        using _trends = await mount(TrendColors({}))
        expect(svgs().map((svg) => svg.getAttribute('data-trend'))).toEqual([
            'up',
            'down',
        ])
    }
    {
        // The third value is missing, so the line is two runs.
        using _gap = await mount(GapForMissing({}))
        expect(line()?.getAttribute('d')?.match(/M/g)).toHaveLength(2)
    }
    {
        using _mark = await mount(EndMark({}))
        expect(document.querySelector('[data-sparkline-dot]')).not.toBeNull()
    }
})

// THE REVERT: drop CountBars' `kind: 'bar'`, and no bar is drawn where six are due.
test('counts draw as bars up from zero, as long as the count', async () => {
    using _bars = await mount(CountBars({}))
    const bars = [...document.querySelectorAll('[data-sparkline-bar]')]
    expect(bars).toHaveLength(1)
    // Each bar is `M left,zero H right V top H left Z`: its height is zero less its top.
    const heights = [
        ...(bars[0]?.getAttribute('d') ?? '').matchAll(
            /M[\d.]+,([\d.]+)H[\d.]+V([\d.]+)/g,
        ),
    ].map((match) => Math.round(Number(match[1]) - Number(match[2])))
    // 2, 3, 3, 4, 5, 6: the 2 is a third of the 6.
    expect(heights).toEqual([33, 50, 50, 67, 83, 100])
})
