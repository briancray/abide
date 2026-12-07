import { expect, test } from 'bun:test'

import { announce, flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import HtmlColumns from './HtmlColumns.abide'

// The live regions a layout spreads; what they hold is what a screen reader is read.
const regions = announce.host()
const chart = () =>
    document.querySelector('[data-chart-root]') as HTMLDivElement
// A column's place and size, read off the percentages its part carries (52.116).
function columns() {
    return [...chart().querySelectorAll('[data-chart-bar]')].map((bar) => {
        const style = (bar as HTMLElement).style
        const read = (name: string) =>
            Number.parseFloat(style.getPropertyValue(name))
        return {
            x: read('--x'),
            y: read('--y'),
            width: read('--width'),
            height: read('--height'),
        }
    })
}
function press(key: string) {
    chart().dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
    flushSync()
}

// 52.81, 52.116 — A CHART DRAWN IN HTML: nothing in the parts asks for SVG, so a `div` is the chart and
// each column a `span` placed by percentages of it, as tall as its value and standing on one floor.
// THE REVERT: write the bars' vars in px of the box — `--height: 240` where a share is due, and the
// tallest column runs past the chart.
test('the columns are spans placed as shares of the chart, each as tall as its value', async () => {
    using _chart = await mount(HtmlColumns({}))
    expect(chart().tagName).toBe('DIV')
    expect(chart().getAttribute('role')).toBe('img')
    const drawn = columns()
    expect(drawn).toHaveLength(4)
    const floor = (drawn[0]?.y ?? 0) + (drawn[0]?.height ?? 0)
    for (const column of drawn) {
        expect(column.y + column.height).toBeCloseTo(floor, 1)
        expect(column.x + column.width).toBeLessThanOrEqual(100)
    }
    // 6 against 2, as tall as each other as their values are.
    expect((drawn[3]?.height ?? 0) / (drawn[2]?.height ?? 1)).toBeCloseTo(3, 1)
    expect(floor).toBeLessThanOrEqual(100)
})

// 52.69, 52.71 — ONE TAB STOP, AND THE KEYS READ IT: the `div` takes focus where the spans do not, the
// arrows step the crosshair a week at a time, and each step is read out.
// THE REVERT: drop `{...plot.root}` from the `div` — nothing takes focus, and nothing is read out.
test('the chart is one tab stop whose arrows step the weeks and read each out', async () => {
    using _chart = await mount(HtmlColumns({}))
    expect(chart().getAttribute('tabindex')).toBe('0')
    expect(document.querySelectorAll('[tabindex]')).toHaveLength(1)
    press('ArrowRight')
    press('ArrowRight')
    expect(regions.said('polite')[0]?.text).toBe('1, Sales: 5')
})
