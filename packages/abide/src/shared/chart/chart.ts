// 52.24-52.30, 52.34, 52.37-52.39, 52.51-52.52, 52.58-52.63, 52.68-52.71, 52.116, 52.118-52.121 — A CHART AS PARTS: series over
// one pair of axes, handed back as the geometry each mark is drawn at and as parts an app spreads onto
// elements, SVG or HTML — `{#for point of plot.points}<circle {...point.circle} r="3" />` — with the
// root's part measuring it, scrubbing a crosshair by pointer and keyboard, and its readout opened
// against the crosshair in an element of the app's own. A function with the
// arithmetic it draws with as its members, as `reactive` carries `reactive.shared`: `chart.ticks` and the
// rest are what a chart of one's own draws with where even these parts are too much.

import { anchored } from '../anchored.ts'
import { announce } from '../announce.ts'
import { checkParts, checkPopover } from '../checkParts.ts'
import { dismissing } from '../dismissible.ts'
import { sizeBinding } from '../element/elementSize.ts'
import { number, percent } from '../format/index.ts'
import { type Live, live } from '../live.ts'
import { madeId } from '../madeId.ts'
import { marker } from '../marker.ts'
import { reactive, watch } from '../reactive/index.ts'
import type { Disposer } from '../reactive/watch.ts'
import { scrub } from '../scrub.ts'
import {
    nearest,
    padded,
    path,
    percentOf,
    scale,
    type Series,
    stack as stackSeries,
    ticks,
} from './index.ts'

/** What `chart` draws and how. A value is read live where a function is given. */
export type ChartOptions = {
    /** The base the ids its parts write are derived from; unique on the page. One is made where none is given. */
    id?: string | undefined
    /** What the chart shows, as its accessible name: `'Won revenue by month'`. */
    label: Live<string>
    /** The series drawn, in order, the first at the back (52.24). */
    series: Live<readonly Series[]>
    /** The x of each position, ascending: a time in epoch milliseconds, say. Indices by default. */
    x?: Live<readonly number[] | undefined> | undefined
    /** Writes an x for its tick and the readout: `format.date`, say. `format.number` by default. */
    xFormat?: ((x: number) => string) | undefined
    /** Writes a value for the y ticks, and the readout of a series with no `format` of its own: `format.money`, say. `format.number` by default. */
    yFormat?: ((y: number) => string) | undefined
    /**
     * Where the x ticks stand: at the x positions, every so many of them, or at round values across
     * the x range, as the y ticks do (52.120). `'positions'` by default.
     */
    xAxis?: Live<'positions' | 'values'> | undefined
    /** How many x ticks: the most positions labeled, or about how many intervals the round values divide the x range into. 5 by default. */
    xTicks?: Live<number> | undefined
    /** About how many intervals the y gridlines divide the range into. 4 by default. */
    yTicks?: Live<number> | undefined
    /** Whether the y range takes in zero, with a line drawn there. `false` by default. */
    zero?: Live<boolean> | undefined
    /** Whether the x range takes in zero, with a line drawn there (52.121). `false` by default. */
    xZero?: Live<boolean> | undefined
    /**
     * The room kept above and below the values, as a share of their span: `0.15`, or `[below, above]`
     * (52.119). None by default.
     */
    pad?: Live<number | readonly [number, number]> | undefined
    /** Whether a series with no `stack` of its own piles into one stack with the others (52.54). `false` by default. */
    stack?: Live<boolean> | undefined
    /** Whether each stack is drawn as shares of its total at each x (52.56, 52.59). `false` by default. */
    normalize?: Live<boolean> | undefined
    /** The range each axis spans, in place of the range of the values (52.61). */
    bounds?:
        | Live<
              | {
                    x?: readonly [number, number] | undefined
                    y?: readonly [number, number] | undefined
                }
              | undefined
          >
        | undefined
    /** The width drawn at before the root is measured — what a server-rendered page paints (52.122). 600 by default. */
    width?: number | undefined
    /** The root's height where the app's CSS gives it none, and the height drawn at before it is measured (52.122). 240 by default. */
    height?: number | undefined
    /** Called with the x position nearest a click, or the crosshair's on Enter, where `disabled` does not hold for it (52.38, 52.70). */
    onpick?: ((index: number) => void) | undefined
    /** Whether an x position takes no pick, written as `data-disabled` on its bars and the readout (52.39). */
    disabled?: ((index: number) => boolean) | undefined
}

