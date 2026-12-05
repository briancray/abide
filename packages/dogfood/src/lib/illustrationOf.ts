// A PAGE DRAWN SMALL, for its card in a gallery (40.55): a behavior as a wireframe of the
// markup an app spreads it on, a name of the language as what it does, in the site's own tokens, so it follows the color scheme. Each is a
// few of the shapes below on one 160 × 96 canvas; every class is written out whole so Tailwind finds it.

const rect = (
    x: number,
    y: number,
    width: number,
    height: number,
    tone: string,
    radius = 3,
): string =>
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" class="${tone}"/>`

// A surface: a box the component draws on.
const box = (x: number, y: number, width: number, height: number): string =>
    rect(x, y, width, height, 'fill-raised stroke-rule', 4)
// A line of text.
const text = (x: number, y: number, width: number): string =>
    rect(x, y, width, 4, 'fill-ink/20', 2)
// What the component's state is about: the selected, the open, the pressed.
const on = (
    x: number,
    y: number,
    width: number,
    height: number,
    radius = 3,
): string => rect(x, y, width, height, 'fill-signal', radius)
const tint = (
    x: number,
    y: number,
    width: number,
    height: number,
    radius = 3,
): string => rect(x, y, width, height, 'fill-signal/20', radius)
const dot = (x: number, y: number, radius: number, tone: string): string =>
    `<circle cx="${x}" cy="${y}" r="${radius}" class="${tone}"/>`
const stroke = (d: string, tone = 'stroke-signal'): string =>
    `<path d="${d}" class="fill-none ${tone}"/>`
const fill = (d: string, tone: string): string =>
    `<path d="${d}" class="${tone}"/>`
// The page an overlay opens over.
const page = (): string =>
    text(12, 12, 70) + text(12, 22, 110) + text(12, 32, 90) + text(12, 42, 104)

// A wedge of a pie centered on (x, y), from one share of a turn to another.
function wedge(
    x: number,
    y: number,
    radius: number,
    from: number,
    to: number,
): string {
    const point = (share: number) =>
        `${(x + radius * Math.sin(share * 2 * Math.PI)).toFixed(1)} ${(y - radius * Math.cos(share * 2 * Math.PI)).toFixed(1)}`
    return `M${x} ${y}L${point(from)}A${radius} ${radius} 0 ${to - from > 0.5 ? 1 : 0} 1 ${point(to)}Z`
}

function rows(x: number, y: number, count: number, gap: number, width: number) {
    let drawn = ''
    for (let row = 0; row < count; row++)
        drawn += text(x, y + row * gap, width - (row % 2) * 14)
    return drawn
}

// A curly brace, opening or closing, around what the drawing is about.
const brace = (
    x: number,
    y: number,
    height: number,
    closing = false,
): string => {
    const out = closing ? -1 : 1
    const half = height / 2 - 8
    return stroke(
        `M${x} ${y}q${-4 * out} 0 ${-4 * out} 4v${half}q0 4 ${-4 * out} 4q${4 * out} 0 ${4 * out} 4v${half}q0 4 ${4 * out} 4`,
    )
}
// A tag's angle brackets, around what stands between them.
const angles = (
    x: number,
    y: number,
    width: number,
    tone = 'stroke-signal',
): string =>
    stroke(`M${x + 6} ${y}l-6 8l6 8M${x + width - 6} ${y}l6 8l-6 8`, tone)
const arrow = (
    x: number,
    y: number,
    to: number,
    tone = 'stroke-signal',
): string => stroke(`M${x} ${y}H${to}m-5 -4l5 4l-5 4`, tone)
const arrowDown = (x: number, y: number, to: number): string =>
    stroke(`M${x} ${y}V${to}m-4 -5l4 5l4 -5`)
const check = (x: number, y: number, tone = 'stroke-good'): string =>
    stroke(`M${x} ${y}l4 4l8 -9`, tone)
const cross = (x: number, y: number, tone = 'stroke-bad'): string =>
    stroke(`M${x} ${y}l8 8m0 -8l-8 8`, tone)
// A reload's turning arrow, centered on (x, y).
const turn = (
    x: number,
    y: number,
    radius: number,
    tone = 'stroke-signal',
): string =>
    stroke(
        `M${x + radius} ${y}a${radius} ${radius} 0 1 1 ${-radius} ${-radius}m-4 -5l5 5l-5 5`,
        tone,
    )
// A key on a keyboard.
const keyCap = (x: number, y: number, width: number): string =>
    box(x, y, width, 26) +
    rect(x + 4, y + 3, width - 8, 17, 'fill-paper stroke-rule', 3)