/** A line across or down the plot: a gridline, the zero line, its share of the box as `style` (52.116). */
type ChartRule<Kind extends string, Axis extends 'x' | 'y'> = {
    readonly 'data-axis': Axis
    readonly x1: number
    readonly x2: number
    readonly y1: number
    readonly y2: number
    readonly stroke: 'currentColor'
    readonly 'stroke-opacity'?: '0.2' | undefined
    readonly style: string | undefined
} & { readonly [Name in `data-chart-${Kind}`]: '' }

/** A tick's label, ending at the plot's left edge or hanging under its bottom one. */
type ChartTickText = {
    readonly 'data-chart-tick': ''
    readonly 'data-axis': 'x' | 'y'
    readonly x: number
    readonly y: number
    readonly 'text-anchor': 'start' | 'middle' | 'end'
    readonly 'dominant-baseline': 'middle' | 'hanging'
    readonly fill: 'currentColor'
    readonly style: string | undefined
}

/** A dot at a value: `<circle {...point.circle} />`. */
type ChartDot = {
    readonly 'data-chart-point': ''
    readonly 'data-series': number
    readonly cx: number
    readonly cy: number
    readonly r?: '3' | undefined
    readonly fill: 'currentColor'
    readonly style: string | undefined
}

/** A y gridline and its label. */
type ChartYTick = {
    value: number
    y: number
    label: string
    /** The gridline across the plot: `<line {...tick.grid} />`. */
    grid: ChartRule<'grid', 'y'>
    /** The label at the plot's left edge, ending there: `<text {...tick.text}>{tick.label}</text>`. */
    text: ChartTickText
}

/** An x gridline and its label. */
type ChartXTick = {
    /** Where it stands, in the units of the `x` option. */
    value: number
    /** The x position it labels, `undefined` for a tick at a round value (52.120). */
    index: number | undefined
    x: number
    label: string
    /** The gridline down the plot: `<line {...tick.grid} />`. */
    grid: ChartRule<'grid', 'x'>
    /** The label at the plot's bottom edge: `<text {...tick.text}>{tick.label}</text>`. */
    text: ChartTickText
}

/** One column of a series at one x. */
type ChartBar = {
    /** Stable across a redraw: `series:index`, so `{#for bar of plot.bars() key bar.key}` keeps each element. */
    key: string
    series: number
    index: number
    value: number
    x: number
    y: number
    width: number
    height: number
    /** A rect placed and sized by its own `x`, `y`, `width` and `height` (52.63): `<rect {...bar.rect} />`. */
    rect: {
        readonly 'data-chart-bar': ''
        readonly 'data-series': number
        readonly 'data-disabled': '' | undefined
        readonly x: number
        readonly y: number
        readonly width: number
        readonly height: number
        readonly style: string | undefined
        readonly fill: 'currentColor'
    }
}

/** One series' mark: a line or an area as a path, or columns as bars. */
type ChartMark = {
    series: number
    label: string
    kind: 'line' | 'column' | 'area'
    /** The path's `d`, empty for columns. */
    d: string
    /** `<path {...mark.path} />` — for a line or an area. */
    path:
        | {
              readonly 'data-chart-line': ''
              readonly 'data-series': number
              readonly d: string
              readonly fill: 'none'
              readonly stroke: 'currentColor'
              readonly 'stroke-linejoin': 'round'
              readonly 'stroke-linecap': 'round'
          }
        | {
              readonly 'data-chart-area': ''
              readonly 'data-series': number
              readonly d: string
              readonly fill: 'currentColor'
              readonly stroke: 'none'
          }
    /** `<g {...mark.columns}>` — the element holding a `column`'s bars. */
    columns: {
        readonly 'data-chart-columns': ''
        readonly 'data-series': number
    }
    /** The columns, for a `column`. */
    bars: ChartBar[]
}

/** A present value of a series, where it stands. */
type ChartPoint = {
    key: string
    series: number
    index: number
    value: number
    x: number
    y: number
    /** `<circle {...point.circle} r="3" />`. */
    circle: ChartDot
}

/** What the readout reads at the x the crosshair stands at. */
type ChartReadout = {
    index: number
    x: number
    /** The x, as `xFormat` writes it. */
    label: string
    disabled: boolean
    /** The element holding the x's label. */
    heading: { readonly 'data-chart-readout-x': '' }
    /** Each series' value there: its label, its value as written, and its point where it has one. */
    values: {
        series: number
        label: string
        value: string
        y: number | undefined
        /** The series' point at the crosshair, `undefined` where it has no value there. */
        circle: ChartDot | undefined
        /** The element holding the series' label and value. */
        text: {
            readonly 'data-chart-readout-value': ''
            readonly 'data-series': number
        }
    }[]
}

/** The parts `chart` hands back. Each list is read live; each part is spread onto an element. */
export type ChartParts = {
    /** The base its parts' ids are derived from. */
    readonly id: string
    /** The root, an `<svg>` or any element: its size, measured (52.24), its name, focus, and the pointer and keys that move the crosshair (52.26, 52.69). */
    readonly root: {
        readonly 'data-chart-root': ''
        readonly width: '100%'
        readonly height: number
        readonly role: 'img'
        readonly 'aria-label': string
        readonly 'data-measured': '' | undefined
        readonly 'data-hovering': '' | undefined
        readonly 'aria-describedby': string | undefined
        readonly tabindex: '0'
        readonly 'bind:element': (element: Element) => Disposer
        readonly onpointermove: (event: PointerEvent) => void
        readonly onpointerleave: () => void
        readonly onfocusout: () => void
        readonly onkeydown: (event: KeyboardEvent) => void
        readonly onclick: (event: MouseEvent) => void
    }
    /** Whether the root has been measured — false on a server-rendered page until it hydrates (52.123). */
    get measured(): boolean
    /** The x of `value`, in the units of the `x` option: a time between two positions, say (52.78). */
    x(value: number): number
    /** The y of `value`. */
    y(value: number): number
    /** The y gridlines and their labels. */
    get yTicks(): ChartYTick[]
    /** The x gridlines and their labels (52.120). */
    get xTicks(): ChartXTick[]
    /** The line across the plot at zero, where `zero` is set (52.25). */
    get zero(): { y: number; line: ChartRule<'zero', 'y'> } | undefined
    /** The line down the plot at zero, where `xZero` is set (52.25). */
    get xZero(): { x: number; line: ChartRule<'zero', 'x'> } | undefined
    /** Every series' mark in order, the first at the back (52.24). */
    get marks(): ChartMark[]
    /** The marks drawn as lines. */
    get lines(): ChartMark[]
    /** The marks drawn as areas. */
    get areas(): ChartMark[]
    /** Every column of every series. */
    get bars(): ChartBar[]
    /** Every present value of every series. */
    get points(): ChartPoint[]
    /** What the readout reads, while the crosshair stands somewhere. */
    get readout(): ChartReadout | undefined
    /** The crosshair while it stands somewhere: `<line {...plot.crosshair?.line} />`. */
    get crosshair():
        | {
              index: number
              x: number
              line: {
                  readonly 'data-chart-crosshair': ''
                  readonly x1: number
                  readonly x2: number
                  readonly y1: number
                  readonly y2: number
                  readonly stroke: 'currentColor'
                  readonly style: string | undefined
                  readonly 'bind:element': (element: Element) => Disposer
              }
          }
        | undefined
    /**
     * 50.46 — the readout's popover, spread onto an element of the app's own outside the root and
     * rendered while `readout` stands: opened against the crosshair, describing the chart.
     */
    readonly tip: {
        readonly id: string
        readonly role: 'tooltip'
        readonly popover: 'manual'
        readonly 'data-chart-readout': ''
        readonly 'data-disabled': '' | undefined
        readonly 'bind:element': (element: HTMLElement) => Disposer
    }
}

// The share of an x's slot its columns fill, the rest the gap between one x and the next.
const BAND = 0.8