const DRAWN: Readonly<Record<string, string>> = {
    '/behaviors/styling':
        box(16, 34, 56, 28) +
        text(30, 46, 28) +
        arrow(76, 48, 90) +
        on(96, 34, 48, 28, 4) +
        rect(108, 46, 24, 4, 'fill-paper', 2),
    '/behaviors/dialog':
        page() +
        rect(0, 0, 160, 96, 'fill-ink/10', 0) +
        box(36, 18, 88, 60) +
        text(46, 28, 40) +
        text(46, 40, 66) +
        text(46, 48, 52) +
        rect(62, 62, 24, 9, 'fill-paper stroke-rule') +
        on(90, 62, 24, 9),
    '/behaviors/prompts':
        page() +
        rect(0, 0, 160, 96, 'fill-ink/10', 0) +
        box(32, 20, 96, 56) +
        text(42, 30, 50) +
        rect(42, 40, 76, 12, 'fill-paper stroke-rule') +
        on(46, 44, 1.5, 4, 0) +
        on(94, 60, 24, 9),
    '/behaviors/notices':
        on(8, 10, 144, 18) +
        rect(16, 17, 60, 4, 'fill-paper/80', 2) +
        stroke('M138 15l6 6m0 -6l-6 6', 'stroke-paper') +
        text(12, 40, 100) +
        text(12, 50, 128) +
        text(12, 60, 84) +
        text(12, 70, 116),
    '/behaviors/toasts':
        page() +
        box(78, 54, 72, 14) +
        dot(87, 61, 3, 'fill-good') +
        text(94, 59, 40) +
        box(78, 72, 72, 14) +
        dot(87, 79, 3, 'fill-signal') +
        text(94, 77, 32) +
        on(130, 76, 14, 6, 2),
    '/behaviors/announce':
        fill('M30 40h10l14 -12v40l-14 -12h-10z', 'fill-ink/50') +
        stroke('M64 38a12 12 0 0 1 0 20') +
        stroke('M72 30a22 22 0 0 1 0 36') +
        stroke('M80 22a32 32 0 0 1 0 52') +
        rect(96, 40, 52, 16, 'fill-signal/20', 8) +
        text(104, 46, 36),
    '/behaviors/tooltip':
        box(56, 58, 48, 18) +
        text(66, 65, 28) +
        rect(38, 18, 84, 22, 'fill-ink/80', 4) +
        fill('M74 40l6 7l6 -7z', 'fill-ink/80') +
        rect(46, 27, 60, 4, 'fill-paper/70', 2),
    '/behaviors/menu':
        box(20, 10, 52, 16) +
        text(28, 16, 24) +
        stroke('M60 16l4 4l4 -4', 'stroke-ink/50') +
        box(20, 30, 72, 58) +
        text(30, 38, 44) +
        tint(24, 47, 64, 12) +
        text(30, 51, 36) +
        text(30, 66, 48) +
        text(30, 78, 30),
    '/behaviors/toolbar':
        box(14, 34, 132, 28) +
        rect(22, 40, 16, 16, 'fill-paper stroke-signal') +
        rect(42, 40, 16, 16, 'fill-ink/10') +
        rect(62, 40, 16, 16, 'fill-ink/10') +
        rect(86, 40, 16, 16, 'fill-ink/10') +
        rect(106, 40, 32, 16, 'fill-ink/10'),
    '/behaviors/popover':
        box(20, 12, 64, 16) +
        text(28, 18, 36) +
        fill('M46 36l6 -6l6 6z', 'fill-raised stroke-rule') +
        box(20, 35, 110, 50) +
        text(30, 45, 60) +
        text(30, 55, 84) +
        on(30, 67, 30, 10),
    '/behaviors/drawer':
        page() +
        rect(0, 0, 160, 96, 'fill-ink/10', 0) +
        rect(96, 0, 64, 96, 'fill-raised stroke-rule', 0) +
        on(98, 40, 3, 16, 1.5) +
        text(108, 12, 36) +
        text(108, 24, 44) +
        text(108, 32, 30) +
        tint(108, 44, 44, 20),
    '/behaviors/lightbox':
        rect(0, 0, 160, 96, 'fill-ink/80', 0) +
        rect(40, 14, 80, 60, 'fill-paper', 2) +
        fill('M44 70l22 -28l16 18l10 -10l24 20z', 'fill-signal/60') +
        dot(102, 30, 6, 'fill-warm') +
        stroke('M22 40l-8 8l8 8', 'stroke-paper') +
        stroke('M138 40l8 8l-8 8', 'stroke-paper') +
        dot(72, 84, 2, 'fill-paper') +
        dot(80, 84, 2, 'fill-paper/40') +
        dot(88, 84, 2, 'fill-paper/40'),
    '/behaviors/command-palette':
        rect(0, 0, 160, 96, 'fill-ink/10', 0) +
        box(24, 10, 112, 78) +
        dot(37, 22, 4, 'fill-none stroke-ink/50') +
        stroke('M40 25l4 4', 'stroke-ink/50') +
        text(50, 20, 50) +
        rect(108, 16, 20, 11, 'fill-paper stroke-rule') +
        stroke('M24 34h112', 'stroke-rule') +
        tint(30, 40, 100, 12) +
        text(38, 44, 54) +
        text(38, 60, 66) +
        text(38, 74, 44),
    '/behaviors/outlet':
        box(10, 8, 140, 80) +
        rect(10, 8, 140, 16, 'fill-ink/10', 4) +
        text(18, 14, 30) +
        rect(100, 12, 44, 8, 'fill-signal/20 stroke-signal', 2) +
        text(18, 34, 80) +
        text(18, 44, 100) +
        rect(110, 34, 34, 46, 'fill-signal/20 stroke-signal', 3),
    '/behaviors/form':
        text(24, 10, 30) +
        rect(24, 18, 112, 14, 'fill-paper stroke-rule') +
        text(24, 40, 40) +
        rect(24, 48, 112, 14, 'fill-paper stroke-bad') +
        rect(24, 66, 56, 4, 'fill-bad/60', 2) +
        on(24, 76, 40, 12),
    '/behaviors/dropzone':
        rect(
            16,
            10,
            128,
            76,
            'fill-signal/10 stroke-signal [stroke-dasharray:5_4]',
            8,
        ) +
        stroke('M80 24v30m-10 -10l10 10l10 -10') +
        stroke('M60 62v8h40v-8', 'stroke-ink/40'),
    '/behaviors/inline-edit':
        text(20, 22, 70) +
        stroke('M104 28l12 -12l5 5l-12 12h-5z', 'stroke-ink/50') +
        rect(20, 52, 120, 18, 'fill-paper stroke-signal') +
        text(28, 59, 54) +
        on(84, 56, 1.5, 10, 0),
    '/behaviors/spinbutton':
        rect(30, 34, 100, 28, 'fill-paper stroke-rule', 5) +
        rect(64, 44, 32, 8, 'fill-ink/50', 2) +
        rect(30, 34, 26, 28, 'fill-ink/10', 5) +
        stroke('M38 48h10', 'stroke-ink/60') +
        rect(104, 34, 26, 28, 'fill-signal/20', 5) +
        stroke('M112 48h10m-5 -5v10'),
    '/behaviors/combobox':
        rect(16, 10, 128, 18, 'fill-paper stroke-signal') +
        rect(22, 14, 30, 10, 'fill-signal/20', 5) +
        text(58, 17, 30) +
        box(16, 32, 128, 54) +
        tint(20, 37, 120, 12) +
        text(28, 41, 54) +
        text(28, 57, 70) +
        text(28, 72, 46),
    '/behaviors/select':
        rect(30, 10, 100, 18, 'fill-paper stroke-signal') +
        text(38, 17, 44) +
        stroke('M114 16l4 4l4 -4', 'stroke-ink/50') +
        box(30, 32, 100, 52) +
        text(42, 40, 50) +
        tint(34, 50, 92, 12) +
        text(42, 54, 40) +
        stroke('M112 56l3 3l6 -6') +
        text(42, 71, 56),
    '/behaviors/toggle':
        rect(24, 34, 48, 26, 'fill-signal', 13) +
        dot(59, 47, 9, 'fill-paper') +
        rect(92, 34, 44, 26, 'fill-signal/20 stroke-signal', 5) +
        text(102, 45, 24),
    '/behaviors/toggle-group':
        rect(16, 34, 128, 26, 'fill-paper stroke-rule', 5) +
        text(26, 45, 22) +
        on(60, 37, 40, 20) +
        rect(70, 45, 20, 4, 'fill-paper/80', 2) +
        text(112, 45, 22),
    '/behaviors/playback':
        dot(32, 48, 14, 'fill-signal') +
        fill('M28 41v14l11 -7z', 'fill-paper') +
        rect(56, 46, 70, 4, 'fill-ink/15', 2) +
        on(56, 46, 30, 4, 2) +
        dot(86, 48, 6, 'fill-paper stroke-signal') +
        rect(132, 41, 20, 14, 'fill-ink/10', 3),
    '/behaviors/slider':
        rect(16, 46, 128, 4, 'fill-ink/15', 2) +
        on(50, 46, 60, 4, 2) +
        dot(50, 48, 8, 'fill-paper stroke-signal') +
        dot(110, 48, 8, 'fill-paper stroke-signal') +
        text(40, 24, 20) +
        text(100, 24, 20),
    '/behaviors/listbox':
        box(30, 10, 100, 76) +
        text(42, 20, 50) +
        tint(34, 30, 92, 14) +
        text(42, 35, 44) +
        stroke('M110 37l3 3l6 -6') +
        text(42, 54, 60) +
        text(42, 68, 36),
    '/behaviors/calendar': (() => {
        let drawn = box(20, 4, 120, 88) + text(56, 10, 48)
        for (let row = 0; row < 5; row++)
            for (let day = 0; day < 7; day++) {
                const x = 28 + day * 15
                const y = 22 + row * 13
                const at = row * 7 + day
                drawn +=
                    at === 16
                        ? on(x, y, 12, 10, 2)
                        : at > 16 && at < 21
                          ? tint(x, y, 12, 10, 2)
                          : rect(x, y, 12, 10, 'fill-ink/10', 2)
            }
        return drawn
    })(),
    '/behaviors/sortable-list':
        box(20, 10, 120, 18) +
        text(40, 17, 60) +
        box(20, 50, 120, 18) +
        text(40, 57, 50) +
        rect(28, 28, 120, 20, 'fill-raised stroke-signal', 4) +
        text(48, 36, 70) +
        dot(36, 34, 1.5, 'fill-ink/50') +
        dot(36, 42, 1.5, 'fill-ink/50') +
        dot(40, 34, 1.5, 'fill-ink/50') +
        dot(40, 42, 1.5, 'fill-ink/50') +
        box(20, 72, 120, 18) +
        text(40, 79, 64),
    '/behaviors/tree':
        stroke('M24 12l4 4l-4 4', 'stroke-ink/50') +
        text(34, 14, 50) +
        stroke('M30 24v42m0 -36h10m-10 18h10m-10 18h10', 'stroke-rule') +
        stroke('M44 28l4 4l4 -4', 'stroke-ink/50') +
        text(56, 30, 44) +
        tint(42, 43, 80, 12) +
        text(56, 47, 52) +
        text(56, 64, 40) +
        stroke('M24 78l4 4l-4 4', 'stroke-ink/50') +
        text(34, 80, 56),
    '/behaviors/json-inspector':
        fill('M24 12h-4v72h4', 'fill-none stroke-ink/40') +
        rect(30, 16, 24, 4, 'fill-syn-key', 2) +
        rect(58, 16, 40, 4, 'fill-syn-string', 2) +
        rect(30, 28, 30, 4, 'fill-syn-key', 2) +
        rect(64, 28, 18, 4, 'fill-syn-num', 2) +
        stroke('M30 42l3 3l3 -3', 'stroke-ink/50') +
        rect(40, 40, 28, 4, 'fill-syn-key', 2) +
        rect(48, 52, 22, 4, 'fill-syn-key', 2) +
        rect(74, 52, 44, 4, 'fill-syn-string', 2) +
        rect(48, 64, 26, 4, 'fill-syn-key', 2) +
        rect(78, 64, 14, 4, 'fill-syn-num', 2),
    '/behaviors/carousel':
        rect(0, 18, 28, 54, 'fill-ink/10', 4) +
        box(36, 12, 88, 64) +
        tint(44, 20, 72, 34) +
        text(44, 62, 50) +
        rect(132, 18, 28, 54, 'fill-ink/10', 4) +
        on(68, 84, 10, 4, 2) +
        dot(84, 86, 2, 'fill-ink/30') +
        dot(92, 86, 2, 'fill-ink/30'),
    '/behaviors/sortable-table': (() => {
        let drawn =
            box(12, 8, 136, 80) +
            rect(12, 8, 136, 16, 'fill-ink/10', 4) +
            text(36, 14, 30) +
            stroke('M72 14l3 -3l3 3m-6 4l3 3l3 -3') +
            text(96, 14, 30)
        for (let row = 0; row < 4; row++) {
            const y = 30 + row * 14
            drawn +=
                (row === 1 ? tint(14, y - 2, 132, 13, 2) : '') +
                rect(
                    20,
                    y,
                    8,
                    8,
                    row === 1 ? 'fill-signal' : 'fill-paper stroke-rule',
                    2,
                ) +
                text(36, y + 2, 34 - row * 3) +
                text(96, y + 2, 26 + row * 4)
        }
        return drawn
    })(),
    '/behaviors/virtual-list':
        text(36, 2, 70) +
        text(36, 10, 56) +
        rect(28, 18, 104, 60, 'fill-raised stroke-signal', 4) +
        rows(36, 26, 5, 11, 80) +
        rect(124, 30, 4, 18, 'fill-signal/50', 2) +
        text(36, 84, 64) +
        text(36, 92, 50),
    '/behaviors/time':
        dot(48, 48, 26, 'fill-raised stroke-rule') +
        stroke('M48 48v-16m0 16l11 7', 'stroke-ink/60') +
        dot(48, 48, 2.5, 'fill-signal') +
        rect(88, 38, 56, 20, 'fill-signal/20', 4) +
        text(96, 46, 40),
    '/behaviors/chat':
        rect(12, 8, 80, 16, 'fill-ink/10', 8) +
        text(20, 14, 56) +
        rect(64, 30, 84, 16, 'fill-signal', 8) +
        rect(72, 36, 60, 4, 'fill-paper/80', 2) +
        rect(12, 52, 96, 12, 'fill-ink/10', 6) +
        text(20, 56, 64) +
        rect(8, 72, 144, 18, 'fill-paper stroke-rule', 9) +
        dot(141, 81, 5, 'fill-signal'),
    '/behaviors/autoscroll':
        box(24, 6, 112, 84) +
        rows(34, 14, 5, 10, 90) +
        tint(30, 62, 100, 10) +
        text(34, 65, 70) +
        dot(118, 80, 7, 'fill-signal') +
        stroke('M114 79l4 4l4 -4', 'stroke-paper'),
    '/behaviors/tabs':
        text(20, 14, 26) +
        rect(56, 14, 26, 4, 'fill-ink/60', 2) +
        on(52, 24, 34, 3, 1.5) +
        text(96, 14, 26) +
        stroke('M12 27h136', 'stroke-rule') +
        box(12, 34, 136, 54) +
        text(22, 44, 70) +
        text(22, 54, 100) +
        text(22, 64, 84),
    '/behaviors/disclosure':
        rect(16, 10, 128, 20, 'fill-signal/20', 4) +
        text(26, 18, 60) +
        stroke('M126 17l4 4l4 -4') +
        text(26, 42, 100) +
        text(26, 52, 110) +
        text(26, 62, 80),
    '/behaviors/accordion':
        box(16, 6, 128, 16) +
        text(24, 12, 54) +
        rect(16, 26, 128, 16, 'fill-signal/20', 4) +
        text(24, 32, 64) +
        stroke('M126 32l4 4l4 -4') +
        text(24, 50, 100) +
        text(24, 58, 84) +
        box(16, 70, 128, 16) +
        text(24, 76, 44),
    '/behaviors/clamp':
        text(16, 16, 128) +
        text(16, 28, 120) +
        text(16, 40, 128) +
        rect(16, 52, 128, 4, 'fill-ink/8', 2) +
        on(16, 68, 30, 6, 3),
    '/behaviors/spoiler':
        rect(20, 18, 120, 60, 'fill-ink/70', 6) +
        stroke('M60 48c8 -10 32 -10 40 0c-8 10 -32 10 -40 0z', 'stroke-paper') +
        dot(80, 48, 4, 'fill-paper'),
    '/behaviors/pagination':
        rect(10, 38, 20, 20, 'fill-paper stroke-rule') +
        stroke('M23 43l-5 5l5 5', 'stroke-ink/50') +
        rect(34, 38, 20, 20, 'fill-paper stroke-rule') +
        on(58, 38, 20, 20) +
        rect(82, 38, 20, 20, 'fill-paper stroke-rule') +
        dot(110, 48, 1.5, 'fill-ink/50') +
        dot(116, 48, 1.5, 'fill-ink/50') +
        rect(130, 38, 20, 20, 'fill-paper stroke-rule'),
    '/behaviors/breadcrumbs':
        text(14, 46, 24) +
        stroke('M44 44l3 4l-3 4', 'stroke-ink/40') +
        rect(54, 42, 18, 12, 'fill-ink/10', 3) +
        dot(59, 48, 1.2, 'fill-ink/60') +
        dot(63, 48, 1.2, 'fill-ink/60') +
        dot(67, 48, 1.2, 'fill-ink/60') +
        stroke('M80 44l3 4l-3 4', 'stroke-ink/40') +
        text(90, 46, 22) +
        stroke('M118 44l3 4l-3 4', 'stroke-ink/40') +
        on(128, 46, 22, 4, 2),
    '/behaviors/scroll-spy':
        text(12, 16, 30) +
        on(8, 28, 2, 10, 1) +
        rect(12, 31, 30, 4, 'fill-signal', 2) +
        text(12, 46, 26) +
        text(12, 58, 32) +
        stroke('M52 8v80', 'stroke-rule') +
        text(62, 10, 50) +
        rows(62, 20, 2, 8, 88) +
        tint(58, 38, 96, 28, 4) +
        rect(62, 42, 40, 4, 'fill-signal', 2) +
        text(62, 52, 80) +
        text(62, 74, 50),
    '/behaviors/wizard':
        stroke('M30 32h100', 'stroke-rule') +
        dot(30, 32, 9, 'fill-signal') +
        stroke('M26 32l3 3l5 -6', 'stroke-paper') +
        dot(80, 32, 9, 'fill-signal') +
        stroke('M76 32l3 3l5 -6', 'stroke-paper') +
        dot(130, 32, 9, 'fill-paper stroke-signal') +
        rect(20, 62, 120, 6, 'fill-ink/15', 3) +
        on(20, 62, 80, 6),
    '/behaviors/resizable':
        box(10, 10, 60, 76) +
        rows(18, 20, 3, 12, 40) +
        on(74, 32, 4, 32, 2) +
        box(82, 10, 68, 76) +
        rows(90, 20, 3, 12, 50) +
        stroke('M62 48h-6m28 0h6', 'stroke-signal/60'),
    '/behaviors/pan-zoom': (() => {
        let drawn = box(10, 6, 140, 84)
        for (let line = 1; line < 7; line++)
            drawn += stroke(`M${10 + line * 20} 6v84`, 'stroke-rule/60')
        for (let line = 1; line < 4; line++)
            drawn += stroke(`M10 ${6 + line * 21}h140`, 'stroke-rule/60')
        return (
            drawn +
            fill('M46 66l20 -30l18 18l14 -12l22 24z', 'fill-signal/30') +
            rect(124, 12, 20, 40, 'fill-paper stroke-rule') +
            stroke('M130 22h8m-4 -4v8m-4 16h8', 'stroke-ink/60')
        )
    })(),
    '/behaviors/chart':
        stroke('M20 10v70h128', 'stroke-ink/30') +
        rect(32, 52, 14, 28, 'fill-signal/25', 2) +
        rect(56, 40, 14, 40, 'fill-signal/25', 2) +
        rect(80, 58, 14, 22, 'fill-signal/25', 2) +
        rect(104, 30, 14, 50, 'fill-signal/25', 2) +
        rect(128, 22, 14, 58, 'fill-signal/25', 2) +
        stroke('M39 44L63 30L87 46L111 22L135 14') +
        dot(111, 22, 3, 'fill-signal'),
    '/behaviors/pie':
        fill(wedge(62, 48, 34, 0, 0.42), 'fill-signal') +
        fill(wedge(62, 48, 34, 0.42, 0.72), 'fill-warm') +
        fill(wedge(62, 48, 34, 0.72, 1), 'fill-cool') +
        dot(116, 30, 4, 'fill-signal') +
        text(124, 28, 24) +
        dot(116, 48, 4, 'fill-warm') +
        text(124, 46, 20) +
        dot(116, 66, 4, 'fill-cool') +
        text(124, 64, 26),
    '/behaviors/sparkline':
        fill(
            'M14 62L34 54L52 60L72 38L92 46L112 26L130 34L146 20V80H14Z',
            'fill-signal/15',
        ) +
        stroke('M14 62L34 54L52 60L72 38L92 46L112 26L130 34L146 20') +
        dot(146, 20, 3.5, 'fill-signal'),
    '/behaviors/meter':
        text(16, 28, 40) +
        rect(108, 28, 36, 4, 'fill-ink/50', 2) +
        rect(16, 42, 128, 14, 'fill-ink/10', 7) +
        rect(16, 42, 92, 14, 'fill-good', 7) +
        text(16, 66, 24) +
        text(120, 66, 24),
    '/reactivity':
        box(18, 30, 52, 36) +
        text(28, 46, 32) +
        stroke('M76 48H92', 'stroke-signal') +
        box(98, 30, 52, 36) +
        text(108, 46, 32),
    '/helpers':
        box(20, 20, 120, 56) +
        text(32, 34, 60) +
        text(32, 48, 84) +
        text(32, 62, 44),
    '/abide-files':
        box(30, 8, 100, 80) +
        angles(40, 16, 24) +
        text(70, 22, 34) +
        tint(40, 42, 80, 14) +
        text(46, 47, 40) +
        angles(40, 64, 24, 'stroke-cool') +
        text(70, 70, 46),
    '/abide-files/expressions':
        angles(14, 40, 132, 'stroke-ink/30') +
        text(28, 46, 20) +
        brace(62, 30, 36) +
        on(68, 45, 24, 6, 3) +
        brace(98, 30, 36, true) +
        text(108, 46, 18),
    '/abide-files/binding':
        rect(12, 36, 52, 24, 'fill-paper stroke-signal') +
        text(20, 46, 28) +
        on(36, 42, 1.5, 12, 0) +
        arrow(72, 40, 96) +
        stroke('M96 56H72m5 -4l-5 4l5 4') +
        tint(104, 36, 44, 24) +
        text(112, 46, 28),
    '/abide-files/head':
        rect(12, 14, 136, 70, 'fill-raised stroke-rule', 4) +
        tint(18, 20, 52, 12) +
        text(24, 24, 34) +
        text(20, 44, 90) +
        text(20, 54, 110) +
        dot(132, 70, 6, 'fill-signal'),
    '/abide-files/raw':
        box(12, 22, 52, 52) +
        angles(20, 30, 20, 'stroke-ink/40') +
        text(20, 52, 34) +
        text(20, 62, 24) +
        arrow(70, 48, 90) +
        box(96, 22, 52, 52) +
        rect(104, 32, 30, 7, 'fill-ink/60') +
        text(104, 48, 36) +
        on(104, 58, 22, 6),
    '/abide-files/control-flow':
        stroke('M20 48H44M44 48L64 24H76M44 48L64 72H76') +
        dot(20, 48, 4, 'fill-signal') +
        stroke('M44 36l12 12l-12 12l-12 -12z') +
        box(80, 12, 66, 24) +
        on(90, 22, 40, 4, 2) +
        rect(80, 60, 66, 24, 'fill-none stroke-rule', 4) +
        text(90, 70, 32),
    '/abide-files/components':
        box(16, 10, 128, 76) +
        rect(26, 20, 50, 6, 'fill-ink/50') +
        rect(28, 36, 104, 38, 'fill-signal/15 stroke-signal', 4) +
        text(38, 46, 60) +
        text(38, 58, 44),
    '/abide-files/props':
        box(90, 16, 56, 64) +
        rect(98, 26, 32, 5, 'fill-ink/50') +
        text(98, 40, 40) +
        text(98, 52, 28) +
        on(14, 24, 36, 10) +
        arrow(56, 29, 84) +
        tint(14, 43, 36, 10) +
        arrow(56, 48, 84) +
        tint(14, 62, 36, 10) +
        stroke('M84 67H56m5 -4l-5 4l5 4', 'stroke-cool'),
    '/abide-files/blocks':
        box(22, 8, 116, 80) +
        rect(22, 8, 5, 26, 'fill-signal', 2) +
        text(36, 16, 52) +
        text(36, 25, 70) +
        rect(22, 35, 5, 26, 'fill-warm', 2) +
        text(36, 43, 62) +
        text(36, 52, 40) +
        rect(22, 62, 5, 26, 'fill-cool', 2) +
        text(36, 70, 48) +
        text(36, 79, 64),
    '/pages':
        rect(16, 14, 34, 12, 'fill-signal/20') +
        stroke('M24 26V80M24 42H40M24 60H40M24 80H40', 'stroke-rule') +
        text(46, 40, 30) +
        text(46, 58, 38) +
        text(46, 78, 24) +
        arrow(92, 42, 108) +
        tint(114, 36, 34, 12, 6) +
        arrow(92, 60, 108) +
        tint(114, 54, 34, 12, 6),
    '/pages/routes':
        box(12, 12, 136, 72) +
        rect(12, 12, 136, 16, 'fill-ink/10', 4) +
        dot(20, 20, 2.5, 'fill-ink/30') +
        dot(28, 20, 2.5, 'fill-ink/30') +
        rect(38, 16, 48, 8, 'fill-paper stroke-rule', 4) +
        on(88, 16, 32, 8, 4) +
        rect(22, 38, 44, 7, 'fill-ink/50') +
        text(22, 54, 100) +
        text(22, 66, 80),
    '/pages/files':
        fill('M14 24h22l6 7h30v44h-58z', 'fill-signal/20 stroke-signal') +
        rect(90, 12, 36, 30, 'fill-raised stroke-rule', 3) +
        text(96, 20, 20) +
        text(96, 30, 14) +
        rect(90, 54, 36, 30, 'fill-raised stroke-rule', 3) +
        text(96, 62, 20) +
        text(96, 72, 14) +
        stroke('M72 50H80V27H88M80 50V69H88', 'stroke-ink/40'),
    '/pages/render':
        box(10, 24, 50, 48) +
        angles(18, 32, 20) +
        text(18, 56, 32) +
        arrow(66, 48, 86) +
        fill('M94 12h34l16 16v56h-50z', 'fill-raised stroke-rule') +
        stroke('M128 12v16h16', 'stroke-rule') +
        text(102, 40, 30) +
        text(102, 52, 34) +
        text(102, 64, 22),
    '/pages/route':
        rect(12, 34, 136, 28, 'fill-raised stroke-rule', 14) +
        text(26, 46, 22) +
        stroke('M56 42l-6 12', 'stroke-ink/40') +
        on(62, 45, 34, 6, 3) +
        rect(104, 45, 30, 6, 'fill-cool', 3),
    '/pages/url':
        box(10, 14, 42, 18) +
        text(18, 21, 24) +
        box(10, 64, 42, 18) +
        on(18, 71, 24, 4, 2) +
        stroke('M58 23H72V44H84M58 73H72V52H84', 'stroke-ink/40') +
        rect(88, 34, 60, 28, 'fill-raised stroke-signal', 14) +
        text(98, 46, 18) +
        on(122, 46, 16, 4, 2),
    '/pages/navigate':
        box(10, 18, 56, 60) +
        rect(18, 26, 28, 6, 'fill-ink/50') +
        text(18, 42, 38) +
        text(18, 54, 30) +
        stroke('M72 48C80 34 86 34 92 44m1 -7l-1 8l-7 -2') +
        rect(96, 18, 54, 60, 'fill-signal/15 stroke-signal', 4) +
        rect(104, 26, 28, 6, 'fill-signal') +
        text(104, 42, 38) +
        text(104, 54, 30),
    '/reactive':
        dot(24, 48, 9, 'fill-signal') +
        stroke(
            'M34 44L62 26M34 52L62 70M78 26L114 44M78 70L114 52',
            'stroke-ink/40',
        ) +
        dot(70, 24, 8, 'fill-signal/30 stroke-signal') +
        dot(70, 72, 8, 'fill-signal/30 stroke-signal') +
        rect(116, 36, 30, 24, 'fill-raised stroke-rule', 4) +
        text(122, 46, 18),
    '/reactive/reactive':
        box(44, 30, 72, 36) +
        on(58, 44, 44, 8, 4) +
        stroke(
            'M36 34a22 22 0 0 0 0 28M28 28a32 32 0 0 0 0 40M124 34a22 22 0 0 1 0 28M132 28a32 32 0 0 1 0 40',
        ),
    '/reactive/watch':
        dot(26, 48, 8, 'fill-signal') +
        arrow(38, 48, 58) +
        stroke('M64 48Q92 20 120 48Q92 76 64 48Z') +
        dot(92, 48, 9, 'fill-signal/30 stroke-signal') +
        arrow(124, 48, 146, 'stroke-ink/40'),
    '/reactive/busy':
        stroke('M80 22a26 26 0 1 1 -26 26', 'stroke-signal') +
        stroke('M54 48a26 26 0 0 1 26 -26', 'stroke-ink/15') +
        tint(64, 44, 32, 8, 4),
    '/reactive/ready':
        box(22, 12, 116, 20) +
        text(34, 20, 56) +
        check(116, 22) +
        box(22, 38, 116, 20) +
        text(34, 46, 44) +
        check(116, 48) +
        box(22, 64, 116, 20) +
        text(34, 72, 62) +
        check(116, 74),
    '/reactive/synced':
        box(12, 26, 50, 44) +
        rect(22, 44, 30, 8, 'fill-warm', 4) +
        box(98, 26, 50, 44) +
        on(108, 44, 30, 8, 4) +
        stroke('M72 40H88M72 56H88') +
        stroke('M74 64L86 32', 'stroke-bad'),
    '/reactive/refresh': turn(80, 48, 28) + tint(64, 42, 32, 12),
    '/reactive/invalidate':
        box(30, 26, 100, 44) +
        rect(44, 42, 72, 12, 'fill-ink/15', 6) +
        stroke('M36 76L124 20', 'stroke-bad'),
    '/reactive/stale':
        box(30, 26, 100, 44) +
        rect(44, 42, 72, 12, 'fill-ink/15', 6) +
        rect(108, 18, 16, 16, 'fill-warm', 8),
    '/reactive/is-reactive':
        box(14, 14, 60, 28) +
        on(26, 25, 36, 6, 3) +
        check(88, 28) +
        box(14, 54, 60, 28) +
        text(26, 66, 36) +
        cross(88, 64) +
        tint(112, 20, 34, 16, 8) +
        rect(112, 60, 34, 16, 'fill-ink/10', 8),
    '/reactive/tracking':
        dot(28, 28, 8, 'fill-signal') +
        stroke('M38 28H112') +
        box(114, 16, 34, 24) +
        dot(28, 68, 8, 'fill-ink/30') +
        stroke('M38 68H56M64 68H82M90 68H108', 'stroke-ink/30') +
        box(114, 56, 34, 24),
    '/helpers/refuse':
        box(10, 30, 52, 36) +
        text(20, 46, 32) +
        arrow(66, 48, 86) +
        stroke('M116 20l22 22v14l-22 20h-8l-20 -20v-14l20 -22z', 'stroke-bad') +
        rect(98, 44, 30, 8, 'fill-bad', 2),
    '/helpers/is-failed':
        rect(14, 14, 60, 26, 'fill-bad/15 stroke-bad', 4) +
        text(24, 25, 36) +
        check(96, 27) +
        box(14, 56, 60, 26) +
        text(24, 67, 36) +
        cross(98, 65, 'stroke-ink/40'),
    '/helpers/format':
        text(14, 26, 44) +
        text(14, 46, 30) +
        text(14, 66, 38) +
        arrow(66, 48, 86) +
        rect(96, 18, 50, 14, 'fill-signal/20', 7) +
        rect(96, 40, 50, 14, 'fill-signal/20', 7) +
        rect(96, 62, 50, 14, 'fill-signal/20', 7) +
        on(104, 23, 22, 4, 2) +
        on(104, 45, 30, 4, 2) +
        on(104, 67, 16, 4, 2),
    '/behaviors/dismissible':
        page() +
        box(28, 16, 80, 44) +
        text(38, 26, 44) +
        text(38, 36, 60) +
        text(38, 46, 36) +
        dot(130, 76, 5, 'fill-signal') +
        stroke('M124 70l-10 -10', 'stroke-ink/40'),
    '/behaviors/copy':
        box(16, 30, 128, 36) +
        text(26, 46, 72) +
        on(108, 39, 28, 18, 4) +
        rect(114, 46, 16, 4, 'fill-paper', 2),
    '/behaviors/hotkeys':
        keyCap(22, 35, 50) +
        stroke('M80 48h12M86 42v12', 'stroke-ink/50') +
        keyCap(100, 35, 38),
    '/behaviors/is-editable-target':
        box(16, 34, 128, 28) +
        text(26, 46, 52) +
        on(82, 40, 2, 16, 1) +
        keyCap(112, 64, 30),
    '/behaviors/scroll-edges':
        box(36, 8, 88, 80) +
        text(46, 22, 60) +
        text(46, 34, 52) +
        text(46, 46, 66) +
        text(46, 58, 48) +
        text(46, 70, 58) +
        tint(36, 8, 88, 12) +
        tint(36, 76, 88, 12),
    '/behaviors/element-size':
        box(30, 14, 84, 50) +
        text(40, 26, 50) +
        stroke('M30 78H114M35 74l-5 4l5 4M109 74l5 4l-5 4') +
        stroke('M128 14V64M124 19l4 -5l4 5M124 59l4 5l4 -5'),
    '/behaviors/element-visible':
        rect(20, 8, 120, 52, 'fill-none stroke-signal', 4) +
        box(48, 44, 64, 44) +
        tint(48, 44, 64, 16, 0) +
        text(58, 52, 40) +
        text(58, 70, 32),
    '/behaviors/element-rect':
        stroke('M12 12H148M12 12V88', 'stroke-ink/30') +
        box(44, 30, 76, 44) +
        dot(44, 30, 4, 'fill-signal') +
        dot(120, 74, 4, 'fill-signal') +
        text(54, 46, 40),
    '/behaviors/highlight':
        text(16, 26, 128) +
        text(16, 46, 40) +
        rect(60, 40, 48, 16, 'fill-warm/30') +
        rect(64, 46, 40, 4, 'fill-ink/60', 2) +
        text(112, 46, 30) +
        text(16, 66, 104),
    '/helpers/shrink-image':
        rect(10, 12, 72, 72, 'fill-raised stroke-rule', 4) +
        dot(30, 32, 7, 'fill-warm') +
        fill('M14 78L40 46L56 64L66 54L78 78Z', 'fill-signal/40') +
        arrow(88, 48, 106) +
        rect(112, 34, 36, 28, 'fill-raised stroke-signal', 3) +
        fill('M115 59L126 45L134 53L138 49L145 59Z', 'fill-signal/40'),
    '/helpers/download':
        arrowDown(80, 14, 56) + stroke('M44 54V78H116V54', 'stroke-ink/50'),
    '/helpers/copy-to-clipboard':
        rect(44, 16, 48, 58, 'fill-paper stroke-rule', 4) +
        rect(60, 26, 52, 60, 'fill-raised stroke-signal', 4) +
        rect(76, 21, 20, 10, 'fill-signal', 3) +
        text(70, 44, 32) +
        text(70, 56, 24) +
        text(70, 68, 30),
    '/helpers/sort-by':
        rect(22, 14, 30, 12, 'fill-signal/30') +
        rect(22, 32, 56, 12, 'fill-signal/50') +
        rect(22, 50, 82, 12, 'fill-signal/75') +
        rect(22, 68, 108, 12, 'fill-signal') +
        arrowDown(144, 16, 80),
    '/helpers/markdown':
        box(10, 16, 56, 64) +
        stroke('M20 26l-2 10M26 26l-2 10M16 29h12M15 33h12', 'stroke-ink/50') +
        text(34, 29, 24) +
        dot(19, 50, 2, 'fill-ink/50') +
        text(26, 48, 30) +
        dot(19, 64, 2, 'fill-ink/50') +
        text(26, 62, 24) +
        arrow(70, 48, 88) +
        box(94, 16, 56, 64) +
        rect(102, 26, 38, 8, 'fill-ink/60') +
        dot(105, 50, 2.5, 'fill-signal') +
        text(112, 48, 28) +
        dot(105, 64, 2.5, 'fill-signal') +
        text(112, 62, 22),
    '/helpers/instant-at':
        box(12, 20, 50, 56) +
        rect(12, 20, 50, 12, 'fill-signal', 4) +
        dot(24, 44, 3, 'fill-ink/30') +
        dot(37, 44, 3, 'fill-ink/30') +
        dot(50, 44, 3, 'fill-signal') +
        dot(24, 60, 3, 'fill-ink/30') +
        dot(37, 60, 3, 'fill-ink/30') +
        stroke('M70 48h10M75 43v10', 'stroke-ink/40') +
        dot(118, 48, 28, 'fill-raised stroke-rule') +
        stroke('M118 30V48L130 56'),
    '/helpers/key-label':
        keyCap(20, 34, 30) +
        keyCap(58, 34, 30) +
        keyCap(96, 34, 44) +
        on(30, 44, 10, 4, 2) +
        on(68, 44, 10, 4, 2) +
        on(106, 44, 24, 4, 2),
    '/helpers/deep-equal':
        box(14, 20, 48, 56) +
        on(24, 30, 26, 6) +
        text(24, 46, 28) +
        text(24, 60, 18) +
        stroke('M72 42H88M72 54H88') +
        box(98, 20, 48, 56) +
        on(108, 30, 26, 6) +
        text(108, 46, 28) +
        text(108, 60, 18),
    '/helpers/validate-json':
        brace(28, 14, 68) +
        text(40, 22, 50) +
        check(112, 24) +
        text(40, 46, 36) +
        cross(114, 43) +
        text(40, 70, 46) +
        check(112, 72) +
        brace(140, 14, 68, true),
    '/helpers/json-schema':
        box(10, 22, 46, 52) +
        text(18, 32, 28) +
        text(18, 46, 22) +
        text(18, 60, 28) +
        arrow(60, 48, 80) +
        rect(86, 14, 64, 68, 'fill-signal/10 stroke-signal', 4) +
        rect(96, 24, 18, 6, 'fill-cool') +
        text(120, 25, 20) +
        rect(96, 44, 18, 6, 'fill-cool') +
        text(120, 45, 16) +
        rect(96, 64, 18, 6, 'fill-cool') +
        text(120, 65, 22),
    '/browser/online':
        dot(80, 72, 5, 'fill-signal') +
        stroke(
            'M66 58a20 20 0 0 1 28 0M54 46a36 36 0 0 1 52 0M42 34a54 54 0 0 1 76 0',
        ),
    '/browser/media':
        box(10, 16, 86, 58) +
        text(20, 28, 50) +
        text(20, 40, 64) +
        text(20, 52, 40) +
        rect(114, 24, 34, 58, 'fill-raised stroke-signal', 6) +
        on(122, 36, 18, 4, 2) +
        text(122, 48, 18) +
        text(122, 60, 12),
    '/browser/outbox':
        box(30, 10, 100, 16) +
        text(40, 16, 44) +
        box(30, 30, 100, 16) +
        text(40, 36, 58) +
        stroke('M14 58H52L60 70H100L108 58H146V84H14Z') +
        arrowDown(80, 48, 64),
}

/** The drawing of what is documented at `route`, or `undefined` where none is drawn. */
export function illustrationOf(route: string): string | undefined {
    const drawn = DRAWN[route]
    return drawn === undefined
        ? undefined
        : `<svg viewBox="0 0 160 96" aria-hidden="true" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${drawn}</svg>`
}