/** A chart over one pair of axes, as its geometry and the parts to draw it with. */
export function chart(options: ChartOptions): ChartParts {
    // 49.11 — read where they are used.
    const xFormat = (value: number) => (options.xFormat ?? number)(value)
    const yFormat = (value: number) => (options.yFormat ?? number)(value)
    const guess = {
        width: options.width ?? 600,
        height: options.height ?? 240,
    }
    // 52.123 — undefined until the root is first measured, so a measurement equal to the guess still
    // tells `measured` the root has one.
    const size = reactive<{ width: number; height: number } | undefined>(
        undefined,
    )
    const drawnSize = () => size.get() ?? guess
    const hovered = reactive(-1)
    // 52.116 — whether the root is bound to an `<svg>`, whose marks are placed by their attributes
    // alone: the vars are a `style` per mark that no rule reads there, 45% of a redraw.
    const svgRoot = reactive(false)
    // The width the root was last measured at, read without following it.
    const measuredWidth = () => (size.peek() ?? guess).width

    const plot = reactive(() => {
        const series = live(options.series)
        const normalize = live(options.normalize) === true
        const zero = live(options.zero) === true
        const xZero = live(options.xZero) === true
        const bounds = live(options.bounds)
        const given = live(options.x)
        const { width, height } = drawnSize()
        const vars = !svgRoot.get()
        const placed = stackSeries(series, {
            stack: live(options.stack) === true,
            normalize,
        })
        let length = 0
        for (const each of series) length = Math.max(length, each.values.length)
        const positions: number[] = []
        for (let index = 0; index < length; index += 1)
            positions.push(given?.[index] ?? index)
        // 52.34, 52.37 — zero is in the range where it is asked for and where a column rises from it.
        let low = Number.POSITIVE_INFINITY
        let high = Number.NEGATIVE_INFINITY
        let columns = false
        for (let at = 0; at < series.length; at += 1) {
            if (series[at]?.kind === 'column') columns = true
            const { low: lows, high: highs } = placed[at] as (typeof placed)[0]
            for (let index = 0; index < length; index += 1) {
                const lowAt = lows[index]
                const highAt = highs[index]
                if (lowAt !== undefined) {
                    if (lowAt < low) low = lowAt
                    if (lowAt > high) high = lowAt
                }
                if (highAt !== undefined) {
                    if (highAt < low) low = highAt
                    if (highAt > high) high = highAt
                }
            }
        }
        // 52.119 — padded before zero is taken in, so zero stays the floor of a column.
        ;[low, high] = padded(low, high, live(options.pad))
        if (zero || columns) {
            low = Math.min(low, 0)
            high = Math.max(high, 0)
        }
        if (low > high) {
            low = 0
            high = 1
        }
        // 52.61 — bounds span the axis exactly, and the gridlines are the round values inside them.
        const yBounds = bounds?.y
        let gridValues = ticks(
            yBounds?.[0] ?? low,
            yBounds?.[1] ?? high,
            live(options.yTicks) ?? 4,
        )
        if (yBounds !== undefined)
            gridValues = gridValues.filter(
                (value) => value >= yBounds[0] && value <= yBounds[1],
            )
        const floor = yBounds?.[0] ?? gridValues[0] ?? low
        const ceiling = yBounds?.[1] ?? gridValues.at(-1) ?? high
        // 52.68 — the plot is the whole box: its labels stand outside it, in room the app keeps.
        // Columns are centered on their x, so the first and last stand a half slot in from the edges.
        const slot = width / Math.max(1, length)
        const inset = columns ? slot / 2 : 0
        let xLow = positions[0] ?? 0
        let xHigh = positions.at(-1) ?? 0
        // 52.121 — zero is in the x range where it is asked for.
        if (xZero) {
            xLow = Math.min(xLow, 0)
            xHigh = Math.max(xHigh, 0)
        }
        const xRange = bounds?.x ?? [xLow, xHigh]
        const toX = scale(xRange, [inset, width - inset])
        const toY = scale([floor, ceiling], [height, 0])
        const xs: number[] = []
        for (const position of positions) xs.push(toX(position))
        // Where a column rises from and an area in no stack fills down to: zero, or the edge nearer it.
        const base = toY(Math.min(Math.max(0, floor), ceiling))
        // 52.37 — A BAND OF EACH X'S SLOT PER STACK OF COLUMNS, and one per column in none.
        const bands = new Map<string, number>()
        let bandCount = 0
        for (let at = 0; at < series.length; at += 1) {
            if (series[at]?.kind !== 'column') continue
            const key = placed[at]?.stack
            if (key === undefined) bandCount += 1
            else if (!bands.has(key)) bands.set(key, bandCount++)
        }
        const bandWidth = bandCount === 0 ? 0 : (slot * BAND) / bandCount
        const marks: ChartMark[] = []
        const points: ChartPoint[] = []
        const ysOf: (number | undefined)[][] = []
        let ownBand = bands.size
        for (let at = 0; at < series.length; at += 1) {
            const each = series[at] as Series
            const {
                low: lows,
                high: highs,
                stack: key,
            } = placed[at] as (typeof placed)[0]
            const kind = each.kind ?? 'line'
            // A point stands at the series' own value: none where it is missing.
            const ys: (number | undefined)[] = []
            for (let index = 0; index < length; index += 1) {
                const value = each.values[index]
                const top = highs[index]
                const y =
                    value === null || value === undefined || top === undefined
                        ? undefined
                        : toY(top)
                ys.push(y)
                if (y !== undefined)
                    points.push(
                        pointOf(
                            at,
                            index,
                            value as number,
                            xs[index] ?? 0,
                            y,
                            width,
                            height,
                            vars,
                        ),
                    )
            }
            ysOf.push(ys)
            const bars: ChartBar[] = []
            let drawn = ''
            const curve = each.curve === true
            if (kind === 'line') drawn = path(xs, ys, { curve })
            else if (kind === 'area') {
                // 52.52 — a stacked area closes onto the series under it, through a missing value too.
                if (key === undefined)
                    drawn = path(xs, ys, { baseline: base, curve })
                else {
                    const tops: number[] = []
                    const floors: number[] = []
                    for (let index = 0; index < length; index += 1) {
                        tops.push(toY(highs[index] ?? 0))
                        floors.push(toY(lows[index] ?? 0))
                    }
                    drawn = path(xs, tops, { baseline: floors, curve })
                }
            } else {
                const band =
                    key === undefined ? ownBand++ : (bands.get(key) as number)
                for (let index = 0; index < length; index += 1) {
                    const top = ys[index]
                    if (top === undefined) continue
                    const from =
                        lows[index] === undefined
                            ? base
                            : toY(lows[index] as number)
                    const barLeft =
                        (xs[index] ?? 0) - (slot * BAND) / 2 + band * bandWidth
                    bars.push(
                        barOf(
                            at,
                            index,
                            each.values[index] as number,
                            barLeft,
                            Math.min(top, from),
                            bandWidth,
                            Math.abs(from - top),
                            width,
                            height,
                            vars,
                        ),
                    )
                }
            }
            marks.push({
                series: at,
                label: each.label,
                kind,
                d: drawn,
                path:
                    kind === 'line'
                        ? {
                              'data-chart-line': '',
                              'data-series': at,
                              d: drawn,
                              fill: 'none',
                              stroke: 'currentColor',
                              'stroke-linejoin': 'round',
                              'stroke-linecap': 'round',
                          }
                        : {
                              'data-chart-area': '',
                              'data-series': at,
                              d: drawn,
                              fill: 'currentColor',
                              stroke: 'none',
                          },
                columns: { 'data-chart-columns': '', 'data-series': at },
                bars,
            })
        }
        const yTickList: ChartYTick[] = []
        for (let index = 0; index < gridValues.length; index += 1) {
            const value = gridValues[index] as number
            const y = toY(value)
            yTickList.push({
                value,
                y,
                // 52.59 — under `normalize` the axis is shares, whatever the values are written as.
                label: normalize ? percent(value) : yFormat(value),
                grid: lineAcross(y, 'grid', width, height, vars),
                text: {
                    'data-chart-tick': '',
                    'data-axis': 'y',
                    x: 0,
                    y,
                    'text-anchor': 'end',
                    'dominant-baseline': 'middle',
                    fill: 'currentColor',
                    style: vars
                        ? `--x: 0%; --y: ${percentOf(y, height)}%`
                        : undefined,
                },
            })
        }
        const xTickList: ChartXTick[] = []
        const xCount = Math.max(1, live(options.xTicks) ?? 5)
        if (live(options.xAxis) === 'values') {
            // 52.120 — round values across the x range, as 52.61 keeps the y ticks inside `bounds`.
            const [from, to] = xRange
            for (const value of ticks(from, to, xCount))
                if (value >= from && value <= to)
                    xTickList.push(
                        xTickOf(
                            value,
                            undefined,
                            toX(value),
                            'middle',
                            width,
                            height,
                            vars,
                        ),
                    )
        } else {
            const shown = Math.min(length, xCount)
            for (let step = 0; step < shown; step += 1) {
                const index =
                    shown === 1
                        ? 0
                        : Math.round((step * (length - 1)) / (shown - 1))
                xTickList.push(
                    xTickOf(
                        positions[index] ?? index,
                        index,
                        xs[index] ?? 0,
                        shown === 1 || columns
                            ? 'middle'
                            : step === 0
                              ? 'start'
                              : step === shown - 1
                                ? 'end'
                                : 'middle',
                        width,
                        height,
                        vars,
                    ),
                )
            }
        }
        const zeroY = toY(0)
        // Split once per plot, so a reader's `{#for}` over one is handed the same list until it changes.
        const lines: ChartMark[] = []
        const areas: ChartMark[] = []
        const bars: ChartMark['bars'][number][] = []
        for (const mark of marks) {
            if (mark.kind === 'line') lines.push(mark)
            else if (mark.kind === 'area') areas.push(mark)
            for (const bar of mark.bars) bars.push(bar)
        }
        return {
            series,
            placed,
            positions,
            xs,
            ysOf,
            marks,
            lines,
            areas,
            bars,
            points,
            yTicks: yTickList,
            xTicks: xTickList,
            width,
            height,
            vars,
            toX,
            toY,
            zero: zero
                ? {
                      y: zeroY,
                      line: lineAcross(zeroY, 'zero', width, height, vars),
                  }
                : undefined,
            xZero: xZero
                ? lineDown(toX(0), 'zero', width, height, vars)
                : undefined,
        }
    })

    // A line across the plot at `y`: a y gridline, or the zero line where `zero` is set (52.25).
    function lineAcross<Kind extends 'grid' | 'zero'>(
        y: number,
        kind: Kind,
        boxWidth: number,
        boxHeight: number,
        vars: boolean,
    ): ChartRule<Kind, 'y'> {
        return {
            ...marker(`data-chart-${kind}`),
            'data-axis': 'y',
            x1: 0,
            x2: boxWidth,
            y1: y,
            y2: y,
            stroke: 'currentColor',
            'stroke-opacity': kind === 'grid' ? '0.2' : undefined,
            style: vars ? `--y: ${percentOf(y, boxHeight)}%` : undefined,
        }
    }

    // A line down the plot at `x`: an x gridline, or the zero line, carrying the share of the box it stands at (52.116).
    function lineDown<Kind extends 'grid' | 'zero'>(
        x: number,
        kind: Kind,
        boxWidth: number,
        boxHeight: number,
        vars: boolean,
    ): { x: number; line: ChartRule<Kind, 'x'> } {
        return {
            x,
            line: {
                ...marker(`data-chart-${kind}`),
                'data-axis': 'x',
                x1: x,
                x2: x,
                y1: 0,
                y2: boxHeight,
                stroke: 'currentColor',
                'stroke-opacity': kind === 'grid' ? '0.2' : undefined,
                style: vars ? `--x: ${percentOf(x, boxWidth)}%` : undefined,
            },
        }
    }

    function xTickOf(
        value: number,
        index: number | undefined,
        x: number,
        anchor: 'start' | 'middle' | 'end',
        boxWidth: number,
        boxHeight: number,
        vars: boolean,
    ): ChartXTick {
        return {
            value,
            index,
            x,
            label: xFormat(value),
            grid: lineDown(x, 'grid', boxWidth, boxHeight, vars).line,
            text: {
                'data-chart-tick': '',
                'data-axis': 'x',
                x,
                y: boxHeight,
                'text-anchor': anchor,
                'dominant-baseline': 'hanging',
                fill: 'currentColor',
                style: vars
                    ? `--x: ${percentOf(x, boxWidth)}%; --y: 100%`
                    : undefined,
            },
        }
    }

    function pointOf(
        series: number,
        index: number,
        value: number,
        x: number,
        y: number,
        boxWidth: number,
        boxHeight: number,
        vars: boolean,
    ): ChartPoint {
        return {
            key: `${series}:${index}`,
            series,
            index,
            value,
            x,
            y,
            circle: {
                'data-chart-point': '',
                'data-series': series,
                cx: x,
                cy: y,
                fill: 'currentColor',
                // 52.116 — where it stands as a share of the box, for a mark placed by CSS.
                style: vars
                    ? `--x: ${percentOf(x, boxWidth)}%; --y: ${percentOf(y, boxHeight)}%`
                    : undefined,
            },
        }
    }

    function barOf(
        series: number,
        index: number,
        value: number,
        x: number,
        y: number,
        width: number,
        height: number,
        boxWidth: number,
        boxHeight: number,
        vars: boolean,
    ): ChartBar {
        return {
            key: `${series}:${index}`,
            series,
            index,
            value,
            x,
            y,
            width,
            height,
            rect: {
                'data-chart-bar': '',
                'data-series': series,
                'data-disabled':
                    options.disabled?.(index) === true ? '' : undefined,
                // 52.63 — placed and sized by the geometry properties a CSS transition eases, and
                // 52.116 — by shares of the box, for a column placed by CSS.
                x,
                y,
                width,
                height,
                style: vars
                    ? `--x: ${percentOf(x, boxWidth)}%; --y: ${percentOf(y, boxHeight)}%; --width: ${percentOf(width, boxWidth)}%; --height: ${percentOf(height, boxHeight)}%`
                    : undefined,
                fill: 'currentColor',
            },
        }
    }

    // What the readout reads at the x the crosshair is on.
    const readout = reactive((): ChartReadout | undefined => {
        const index = hovered.get()
        const drawn = plot.get()
        if (index < 0 || index >= drawn.xs.length) return undefined
        const at = drawn.xs[index] ?? 0
        const normalize = live(options.normalize) === true
        const values: ChartReadout['values'] = []
        for (let line = 0; line < drawn.series.length; line += 1) {
            const each = drawn.series[line]
            const value = each?.values[index]
            const place = drawn.placed[line]
            // 52.118 — a series' own `format` writes its value, else `yFormat`.
            let written =
                value === null || value === undefined
                    ? '—'
                    : each?.format === undefined
                      ? yFormat(value)
                      : each.format(value, index)
            // 52.60 — a stacked value under `normalize` reads its share beside it.
            if (normalize && place?.stack !== undefined && written !== '—')
                written += ` (${percent(Math.abs((place.high[index] ?? 0) - (place.low[index] ?? 0)))})`
            const y = drawn.ysOf[line]?.[index]
            values.push({
                series: line,
                label: each?.label ?? '',
                value: written,
                y,
                circle:
                    y === undefined
                        ? undefined
                        : {
                              'data-chart-point': '',
                              'data-series': line,
                              cx: at,
                              cy: y,
                              r: '3',
                              fill: 'currentColor',
                              style: drawn.vars
                                  ? `--x: ${percentOf(at, drawn.width)}%; --y: ${percentOf(y, drawn.height)}%`
                                  : undefined,
                          },
                text: { 'data-chart-readout-value': '', 'data-series': line },
            })
        }
        return {
            index,
            x: at,
            label: xFormat(drawn.positions[index] ?? index),
            disabled: options.disabled?.(index) === true,
            heading: { 'data-chart-readout-x': '' },
            values,
        }
    })

    // Whether the crosshair stands: a boolean rather than the readout, which is a new record at every x,
    // so what hangs off the crosshair's coming and going is not redone once per x scrubbed.
    const standing = reactive(() => readout.get() !== undefined)

    // 52.26, 52.69 — the crosshair's x, picked by the pointer or the arrows.
    const scrubbing = scrub(hovered, {
        count: () => plot.get().xs.length,
        nearest: (fraction) =>
            nearest(plot.get().xs, fraction * measuredWidth()),
    })

    // 52.38, 52.70 — a click picks the x nearest it, read again from the click's own position, and Enter
    // the x the crosshair stands at.
    function pick(index: number | undefined) {
        if (options.onpick === undefined) return
        if (
            index === undefined ||
            index < 0 ||
            options.disabled?.(index) === true
        )
            return
        options.onpick(index)
    }

    function key(event: KeyboardEvent) {
        if (event.key === 'Enter') return pick(hovered.peek())
        const before = hovered.peek()
        scrubbing.key(event)
        // 52.71 — a move the keys make is read out, its readout being nowhere the reader is: a pointer's
        // move is not, since the pointer's own readout is in front of it and a sweep would read every x.
        const read = readout.peek()
        if (hovered.peek() === before || read === undefined) return
        announce(written(read))
    }

    // The readout as text, for the announcement.
    const written = (read: ChartReadout): string => {
        const parts = [read.label]
        for (const point of read.values)
            parts.push(`${point.label}: ${point.value}`)
        return parts.join(', ')
    }

    // 50.46 — THE READOUT SHOWS AGAINST THE CROSSHAIR: the line standing is held here, so a crosshair an
    // app keeps as one element and one keyed by its x both carry the readout along, and the readout's
    // own element is placed against whichever line stands.
    const line = reactive<Element | undefined>(undefined)
    const holdLine = (element: Element): Disposer => {
        line.set(element)
        return () => {
            if (line.peek() === element) line.set(undefined)
        }
    }
    // Hydration runs setup again (41.6), and the chart's `aria-describedby` is bound to it.
    const base = options.id ?? madeId('chart')
    if (process.env.NODE_ENV !== 'production') checkParts('chart', base)
    const tipId = `${base}-tip`
    const holdTip = (element: HTMLElement): Disposer => {
        if (process.env.NODE_ENV !== 'production')
            checkPopover('chart', element)
        return watch(() => {
            const anchor = line.get()
            // Read tracked, so a crosshair kept as one element is placed again at each x.
            const read = readout.get()
            if (anchor === undefined) return
            const stop = anchored(anchor, element, {
                // 52.27 — the side with more of the plot.
                side:
                    read !== undefined && read.x >= measuredWidth() / 2
                        ? 'left'
                        : 'right',
                offset: 8,
                // 50.47 — a readout is never the pointer's target.
                interactive: false,
            })
            return stop
        })
    }

    const measure = sizeBinding(size)
    const bindRoot = (element: Element): Disposer => {
        svgRoot.set(element.localName === 'svg')
        const unmeasure = measure(element)
        // 52.69, 50.25 — an Escape no one prevented takes the crosshair down, as it does a hint: a
        // layer on the dismiss stack while one stands, whichever of the chart's parts the app spread.
        const unwatch = watch(() =>
            standing.get()
                ? dismissing(scrubbing.leave, { outside: false })(element)
                : undefined,
        )
        return () => {
            unwatch()
            unmeasure()
        }
    }

    return {
        id: base,
        root: {
            'data-chart-root': '',
            // 52.122 — the root fills its container's width and stands `height` tall, where the app's
            // CSS sizes it no other way; the measurement is never written back onto the box it measured.
            width: '100%',
            height: guess.height,
            role: 'img',
            get 'aria-label'() {
                return live(options.label)
            },
            get 'data-measured'() {
                return size.get() === undefined ? undefined : ''
            },
            get 'data-hovering'() {
                return readout.get() === undefined ? undefined : ''
            },
            get 'aria-describedby'() {
                return readout.get() === undefined ? undefined : tipId
            },
            tabindex: '0',
            'bind:element': bindRoot,
            onpointermove: scrubbing.move,
            onpointerleave: scrubbing.leave,
            onfocusout: scrubbing.leave,
            onkeydown: key,
            onclick: (event: MouseEvent) => pick(scrubbing.indexAt(event)),
        },
        get measured() {
            return size.get() !== undefined
        },
        x: (value) => plot.get().toX(value),
        y: (value) => plot.get().toY(value),
        get yTicks() {
            return plot.get().yTicks
        },
        get xTicks() {
            return plot.get().xTicks
        },
        get zero() {
            return plot.get().zero
        },
        get xZero() {
            return plot.get().xZero
        },
        get marks() {
            return plot.get().marks
        },
        get lines() {
            return plot.get().lines
        },
        get areas() {
            return plot.get().areas
        },
        get bars() {
            return plot.get().bars
        },
        get points() {
            return plot.get().points
        },
        get readout() {
            return readout.get()
        },
        tip: {
            id: tipId,
            role: 'tooltip',
            popover: 'manual',
            'data-chart-readout': '',
            get 'data-disabled'() {
                return readout.get()?.disabled === true ? '' : undefined
            },
            'bind:element': holdTip,
        },
        get crosshair(): ChartParts['crosshair'] {
            const read = readout.get()
            if (read === undefined) return undefined
            const { width, height, vars } = plot.get()
            return {
                index: read.index,
                x: read.x,
                line: {
                    'data-chart-crosshair': '',
                    x1: read.x,
                    x2: read.x,
                    y1: 0,
                    y2: height,
                    stroke: 'currentColor',
                    style: vars
                        ? `--x: ${percentOf(read.x, width)}%`
                        : undefined,
                    'bind:element': holdLine,
                },
            }
        },
    }
}

chart.ticks = ticks
chart.scale = scale
chart.path = path
chart.stack = stackSeries
chart.nearest = nearest

// The namespace's one type, as `chart.Series` names it.
export declare namespace chart {
    /** One series of a chart: what it is called, its values in x order, how it is drawn, and its stack. */
    export type Series = import('./index.ts').Series
}
