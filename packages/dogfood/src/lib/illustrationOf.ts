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
    '/behaviors/floating':
        box(8, 8, 110, 72) +
        rows(16, 18, 5, 12, 60) +
        rect(64, 30, 84, 56, 'fill-paper stroke-signal', 4) +
        on(64, 30, 84, 11, 4) +
        rows(72, 50, 2, 12, 56) +
        stroke('M136 82l8 -8m-3 8l3 -3', 'stroke-signal'),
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
    '/pages/mounted':
        rect(12, 34, 40, 28, 'fill-raised stroke-rule', 14) +
        text(22, 46, 20) +
        stroke('M58 48H84', 'stroke-ink/40') +
        rect(88, 34, 60, 28, 'fill-raised stroke-signal', 14) +
        on(98, 46, 14, 4, 2) +
        text(116, 46, 22),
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
    '/helpers/is-editable-target':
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
    '/behaviors/resize-iframe':
        box(24, 10, 96, 76) +
        rect(32, 18, 80, 56, 'fill-none stroke-signal', 3) +
        text(40, 28, 56) +
        text(40, 40, 64) +
        text(40, 52, 44) +
        tint(40, 62, 64, 6, 2) +
        stroke('M132 18V74M128 23l4 -5l4 5M128 69l4 5l4 -5'),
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
    '/data/records':
        fill('M14 30v36a20 6 0 0 0 40 0v-36z', 'fill-raised stroke-rule') +
        stroke('M14 30a20 6 0 0 0 40 0a20 6 0 0 0 -40 0', 'stroke-signal') +
        stroke('M14 48a20 6 0 0 0 40 0', 'stroke-rule') +
        arrow(60, 48, 80) +
        box(86, 22, 62, 52) +
        rect(94, 30, 28, 6, 'fill-ink/50') +
        text(94, 44, 46) +
        text(94, 54, 34) +
        on(94, 64, 40, 4, 2),
    '/data/store':
        on(56, 10, 48, 12, 6) +
        stroke('M80 26V40M80 40H32V50M80 40V50M80 40H128V50', 'stroke-ink/40') +
        box(14, 54, 36, 30) +
        text(22, 67, 20) +
        rect(62, 54, 36, 30, 'fill-signal/15 stroke-signal', 4) +
        on(70, 67, 20, 4, 2) +
        box(110, 54, 36, 30) +
        text(118, 67, 20),
    '/data/database':
        text(14, 24, 48) +
        check(68, 22) +
        text(14, 46, 40) +
        check(68, 44) +
        tint(10, 64, 56, 12) +
        text(14, 68, 44) +
        arrow(86, 48, 100, 'stroke-ink/40') +
        fill('M106 24v48a20 6 0 0 0 40 0v-48z', 'fill-raised stroke-rule') +
        stroke('M106 24a20 6 0 0 0 40 0a20 6 0 0 0 -40 0', 'stroke-signal'),
    '/data/table':
        box(10, 14, 92, 68) +
        rect(10, 14, 92, 14, 'fill-ink/10', 4) +
        stroke('M10 41H102M10 55H102M10 69H102M42 28V82', 'stroke-rule') +
        tint(11, 42, 90, 12, 0) +
        text(16, 33, 18) +
        text(48, 33, 40) +
        text(48, 61, 30) +
        text(48, 75, 36) +
        arrow(108, 48, 128) +
        dot(136, 48, 3, 'fill-signal') +
        dot(146, 48, 3, 'fill-signal/50'),
    '/data/fetch-and-handle':
        rect(12, 10, 136, 16, 'fill-raised stroke-rule', 8) +
        text(22, 16, 70) +
        arrowDown(80, 32, 52) +
        brace(44, 56, 32) +
        text(52, 62, 40) +
        on(52, 74, 56, 4, 2) +
        brace(116, 56, 32, true),
    '/orchestration/memo':
        rect(16, 14, 34, 16, 'fill-signal/30', 8) +
        arrow(56, 22, 76, 'stroke-signal') +
        on(84, 14, 58, 16, 4) +
        rect(16, 40, 34, 16, 'fill-ink/15', 8) +
        arrow(56, 48, 76, 'stroke-ink/30') +
        box(84, 40, 58, 16) +
        text(92, 46, 34) +
        rect(16, 66, 34, 16, 'fill-ink/15', 8) +
        arrow(56, 74, 76, 'stroke-ink/30') +
        box(84, 66, 58, 16) +
        text(92, 72, 26),
    '/orchestration/pipe':
        stroke('M8 30H152M8 66H152', 'stroke-ink/40') +
        stroke('M56 30V66M104 30V66', 'stroke-rule') +
        dot(22, 48, 5, 'fill-ink/30') +
        dot(38, 48, 5, 'fill-ink/30') +
        dot(72, 40, 5, 'fill-signal') +
        dot(88, 56, 5, 'fill-signal') +
        dot(130, 48, 5, 'fill-signal/40 stroke-signal'),
    '/orchestration/ledger':
        box(34, 8, 92, 80) +
        dot(46, 20, 3, 'fill-ink/30') +
        text(56, 18, 56) +
        dot(46, 36, 3, 'fill-ink/30') +
        text(56, 34, 44) +
        dot(46, 52, 3, 'fill-ink/30') +
        text(56, 50, 60) +
        tint(38, 62, 84, 20) +
        dot(46, 72, 3, 'fill-signal') +
        on(56, 70, 50, 4, 2) +
        stroke('M12 36H26m-5 -4l5 4l-5 4'),
    '/orchestration/job':
        dot(30, 48, 20, 'fill-raised stroke-rule') +
        stroke('M30 34V48L40 54') +
        stroke('M60 48H152', 'stroke-ink/30') +
        on(64, 42, 18, 12) +
        on(98, 42, 18, 12) +
        rect(132, 42, 18, 12, 'fill-none stroke-signal'),
    '/orchestration/worker-files':
        box(10, 14, 140, 22) +
        text(20, 23, 40) +
        text(110, 23, 30) +
        rect(10, 60, 140, 22, 'fill-signal/15 stroke-signal', 4) +
        on(52, 69, 54, 4, 2) +
        arrowDown(46, 38, 58) +
        stroke('M112 58V38m-4 5l4 -5l4 5'),
    '/handlers':
        box(56, 32, 48, 32) +
        on(66, 46, 28, 5, 2.5) +
        stroke(
            'M56 40L36 24M56 56L36 72M104 40L124 24M104 56L124 72',
            'stroke-ink/40',
        ) +
        rect(12, 12, 24, 18, 'fill-signal/20 stroke-signal', 3) +
        rect(12, 66, 24, 18, 'fill-signal/20 stroke-signal', 3) +
        rect(124, 12, 24, 18, 'fill-signal/20 stroke-signal', 3) +
        rect(124, 66, 24, 18, 'fill-signal/20 stroke-signal', 3),
    '/handlers/rpc':
        box(10, 22, 52, 52) +
        text(18, 32, 30) +
        tint(18, 44, 36, 10, 5) +
        on(22, 47, 20, 4, 2) +
        text(18, 62, 24) +
        arrow(68, 42, 94) +
        stroke('M94 56H68m5 -4l-5 4l5 4', 'stroke-cool') +
        box(100, 22, 50, 52) +
        brace(112, 30, 36) +
        text(116, 46, 18) +
        brace(144, 30, 36, true),
    '/handlers/mount-paths':
        text(14, 22, 24) +
        stroke('M44 30l4 -10', 'stroke-ink/40') +
        text(52, 22, 30) +
        stroke('M88 30l4 -10', 'stroke-ink/40') +
        tint(96, 19, 44, 10, 3) +
        arrowDown(80, 38, 58) +
        rect(12, 62, 136, 24, 'fill-raised stroke-rule', 12) +
        text(24, 72, 22) +
        stroke('M52 78l4 -10', 'stroke-ink/40') +
        text(60, 72, 26) +
        stroke('M92 78l4 -10', 'stroke-ink/40') +
        on(100, 72, 34, 4, 2),
    '/handlers/headers':
        box(22, 10, 116, 76) +
        rect(32, 20, 22, 5, 'fill-cool', 2) +
        text(60, 20, 50) +
        rect(32, 34, 28, 5, 'fill-cool', 2) +
        text(66, 34, 40) +
        rect(32, 48, 18, 5, 'fill-cool', 2) +
        text(56, 48, 56) +
        tint(28, 58, 104, 14, 4) +
        rect(32, 63, 24, 5, 'fill-cool', 2) +
        on(62, 63, 46, 4, 2),
    '/handlers/openapi':
        box(10, 14, 30, 18) +
        box(10, 39, 30, 18) +
        box(10, 64, 30, 18) +
        arrow(46, 48, 64, 'stroke-ink/40') +
        fill('M72 8h52l16 16v64h-68z', 'fill-raised stroke-rule') +
        stroke('M124 8v16h16', 'stroke-rule') +
        rect(80, 30, 18, 5, 'fill-cool', 2) +
        rect(88, 42, 18, 5, 'fill-cool', 2) +
        text(110, 42, 20) +
        rect(88, 54, 18, 5, 'fill-cool', 2) +
        text(110, 54, 16) +
        rect(80, 68, 18, 5, 'fill-cool', 2) +
        text(102, 68, 24),
    '/handlers/mcp':
        fill(
            'M12 22h52a4 4 0 0 1 4 4v28a4 4 0 0 1 -4 4h-34l-10 10v-10h-8a4 4 0 0 1 -4 -4v-28a4 4 0 0 1 4 -4z',
            'fill-raised stroke-rule',
        ) +
        text(20, 32, 36) +
        text(20, 44, 24) +
        stroke('M72 40L98 22M72 40H98M72 40L98 58', 'stroke-ink/40') +
        rect(102, 14, 44, 16, 'fill-ink/10', 3) +
        on(102, 32, 44, 16, 3) +
        rect(102, 50, 44, 16, 'fill-ink/10', 3) +
        rect(110, 38, 26, 4, 'fill-paper', 2),
    '/middleware':
        rect(10, 8, 140, 80, 'fill-none stroke-ink/30', 10) +
        rect(26, 20, 108, 56, 'fill-none stroke-ink/50', 8) +
        rect(42, 32, 76, 32, 'fill-signal/20 stroke-signal', 6) +
        text(52, 46, 56),
    '/middleware/sharing':
        rect(56, 18, 48, 60, 'fill-signal/20 stroke-signal', 6) +
        text(66, 34, 28) +
        text(66, 48, 20) +
        dot(24, 40, 8, 'fill-ink/30') +
        fill('M10 72a14 14 0 0 1 28 0z', 'fill-ink/30') +
        dot(136, 40, 8, 'fill-ink/30') +
        fill('M122 72a14 14 0 0 1 28 0z', 'fill-ink/30') +
        arrow(106, 48, 124, 'stroke-ink/40'),
    '/middleware/middleware':
        arrow(8, 38, 40) +
        on(44, 18, 8, 60, 3) +
        arrow(56, 38, 80) +
        box(86, 14, 62, 68) +
        text(96, 26, 36) +
        text(96, 40, 44) +
        text(96, 54, 30) +
        stroke('M80 62H56M36 62H8m5 -4l-5 4l5 4', 'stroke-cool'),
    '/middleware/signed-in':
        dot(28, 32, 9, 'fill-ink/30') +
        fill('M12 70a16 16 0 0 1 32 0z', 'fill-ink/30') +
        arrow(52, 52, 74, 'stroke-ink/40') +
        stroke('M104 40v-8a12 12 0 0 1 24 0v8', 'stroke-signal') +
        rect(96, 40, 40, 32, 'fill-signal/20 stroke-signal', 4) +
        on(113, 50, 6, 12, 3) +
        cross(76, 44),
    '/middleware/authorize':
        dot(26, 30, 9, 'fill-signal') +
        fill('M10 68a16 16 0 0 1 32 0z', 'fill-signal') +
        tint(52, 18, 34, 10, 5) +
        on(52, 36, 34, 10, 5) +
        tint(52, 54, 34, 10, 5) +
        stroke('M92 41H106', 'stroke-ink/40') +
        rect(110, 34, 36, 14, 'fill-none stroke-signal', 7) +
        check(122, 64),
    '/middleware/trusted-identity':
        dot(18, 40, 7, 'fill-ink/30') +
        fill('M6 66a12 12 0 0 1 24 0z', 'fill-ink/30') +
        arrow(34, 52, 50, 'stroke-ink/40') +
        rect(56, 18, 30, 62, 'fill-raised stroke-signal', 4) +
        check(65, 46) +
        arrow(90, 52, 112) +
        rect(92, 36, 18, 8, 'fill-cool', 3) +
        box(118, 24, 32, 50) +
        dot(134, 40, 5, 'fill-signal') +
        text(124, 54, 20),
    '/middleware/read-only':
        box(30, 14, 56, 68) +
        text(40, 26, 36) +
        text(40, 40, 28) +
        text(40, 54, 36) +
        text(40, 68, 22) +
        arrow(94, 32, 134, 'stroke-cool') +
        stroke('M144 64H106m5 -4l-5 4l5 4', 'stroke-ink/30') +
        stroke('M98 52V76', 'stroke-bad'),
    '/middleware/csp':
        stroke(
            'M80 10l30 10v24c0 20 -14 32 -30 40c-16 -8 -30 -20 -30 -40v-24z',
        ) +
        angles(66, 36, 28) +
        on(76, 42, 8, 4, 2) +
        angles(10, 36, 24, 'stroke-ink/30') +
        cross(16, 62) +
        angles(126, 36, 24, 'stroke-ink/30') +
        cross(134, 62),
    '/ambients/request':
        rect(12, 26, 60, 44, 'fill-raised stroke-signal', 4) +
        stroke('M12 30l30 20l30 -20', 'stroke-signal') +
        stroke('M76 48L100 22M76 48H100M76 48L100 74', 'stroke-ink/30') +
        text(106, 20, 40) +
        text(106, 46, 30) +
        text(106, 72, 36),
    '/ambients/response':
        box(10, 14, 76, 68) +
        on(20, 24, 26, 10, 3) +
        text(20, 44, 52) +
        text(20, 56, 40) +
        text(20, 68, 48) +
        arrow(94, 48, 146),
    '/ambients/cookies':
        box(8, 26, 34, 44) +
        text(14, 38, 20) +
        box(118, 26, 34, 44) +
        rect(118, 26, 34, 10, 'fill-ink/10', 4) +
        text(124, 46, 20) +
        dot(80, 48, 18, 'fill-signal/20 stroke-signal') +
        dot(73, 42, 2.5, 'fill-signal') +
        dot(86, 44, 2.5, 'fill-signal') +
        dot(78, 56, 2.5, 'fill-signal') +
        stroke('M46 42H58M114 54H102', 'stroke-ink/40'),
    '/ambients/principal':
        box(24, 18, 112, 60) +
        rect(34, 28, 32, 40, 'fill-signal/20', 3) +
        dot(50, 42, 7, 'fill-signal') +
        fill('M38 66a12 12 0 0 1 24 0z', 'fill-signal') +
        rect(76, 32, 44, 6, 'fill-ink/50') +
        text(76, 46, 36) +
        text(76, 58, 28),
    '/ambients/login':
        box(10, 22, 58, 52) +
        rect(20, 34, 38, 10, 'fill-signal', 5) +
        text(20, 54, 30) +
        box(92, 22, 58, 52) +
        dot(121, 42, 8, 'fill-signal/20 stroke-signal') +
        text(106, 60, 30) +
        stroke('M70 40H90M90 56H70', 'stroke-signal'),
    '/ambients/passkey':
        box(24, 18, 112, 60) +
        dot(58, 48, 13, 'fill-signal/20 stroke-signal') +
        dot(54, 48, 3, 'fill-signal') +
        stroke('M71 48H112M100 48V57M110 48V55', 'stroke-signal'),
    '/ambients/config':
        box(10, 16, 100, 70) +
        text(20, 30, 30) +
        tint(64, 27, 36, 10, 5) +
        text(20, 48, 24) +
        on(64, 45, 36, 10, 5) +
        text(20, 66, 34) +
        tint(64, 63, 36, 10, 5) +
        rect(120, 10, 30, 16, 'fill-cool', 3) +
        stroke('M135 26V50H104', 'stroke-cool'),
    '/ambients/server':
        box(36, 12, 88, 20) +
        dot(48, 22, 3, 'fill-signal') +
        text(60, 20, 40) +
        box(36, 38, 88, 20) +
        dot(48, 48, 3, 'fill-signal') +
        text(60, 46, 50) +
        box(36, 64, 88, 20) +
        dot(48, 74, 3, 'fill-ink/30') +
        text(60, 72, 32),
    '/ambients/reachable':
        box(8, 34, 36, 28) +
        text(14, 46, 22) +
        stroke('M50 40H58M66 40H74M82 40H90M98 40H106', 'stroke-signal') +
        rect(112, 16, 38, 28, 'fill-signal/20 stroke-signal', 4) +
        check(125, 28) +
        stroke('M50 56H58M66 56H74M82 56H90', 'stroke-ink/30') +
        rect(112, 54, 38, 28, 'fill-ink/10', 4) +
        cross(127, 64),
    '/ambients/is-server':
        dot(20, 48, 5, 'fill-signal') +
        stroke('M26 48H44M44 48L64 26H74M44 48L64 70H74', 'stroke-ink/40') +
        stroke('M44 36l12 12l-12 12l-12 -12z') +
        box(80, 12, 66, 28) +
        dot(90, 26, 3, 'fill-signal') +
        text(98, 24, 38) +
        box(80, 56, 66, 28) +
        rect(80, 56, 66, 8, 'fill-ink/10', 4) +
        text(90, 72, 40),
    '/ambients/build':
        box(10, 30, 50, 36) +
        text(18, 46, 34) +
        stroke('M60 48H76M76 48L94 26H104M76 48L94 70H104', 'stroke-ink/40') +
        box(104, 12, 46, 28) +
        dot(114, 26, 3, 'fill-signal') +
        box(104, 56, 46, 28) +
        dot(114, 70, 3, 'fill-ink/40'),
    '/ambients/is-dev':
        box(10, 30, 50, 36) +
        text(18, 46, 34) +
        stroke('M60 48H96', 'stroke-ink/40') +
        box(96, 30, 54, 36) +
        dot(108, 48, 3, 'fill-signal') +
        text(116, 46, 26),
    '/ambients/abort-signal':
        rect(14, 44, 132, 8, 'fill-ink/10', 4) +
        on(14, 44, 70, 8, 4) +
        rect(86, 28, 8, 40, 'fill-bad', 3),
    '/app/lifecycle':
        stroke('M22 60H138', 'stroke-ink/30') +
        dot(16, 60, 6, 'fill-signal') +
        rect(138, 54, 12, 12, 'fill-signal', 2) +
        stroke('M48 60V40M80 60V40M112 60V40', 'stroke-ink/30') +
        box(36, 22, 24, 18) +
        check(42, 31) +
        box(68, 22, 24, 18) +
        rect(74, 29, 12, 4, 'fill-warm', 2) +
        box(100, 22, 24, 18) +
        cross(108, 27) +
        dot(48, 60, 3, 'fill-ink/40') +
        dot(80, 60, 3, 'fill-ink/40') +
        dot(112, 60, 3, 'fill-ink/40'),
    '/app/create-app':
        rect(10, 12, 140, 72, 'fill-none stroke-rule', 6) +
        text(20, 26, 40) +
        text(20, 38, 30) +
        text(20, 50, 36) +
        arrow(64, 40, 86) +
        stroke('M86 56H64m5 -4l-5 4l5 4', 'stroke-ink/40') +
        rect(94, 24, 46, 46, 'fill-signal/15 stroke-signal', 4) +
        on(102, 34, 30, 6) +
        text(102, 46, 24) +
        text(102, 56, 18),
    '/app/environment':
        box(14, 14, 132, 68) +
        rect(24, 26, 32, 6, 'fill-cool') +
        stroke('M62 27h6M62 31h6', 'stroke-ink/40') +
        text(74, 27, 40) +
        rect(24, 45, 24, 6, 'fill-cool') +
        stroke('M54 46h6M54 50h6', 'stroke-ink/40') +
        on(66, 46, 56, 5) +
        rect(24, 64, 38, 6, 'fill-cool') +
        stroke('M68 65h6M68 69h6', 'stroke-ink/40') +
        text(80, 65, 30),
    '/app/on-start':
        stroke('M14 84H146', 'stroke-ink/20') +
        dot(40, 84, 4, 'fill-signal') +
        fill('M28 14l26 16l-26 16z', 'fill-signal') +
        rect(16, 58, 48, 10, 'fill-signal/20', 5) +
        on(16, 58, 34, 10, 5) +
        stroke('M146 63H76m5 -4l-5 4l5 4', 'stroke-ink/40') +
        box(96, 18, 50, 28) +
        text(104, 30, 32),
    '/app/on-stop':
        stroke('M14 84H146', 'stroke-ink/20') +
        dot(138, 84, 4, 'fill-signal') +
        rect(114, 14, 30, 30, 'fill-signal', 3) +
        rect(14, 22, 26, 8, 'fill-ink/30', 4) +
        rect(30, 38, 40, 8, 'fill-ink/20', 4) +
        rect(56, 54, 34, 8, 'fill-ink/10', 4) +
        on(104, 58, 40, 10, 5),
    '/app/on-error':
        stroke('M14 84H146', 'stroke-ink/20') +
        dot(88, 84, 4, 'fill-bad') +
        box(12, 16, 56, 52) +
        text(22, 28, 36) +
        stroke('M22 52l8 -10l6 8l8 -12l8 10', 'stroke-bad') +
        arrow(74, 42, 96) +
        rect(102, 16, 46, 52, 'fill-signal/15 stroke-signal', 4) +
        on(110, 26, 30, 6) +
        rect(110, 40, 22, 5, 'fill-bad', 2) +
        text(110, 54, 26),
    '/app/on-refusal':
        stroke('M14 84H146', 'stroke-ink/20') +
        dot(74, 84, 4, 'fill-signal') +
        box(10, 12, 64, 58) +
        rect(10, 12, 64, 12, 'fill-ink/10', 4) +
        dot(18, 18, 2, 'fill-ink/30') +
        dot(25, 18, 2, 'fill-ink/30') +
        dot(42, 50, 9, 'fill-signal/20 stroke-signal') +
        arrow(80, 30, 110, 'stroke-ink/40') +
        stroke('M110 54H80m5 -4l-5 4l5 4') +
        box(116, 22, 34, 40) +
        stroke('M127 36l6 -6h8l6 6v8l-6 6h-8l-6 -6z', 'stroke-bad'),
    '/app/on-config':
        stroke('M14 84H146', 'stroke-ink/20') +
        dot(20, 84, 4, 'fill-signal') +
        brace(28, 10, 62) +
        rect(36, 18, 22, 6, 'fill-cool') +
        text(64, 19, 34) +
        rect(36, 38, 22, 6, 'fill-cool') +
        rect(64, 39, 34, 4, 'fill-ink/15', 2) +
        on(64, 46, 34, 4, 2) +
        rect(36, 58, 22, 6, 'fill-cool') +
        text(64, 59, 26) +
        brace(108, 10, 62, true) +
        check(122, 40),
    '/app/on-health':
        stroke('M14 84H146', 'stroke-ink/20') +
        dot(116, 84, 4, 'fill-signal') +
        box(30, 8, 100, 64) +
        text(42, 18, 46) +
        text(42, 30, 60) +
        text(42, 42, 38) +
        tint(36, 52, 88, 14) +
        stroke('M44 59h8M48 55v8') +
        on(58, 57, 44, 4, 2),
    '/app/allow-snapshot':
        stroke('M14 84H146', 'stroke-ink/20') +
        dot(80, 84, 4, 'fill-signal') +
        box(14, 14, 52, 56) +
        text(22, 26, 34) +
        text(22, 38, 28) +
        text(22, 50, 34) +
        arrow(70, 42, 90) +
        box(94, 14, 52, 56) +
        tint(100, 20, 40, 44) +
        text(104, 30, 30) +
        text(104, 42, 24),
    '/app/allow-release':
        stroke('M14 84H146', 'stroke-ink/20') +
        dot(96, 84, 4, 'fill-signal') +
        box(14, 22, 44, 40) +
        tint(20, 28, 32, 10) +
        text(20, 50, 26) +
        arrow(62, 42, 86) +
        box(90, 14, 56, 56) +
        text(98, 26, 36) +
        text(98, 38, 28) +
        stroke('M104 54l6 6 12-12'),
    '/app/allow-install':
        stroke('M14 84H146', 'stroke-ink/20') +
        dot(112, 84, 4, 'fill-signal') +
        box(14, 14, 56, 56) +
        text(22, 26, 36) +
        text(22, 38, 28) +
        stroke('M36 54l6 6 12-12') +
        arrow(74, 42, 98) +
        box(102, 22, 44, 40) +
        tint(108, 28, 32, 10) +
        text(108, 50, 26),
    '/app/allow-update':
        stroke('M14 84H146', 'stroke-ink/20') +
        dot(80, 84, 4, 'fill-signal') +
        box(14, 14, 40, 56) +
        text(22, 26, 22) +
        text(22, 38, 16) +
        arrow(60, 42, 98) +
        box(104, 14, 40, 56) +
        tint(110, 20, 28, 12) +
        text(112, 42, 22) +
        stroke('M114 54l6 6 12-12'),
    '/app/on-principal':
        stroke('M14 84H146', 'stroke-ink/20') +
        dot(60, 84, 4, 'fill-signal') +
        dot(36, 40, 20, 'fill-warm/30') +
        dot(28, 34, 3, 'fill-warm') +
        dot(42, 32, 2.5, 'fill-warm') +
        dot(40, 48, 3, 'fill-warm') +
        arrow(64, 40, 88) +
        dot(118, 30, 10, 'fill-signal') +
        fill('M98 66a20 16 0 0 1 40 0z', 'fill-signal'),
    '/app/on-agent-arguments':
        stroke('M14 84H146', 'stroke-ink/20') +
        dot(48, 84, 4, 'fill-signal') +
        rect(10, 14, 140, 52, 'fill-paper stroke-rule', 4) +
        stroke('M20 34l6 5l-6 5', 'stroke-ink/50') +
        text(32, 37, 40) +
        stroke('M78 39h6M88 39h6', 'stroke-ink/50') +
        on(100, 36, 22, 6) +
        on(126, 36, 16, 6),
    '/app/on-report':
        stroke('M14 84H146', 'stroke-ink/20') +
        dot(102, 84, 4, 'fill-signal') +
        fill('M14 10h32l12 12v50h-44z', 'fill-raised stroke-rule') +
        stroke('M46 10v12h12', 'stroke-rule') +
        text(22, 32, 28) +
        text(22, 44, 22) +
        text(22, 56, 28) +
        arrow(64, 40, 86) +
        box(92, 10, 58, 62) +
        on(98, 16, 46, 12) +
        text(102, 36, 36) +
        text(102, 48, 28) +
        text(102, 60, 34),
    '/app/on-launcher':
        stroke('M14 84H146', 'stroke-ink/20') +
        dot(28, 84, 4, 'fill-signal') +
        box(34, 6, 92, 68) +
        dot(42, 13, 2.5, 'fill-bad') +
        dot(50, 13, 2.5, 'fill-warm') +
        dot(58, 13, 2.5, 'fill-good') +
        rect(52, 28, 56, 10, 'fill-paper stroke-rule', 3) +
        rect(52, 44, 56, 10, 'fill-paper stroke-rule', 3) +
        on(64, 60, 32, 8, 4),
    '/ai':
        box(10, 12, 62, 22) +
        text(18, 21, 40) +
        rect(36, 42, 62, 22, 'fill-signal/15 stroke-signal', 4) +
        on(44, 51, 36, 4, 2) +
        stroke('M98 53H112V22H118M112 53H118M112 53V80H118', 'stroke-ink/40') +
        box(120, 14, 30, 16) +
        box(120, 45, 30, 16) +
        box(120, 72, 30, 16),
    '/ai/assistant':
        box(74, 8, 76, 20) +
        text(82, 16, 52) +
        rect(10, 36, 108, 52, 'fill-signal/15 stroke-signal', 4) +
        text(20, 46, 80) +
        rect(20, 56, 40, 10, 'fill-cool/30', 5) +
        text(20, 74, 56) +
        on(80, 72, 2, 8, 1),
    '/ai/results-of':
        box(10, 8, 60, 80) +
        text(18, 16, 40) +
        on(18, 28, 24, 6) +
        text(18, 42, 34) +
        on(18, 54, 24, 6) +
        text(18, 68, 40) +
        arrow(76, 48, 96) +
        rect(104, 24, 44, 16, 'fill-raised stroke-signal', 4) +
        rect(110, 30, 20, 4, 'fill-cool', 2) +
        rect(104, 56, 44, 16, 'fill-raised stroke-signal', 4) +
        rect(110, 62, 26, 4, 'fill-cool', 2),
    '/ai/assistant-message':
        text(10, 22, 44) +
        fill('M10 42h20l8 8v26h-28z', 'fill-raised stroke-rule') +
        rect(16, 58, 16, 12, 'fill-signal/40', 2) +
        arrow(62, 48, 82) +
        rect(90, 10, 60, 76, 'fill-raised stroke-signal', 4) +
        rect(98, 18, 44, 16, 'fill-signal/20', 3) +
        text(102, 24, 30) +
        rect(98, 40, 44, 38, 'fill-signal/20', 3) +
        fill('M102 74L114 58L122 66L128 60L138 74Z', 'fill-signal/50'),
    '/ai/attachable':
        fill('M14 26h22l8 8v34h-30z', 'fill-signal/20 stroke-signal') +
        rect(20, 50, 18, 12, 'fill-signal/50', 2) +
        fill('M58 26h22l8 8v34h-30z', 'fill-signal/20 stroke-signal') +
        text(64, 44, 16) +
        text(64, 54, 12) +
        fill('M102 26h22l8 8v34h-30z', 'fill-none stroke-ink/20') +
        rect(108, 46, 18, 10, 'fill-ink/10', 2) +
        check(22, 80) +
        check(66, 80) +
        cross(113, 77, 'stroke-ink/30'),
    '/ai/agent':
        rect(10, 36, 46, 24, 'fill-signal/15 stroke-signal', 4) +
        on(18, 46, 30, 4, 2) +
        stroke('M56 48H72M72 48V24H90M72 48V72H90', 'stroke-ink/40') +
        stroke(
            'M98 34a10 10 0 0 1 4 -18a14 14 0 0 1 26 2a9 9 0 0 1 2 16z',
            'stroke-ink/50',
        ) +
        rect(94, 58, 54, 28, 'fill-paper stroke-rule', 4) +
        stroke('M102 67l5 4l-5 4', 'stroke-ink/50') +
        text(112, 70, 26),
    '/ai/pairing':
        box(8, 20, 56, 56) +
        rect(8, 20, 56, 12, 'fill-ink/10', 4) +
        dot(15, 26, 2, 'fill-ink/30') +
        dot(22, 26, 2, 'fill-ink/30') +
        text(16, 44, 36) +
        text(16, 56, 26) +
        rect(96, 20, 56, 56, 'fill-paper stroke-rule', 4) +
        stroke('M104 34l5 4l-5 4', 'stroke-ink/50') +
        text(114, 37, 28) +
        stroke('M64 48H96') +
        dot(80, 48, 7, 'fill-signal'),
    '/native-app':
        box(12, 18, 56, 60) +
        rect(12, 18, 56, 10, 'fill-warm/30', 4) +
        text(20, 38, 36) +
        text(20, 48, 28) +
        text(20, 58, 40) +
        arrow(74, 48, 92) +
        rect(100, 26, 44, 44, 'fill-signal/15 stroke-signal', 10) +
        check(116, 48),
    '/rust':
        box(12, 18, 56, 60) +
        text(20, 32, 36) +
        text(20, 44, 28) +
        tint(20, 56, 40, 8, 2) +
        arrow(74, 48, 92) +
        rect(100, 26, 44, 44, 'fill-signal/15 stroke-signal', 10) +
        dot(122, 48, 8, 'fill-none stroke-signal') +
        stroke('M122 33v6M122 57v6M107 48h6M131 48h6'),
    '/native-app/native':
        box(14, 10, 132, 76) +
        tint(14, 10, 132, 18, 4) +
        dot(24, 19, 2.5, 'fill-bad') +
        dot(32, 19, 2.5, 'fill-warm') +
        dot(40, 19, 2.5, 'fill-good') +
        on(70, 17, 40, 4, 2) +
        text(26, 44, 64) +
        text(26, 56, 72) +
        text(26, 68, 60) +
        stroke(
            'M120 54v20M110 64h20M116 58l4 -4l4 4M116 70l4 4l4 -4M114 60l-4 4l4 4M126 60l4 4l-4 4',
            'stroke-ink/40',
        ),
    '/native-app/pending-update':
        box(14, 10, 132, 76) +
        rect(14, 10, 132, 14, 'fill-ink/10', 4) +
        dot(24, 17, 2.5, 'fill-ink/30') +
        dot(32, 17, 2.5, 'fill-ink/30') +
        dot(40, 17, 2.5, 'fill-ink/30') +
        text(26, 36, 70) +
        text(26, 48, 54) +
        rect(26, 60, 108, 18, 'fill-signal/20', 9) +
        on(34, 67, 50, 4, 2) +
        rect(100, 63, 28, 12, 'fill-signal', 6),
    '/native-app/refused-update':
        box(14, 10, 132, 76) +
        rect(14, 10, 132, 14, 'fill-ink/10', 4) +
        dot(24, 17, 2.5, 'fill-ink/30') +
        dot(32, 17, 2.5, 'fill-ink/30') +
        dot(40, 17, 2.5, 'fill-ink/30') +
        text(26, 36, 70) +
        text(26, 48, 54) +
        rect(26, 58, 108, 22, 'fill-signal/20', 4) +
        dot(36, 69, 4, 'fill-signal') +
        on(46, 63, 64, 4, 2) +
        text(46, 72, 48),
    '/native-app/on-menu':
        rect(8, 12, 144, 14, 'fill-raised stroke-rule', 3) +
        text(16, 17, 14) +
        text(38, 17, 18) +
        on(62, 14, 26, 10) +
        text(96, 17, 16) +
        box(62, 28, 64, 58) +
        text(70, 38, 40) +
        text(70, 50, 30) +
        text(70, 62, 44) +
        text(70, 74, 34),
    '/native-app/menu-item':
        box(26, 8, 108, 80) +
        text(36, 18, 50) +
        text(36, 32, 40) +
        stroke('M34 44H126', 'stroke-rule') +
        on(30, 50, 100, 16, 3) +
        rect(38, 56, 44, 4, 'fill-paper', 2) +
        rect(106, 56, 16, 4, 'fill-paper', 2) +
        text(36, 76, 46) +
        rect(106, 76, 16, 4, 'fill-ink/10', 2),
    '/operating/log':
        rect(14, 14, 18, 6, 'fill-cool', 3) +
        text(38, 15, 70) +
        rect(14, 30, 18, 6, 'fill-cool', 3) +
        text(38, 31, 90) +
        rect(14, 46, 18, 6, 'fill-warm', 3) +
        text(38, 47, 60) +
        rect(14, 62, 18, 6, 'fill-bad', 3) +
        on(38, 63, 84, 4, 2) +
        rect(14, 78, 18, 6, 'fill-cool', 3) +
        text(38, 79, 50),
    '/operating/report':
        box(16, 6, 128, 84) +
        rect(26, 16, 80, 10, 'fill-paper stroke-rule', 3) +
        rect(26, 32, 108, 24, 'fill-paper stroke-rule', 3) +
        text(32, 38, 50) +
        rect(26, 62, 4, 4, 'fill-bad', 2) +
        rect(34, 62, 60, 3, 'fill-ink/15', 1.5) +
        rect(26, 70, 4, 4, 'fill-cool', 2) +
        rect(34, 70, 44, 3, 'fill-ink/15', 1.5) +
        on(108, 72, 28, 12, 6),
    '/operating/trace':
        stroke('M14 12V86', 'stroke-ink/20') +
        on(14, 14, 132, 10, 3) +
        rect(24, 30, 66, 10, 'fill-signal/50') +
        rect(34, 46, 30, 10, 'fill-signal/30') +
        rect(96, 46, 44, 10, 'fill-signal/50') +
        rect(104, 62, 24, 10, 'fill-signal/30') +
        rect(70, 78, 18, 8, 'fill-signal/30'),
    '/operating/health':
        stroke('M12 52H50L58 30L70 74L80 20L90 64L98 52H148') +
        dot(148, 52, 4, 'fill-signal'),
    '/testing/mount':
        box(10, 30, 44, 36) +
        angles(18, 40, 28) +
        arrow(60, 48, 78) +
        box(84, 14, 66, 68) +
        text(94, 26, 40) +
        text(94, 38, 30) +
        on(94, 54, 36, 12) +
        fill('M122 60v15l4 -4l3 6l3 -1.5l-3 -6h6z', 'fill-ink/80'),
    '/testing/settled':
        stroke('M24 13a7 7 0 1 1 -7 7') +
        stroke('M24 41a7 7 0 1 1 -7 7') +
        stroke('M24 69a7 7 0 1 1 -7 7') +
        brace(48, 10, 76, true) +
        arrow(62, 48, 84) +
        dot(114, 48, 22, 'fill-signal/20') +
        stroke('M103 48l7 7l14 -15'),
    '/testing/login-as':
        box(10, 26, 50, 44) +
        text(18, 38, 30) +
        on(18, 52, 34, 10) +
        arrow(66, 48, 86) +
        box(92, 26, 50, 44) +
        dot(117, 48, 12, 'fill-signal/20') +
        stroke('M111 48l5 5l9 -10'),
    '/testing/flush-sync':
        dot(16, 48, 7, 'fill-signal') +
        stroke('M26 48H36', 'stroke-ink/40') +
        tint(40, 22, 32, 14) +
        fill('M46 25v8l6 -4z', 'fill-signal') +
        tint(40, 41, 32, 14) +
        fill('M46 44v8l6 -4z', 'fill-signal') +
        tint(40, 60, 32, 14) +
        fill('M46 63v8l6 -4z', 'fill-signal') +
        stroke('M80 40l8 8l-8 8M90 40l8 8l-8 8') +
        box(106, 20, 44, 56) +
        text(114, 30, 28) +
        on(114, 44, 30, 8) +
        text(114, 60, 22),
    '/harness/measure/measure':
        rect(12, 16, 26, 14, 'fill-paper stroke-rule') +
        stroke('M25 30V74M25 50H40M25 74H40', 'stroke-rule') +
        rect(40, 43, 26, 14, 'fill-paper stroke-signal') +
        rect(40, 67, 26, 14, 'fill-paper stroke-rule') +
        arrow(74, 48, 90) +
        text(98, 28, 14) +
        on(116, 26, 32, 8) +
        text(98, 46, 14) +
        rect(116, 44, 20, 8, 'fill-ink/30') +
        text(98, 64, 14) +
        rect(116, 62, 10, 8, 'fill-ink/30'),
    '/harness/measure/published-by':
        box(10, 12, 72, 72) +
        text(18, 24, 26) +
        rect(52, 22, 22, 8, 'fill-ink/30') +
        tint(14, 38, 64, 20) +
        text(18, 46, 26) +
        on(52, 44, 22, 8) +
        text(18, 68, 26) +
        rect(52, 66, 14, 8, 'fill-ink/30') +
        arrow(88, 48, 106) +
        box(112, 32, 38, 32) +
        on(120, 44, 22, 8),
    '/harness/measure/published-work-key':
        dot(26, 48, 10, 'fill-none stroke-signal') +
        stroke('M36 48H68M60 48v8M66 48v6') +
        box(76, 16, 74, 64) +
        text(86, 28, 20) +
        on(112, 26, 28, 8) +
        text(86, 46, 20) +
        tint(112, 44, 20, 8) +
        text(86, 64, 20) +
        tint(112, 62, 24, 8),
    '/harness/measure/time':
        dot(36, 54, 22, 'fill-raised stroke-rule') +
        rect(32, 25, 8, 5, 'fill-ink/40', 2) +
        stroke('M36 54V40') +
        dot(36, 54, 2.5, 'fill-signal') +
        on(72, 20, 52, 9) +
        rect(72, 36, 66, 9, 'fill-cool') +
        on(72, 52, 48, 9) +
        rect(72, 68, 70, 9, 'fill-cool'),
    '/harness/measure/patch-set':
        box(16, 8, 128, 80) +
        on(26, 18, 8, 8, 2) +
        rect(42, 20, 26, 4, 'fill-cool', 2) +
        dot(73, 22, 1.5, 'fill-ink/50') +
        text(78, 20, 40) +
        on(26, 36, 8, 8, 2) +
        rect(42, 38, 20, 4, 'fill-cool', 2) +
        dot(67, 40, 1.5, 'fill-ink/50') +
        text(72, 38, 50) +
        on(26, 54, 8, 8, 2) +
        rect(42, 56, 26, 4, 'fill-cool', 2) +
        dot(73, 58, 1.5, 'fill-ink/50') +
        text(78, 56, 30) +
        on(26, 72, 8, 8, 2) +
        rect(42, 74, 32, 4, 'fill-cool', 2) +
        dot(79, 76, 1.5, 'fill-ink/50') +
        text(84, 74, 36),
    '/harness/preload':
        arrowDown(80, 4, 22) +
        box(20, 26, 120, 64) +
        rect(34, 34, 24, 12, 'fill-paper stroke-rule') +
        stroke('M46 46V76M46 58H62M46 76H62', 'stroke-rule') +
        rect(62, 52, 24, 12, 'fill-paper stroke-rule') +
        rect(62, 70, 24, 12, 'fill-paper stroke-rule') +
        dot(58, 34, 3, 'fill-signal') +
        dot(86, 52, 3, 'fill-signal') +
        dot(86, 70, 3, 'fill-signal') +
        text(102, 44, 26) +
        text(102, 56, 20),
    '/harness/engine/trace-op':
        box(10, 6, 140, 42) +
        rect(10, 6, 140, 11, 'fill-ink/10', 4) +
        dot(18, 11.5, 2, 'fill-ink/30') +
        dot(25, 11.5, 2, 'fill-ink/30') +
        text(20, 26, 70) +
        text(20, 36, 50) +
        on(10, 58, 34, 12, 2) +
        rect(46, 58, 22, 12, 'fill-warm', 2) +
        rect(70, 58, 36, 12, 'fill-cool', 2) +
        rect(108, 58, 20, 12, 'fill-good', 2) +
        rect(10, 78, 118, 6, 'fill-ink/20', 3),
    '/harness/engine/shares':
        stroke('M56 38v-6h28v6') +
        rect(12, 44, 136, 16, 'fill-ink/15', 4) +
        on(56, 44, 28, 16, 0) +
        stroke('M12 68v6h136v-6', 'stroke-ink/40'),
    '/harness/engine/measures-named':
        on(12, 12, 18, 12, 2) +
        rect(32, 12, 26, 12, 'fill-ink/20', 2) +
        on(60, 12, 26, 12, 2) +
        rect(88, 12, 18, 12, 'fill-ink/20', 2) +
        on(108, 12, 14, 12, 2) +
        rect(124, 12, 24, 12, 'fill-ink/20', 2) +
        dot(22, 46, 2, 'fill-ink/40') +
        on(30, 42, 18, 8) +
        text(54, 44, 40) +
        dot(22, 62, 2, 'fill-ink/40') +
        on(30, 58, 26, 8) +
        text(62, 60, 30) +
        dot(22, 78, 2, 'fill-ink/40') +
        on(30, 74, 14, 8) +
        text(50, 76, 36),
    '/harness/engine/duration-of':
        on(12, 12, 18, 12, 2) +
        rect(32, 12, 26, 12, 'fill-ink/20', 2) +
        on(60, 12, 26, 12, 2) +
        rect(88, 12, 18, 12, 'fill-ink/20', 2) +
        on(108, 12, 14, 12, 2) +
        rect(124, 12, 24, 12, 'fill-ink/20', 2) +
        arrowDown(80, 32, 50) +
        on(51, 58, 58, 14, 2) +
        stroke('M69 58v14M95 58v14', 'stroke-paper') +
        stroke('M51 80v4h58v-4', 'stroke-ink/40'),
    '/harness/server/bytes':
        rect(16, 26, 14, 24, 'fill-ink/20', 2) +
        rect(32, 26, 14, 24, 'fill-ink/20', 2) +
        rect(48, 26, 14, 24, 'fill-ink/20', 2) +
        rect(64, 26, 14, 24, 'fill-ink/20', 2) +
        rect(80, 26, 14, 24, 'fill-ink/20', 2) +
        rect(96, 26, 14, 24, 'fill-ink/20', 2) +
        rect(112, 26, 14, 24, 'fill-ink/20', 2) +
        rect(128, 26, 14, 24, 'fill-ink/20', 2) +
        stroke('M16 64H142M21 60l-5 4l5 4M137 60l5 4l-5 4'),
    '/harness/server/ticks':
        dot(16, 48, 6, 'fill-signal') +
        stroke('M24 48H36', 'stroke-ink/30') +
        turn(50, 48, 8, 'stroke-ink/40') +
        stroke('M62 48H70', 'stroke-ink/30') +
        turn(84, 48, 8, 'stroke-ink/40') +
        stroke('M96 48H104', 'stroke-ink/30') +
        turn(118, 48, 8, 'stroke-ink/40') +
        dot(144, 48, 8, 'fill-signal/20') +
        stroke('M139 48l3 3l6 -7'),
    '/harness/server/stalls':
        stroke('M12 48H148', 'stroke-ink/30') +
        dot(24, 48, 4, 'fill-ink/40') +
        dot(36, 48, 4, 'fill-ink/40') +
        rect(48, 38, 60, 20, 'fill-signal/20', 2) +
        dot(120, 48, 4, 'fill-ink/40') +
        dot(132, 48, 4, 'fill-ink/40') +
        stroke('M48 30H108M52 26l-4 4l4 4M104 26l4 4l-4 4'),
    '/harness/server/retained':
        box(8, 18, 60, 60) +
        rect(16, 26, 12, 12, 'fill-ink/20', 2) +
        rect(32, 26, 12, 12, 'fill-ink/20', 2) +
        rect(48, 26, 12, 12, 'fill-ink/20', 2) +
        rect(16, 42, 12, 12, 'fill-ink/20', 2) +
        rect(32, 42, 12, 12, 'fill-ink/20', 2) +
        rect(48, 42, 12, 12, 'fill-ink/20', 2) +
        arrow(72, 48, 88) +
        box(92, 18, 60, 60) +
        rect(100, 26, 12, 12, 'fill-ink/20', 2) +
        rect(116, 26, 12, 12, 'fill-ink/20', 2) +
        rect(132, 26, 12, 12, 'fill-ink/20', 2) +
        rect(100, 42, 12, 12, 'fill-ink/20', 2) +
        rect(116, 42, 12, 12, 'fill-ink/20', 2) +
        rect(132, 42, 12, 12, 'fill-ink/20', 2) +
        on(100, 58, 12, 12, 2) +
        on(116, 58, 12, 12, 2),
    '/harness/server/retained-per-run':
        stroke('M12 82H148', 'stroke-ink/30') +
        rect(22, 70, 20, 10, 'fill-ink/20', 2) +
        on(22, 58, 20, 10, 2) +
        rect(54, 70, 20, 10, 'fill-ink/20', 2) +
        on(54, 58, 20, 10, 2) +
        on(54, 46, 20, 10, 2) +
        rect(86, 70, 20, 10, 'fill-ink/20', 2) +
        on(86, 58, 20, 10, 2) +
        on(86, 46, 20, 10, 2) +
        on(86, 34, 20, 10, 2) +
        rect(118, 70, 20, 10, 'fill-ink/20', 2) +
        on(118, 58, 20, 10, 2) +
        on(118, 46, 20, 10, 2) +
        on(118, 34, 20, 10, 2) +
        on(118, 22, 20, 10, 2) +
        stroke('M32 52L128 14', 'stroke-ink/40 [stroke-dasharray:3_3]'),
    '/harness/server/closures':
        on(14, 18, 26, 12) +
        stroke('M40 24H58', 'stroke-ink/40') +
        rect(58, 12, 88, 24, 'fill-signal/10 stroke-signal', 4) +
        dot(72, 24, 3, 'fill-ink/30') +
        dot(84, 24, 3, 'fill-ink/30') +
        dot(96, 24, 3, 'fill-ink/30') +
        on(14, 62, 26, 12) +
        stroke('M40 68H58', 'stroke-ink/40') +
        rect(58, 56, 88, 24, 'fill-signal/10 stroke-signal', 4) +
        dot(72, 68, 3, 'fill-ink/30') +
        dot(84, 68, 3, 'fill-ink/30'),
    '/harness/report/batch':
        tint(12, 14, 64, 22) +
        stroke(
            'M20 19v12M28 19v12M36 19v12M44 19v12M52 19v12M60 19v12M68 19v12',
        ) +
        rect(84, 14, 64, 22, 'fill-cool/20', 3) +
        stroke(
            'M92 19v12M100 19v12M108 19v12M116 19v12M124 19v12M132 19v12M140 19v12',
            'stroke-cool',
        ) +
        rect(12, 44, 64, 22, 'fill-cool/20', 3) +
        stroke(
            'M20 49v12M28 49v12M36 49v12M44 49v12M52 49v12M60 49v12M68 49v12',
            'stroke-cool',
        ) +
        tint(84, 44, 64, 22) +
        stroke(
            'M92 49v12M100 49v12M108 49v12M116 49v12M124 49v12M132 49v12M140 49v12',
        ) +
        rect(12, 74, 136, 10, 'fill-ink/10', 2) +
        stroke('M12 79H148', 'stroke-ink/40 [stroke-dasharray:4_4]'),
    '/harness/report/ratio':
        on(18, 26, 44, 10) +
        stroke('M12 48H104', 'stroke-ink/50') +
        rect(18, 60, 80, 10, 'fill-cool') +
        stroke('M112 44h10M112 52h10', 'stroke-ink/50') +
        tint(128, 40, 24, 16, 8) +
        on(134, 46, 12, 4, 2),
    '/harness/report/claim-of':
        on(12, 32, 22, 6) +
        stroke('M10 46H52', 'stroke-ink/50') +
        rect(12, 54, 38, 6, 'fill-cool', 3) +
        arrow(58, 46, 76) +
        box(82, 16, 68, 64) +
        text(90, 26, 40) +
        tint(86, 38, 60, 16) +
        on(92, 44, 16, 4, 2) +
        text(112, 44, 26) +
        text(90, 64, 34),
    '/harness/report/emulated-dom':
        rect(12, 18, 26, 14, 'fill-none stroke-ink/40 [stroke-dasharray:3_3]') +
        stroke(
            'M25 32V74M25 52H40M25 74H40',
            'stroke-ink/30 [stroke-dasharray:3_3]',
        ) +
        rect(40, 45, 26, 14, 'fill-none stroke-ink/40 [stroke-dasharray:3_3]') +
        rect(40, 67, 26, 14, 'fill-none stroke-ink/40 [stroke-dasharray:3_3]') +
        dot(116, 54, 22, 'fill-raised stroke-rule') +
        rect(112, 25, 8, 5, 'fill-ink/40', 2) +
        stroke('M116 54V40', 'stroke-ink/50') +
        stroke('M92 82L140 26', 'stroke-bad'),
    '/harness/report/thresholds':
        stroke('M12 76H148', 'stroke-ink/30') +
        on(12, 26, 30, 10) +
        rect(12, 46, 74, 10, 'fill-ink/30') +
        stroke('M56 14V82', 'stroke-warm') +
        stroke('M124 14V82', 'stroke-bad'),
    '/harness/gate/gate':
        box(12, 12, 104, 28) +
        text(22, 24, 60) +
        check(126, 25) +
        box(12, 56, 104, 28) +
        turn(30, 70, 7, 'stroke-ink/50') +
        text(44, 68, 46) +
        cross(124, 66) +
        rect(138, 66, 14, 8, 'fill-bad', 2),
    '/harness/gate/spawned':
        box(10, 26, 50, 44) +
        text(18, 38, 30) +
        text(18, 50, 22) +
        arrow(64, 48, 82) +
        rect(88, 32, 38, 32, 'fill-raised stroke-signal', 4) +
        on(96, 46, 22, 4, 2) +
        stroke('M140 14V82', 'stroke-bad [stroke-dasharray:4_4]') +
        dot(140, 14, 3, 'fill-bad'),
    '/harness/gate/at-most':
        stroke('M12 82H148', 'stroke-ink/30') +
        rect(22, 48, 18, 34, 'fill-signal/40', 2) +
        rect(52, 38, 18, 44, 'fill-signal/40', 2) +
        rect(82, 16, 18, 66, 'fill-bad', 2) +
        rect(112, 54, 18, 28, 'fill-signal/40', 2) +
        stroke('M12 30H148', 'stroke-ink/60 [stroke-dasharray:4_4]'),
    '/harness/gate/in-a-fresh-process':
        box(8, 20, 58, 56) +
        rect(16, 28, 18, 10, 'fill-paper stroke-rule', 2) +
        stroke('M25 38V64M25 52H38M25 64H38', 'stroke-rule') +
        rect(38, 47, 18, 10, 'fill-paper stroke-rule', 2) +
        rect(38, 60, 18, 10, 'fill-paper stroke-rule', 2) +
        arrow(70, 48, 88) +
        rect(94, 20, 58, 56, 'fill-raised stroke-signal', 4) +
        text(102, 32, 36) +
        text(102, 44, 28) +
        text(102, 56, 40),
    '/harness/rows/in-scope':
        rect(16, 8, 36, 5, 'fill-ink/50', 2) +
        text(28, 18, 70) +
        tint(10, 30, 140, 32) +
        rect(16, 34, 36, 5, 'fill-signal', 2) +
        dot(22, 46, 2, 'fill-signal') +
        text(28, 44, 80) +
        dot(22, 56, 2, 'fill-signal') +
        text(28, 54, 64) +
        rect(16, 72, 36, 5, 'fill-ink/50', 2) +
        text(28, 82, 76),
    '/harness/rows/matches-filter':
        rect(16, 8, 128, 18, 'fill-paper stroke-signal') +
        dot(28, 16, 4, 'fill-none stroke-ink/50') +
        stroke('M31 19l3 3', 'stroke-ink/50') +
        rect(40, 15, 22, 4, 'fill-ink/60', 2) +
        text(16, 39, 16) +
        rect(36, 33, 28, 16, 'fill-warm/30') +
        rect(40, 39, 20, 4, 'fill-ink/60', 2) +
        text(68, 39, 56) +
        rect(16, 59, 96, 4, 'fill-ink/10', 2) +
        text(16, 79, 36) +
        rect(56, 73, 28, 16, 'fill-warm/30') +
        rect(60, 79, 20, 4, 'fill-ink/60', 2) +
        text(88, 79, 44),
    '/harness/runner/rows-command':
        text(12, 30, 34) +
        text(12, 46, 26) +
        text(12, 62, 30) +
        arrow(52, 48, 66) +
        box(72, 10, 80, 76) +
        stroke('M80 20l4 4l-4 4') +
        on(90, 22, 34, 4, 2) +
        stroke('M84 40h-3v10h3M140 40h3v10h-3', 'stroke-ink/40') +
        text(88, 43, 46) +
        stroke('M84 56h-3v10h3M140 56h3v10h-3', 'stroke-ink/40') +
        text(88, 59, 38) +
        stroke('M84 72h-3v10h3M140 72h3v10h-3', 'stroke-ink/40') +
        text(88, 75, 42),
    '/harness/runner/test-rows':
        fill('M12 10h11l5 5v15h-16z', 'fill-raised stroke-rule') +
        arrow(36, 20, 52, 'stroke-ink/40') +
        box(58, 10, 92, 20) +
        text(66, 18, 44) +
        check(128, 19) +
        fill('M12 38h11l5 5v15h-16z', 'fill-raised stroke-rule') +
        arrow(36, 48, 52, 'stroke-ink/40') +
        box(58, 38, 92, 20) +
        text(66, 46, 36) +
        cross(130, 44) +
        fill('M12 66h11l5 5v15h-16z', 'fill-raised stroke-rule') +
        rect(58, 66, 92, 20, 'fill-none stroke-rule [stroke-dasharray:4_4]', 4),
    '/harness/runner/run-benches':
        text(12, 12, 30) +
        on(12, 22, 60, 7) +
        rect(12, 32, 42, 7, 'fill-cool', 3) +
        text(12, 52, 24) +
        rect(12, 62, 96, 7, 'fill-bad', 3) +
        rect(12, 72, 50, 7, 'fill-cool', 3) +
        stroke('M88 16V84', 'stroke-ink/60 [stroke-dasharray:4_4]') +
        dot(132, 50, 16, 'fill-raised stroke-rule') +
        rect(128, 29, 8, 4, 'fill-ink/40', 2) +
        stroke('M132 50V40') +
        dot(132, 50, 2, 'fill-signal'),
    '/harness/abide/measure':
        box(8, 28, 46, 40) +
        angles(16, 40, 30) +
        arrow(60, 48, 76) +
        text(84, 12, 14) +
        rect(102, 10, 22, 8, 'fill-ink/30') +
        text(84, 26, 14) +
        rect(102, 24, 14, 8, 'fill-ink/30') +
        stroke('M84 40H150', 'stroke-rule') +
        text(84, 52, 14) +
        on(102, 50, 34, 8) +
        text(84, 66, 14) +
        on(102, 64, 24, 8) +
        text(84, 80, 14) +
        on(102, 78, 14, 8),
    '/harness/abide/preload':
        fill('M14 14h40l10 10v58h-50z', 'fill-raised stroke-rule') +
        stroke('M54 14v10h10', 'stroke-rule') +
        text(22, 34, 30) +
        text(22, 46, 24) +
        on(22, 58, 34, 6) +
        text(22, 72, 20) +
        arrow(72, 48, 90) +
        box(96, 28, 54, 40) +
        angles(105, 40, 36),
    '/cli/commands':
        box(10, 10, 140, 76) +
        rect(10, 10, 140, 13, 'fill-ink/10', 4) +
        dot(18, 16.5, 2, 'fill-ink/30') +
        dot(25, 16.5, 2, 'fill-ink/30') +
        dot(32, 16.5, 2, 'fill-ink/30') +
        stroke('M20 32l4 4l-4 4') +
        on(30, 34, 36, 4, 2) +
        text(30, 46, 90) +
        text(30, 56, 66) +
        stroke('M20 66l4 4l-4 4') +
        on(30, 66, 6, 8, 1),
    '/cli/call':
        box(10, 10, 140, 76) +
        rect(10, 10, 140, 13, 'fill-ink/10', 4) +
        dot(18, 16.5, 2, 'fill-ink/30') +
        dot(25, 16.5, 2, 'fill-ink/30') +
        dot(32, 16.5, 2, 'fill-ink/30') +
        stroke('M20 34l4 4l-4 4') +
        on(30, 36, 60, 4, 2) +
        rect(30, 50, 104, 26, 'fill-signal/15', 4) +
        text(38, 60, 70) +
        text(38, 68, 48),
    '/cli/bridge':
        box(6, 22, 60, 52) +
        stroke('M14 34l4 4l-4 4') +
        on(24, 36, 26, 4, 2) +
        text(14, 50, 40) +
        text(14, 60, 30) +
        arrow(70, 42, 90) +
        stroke('M90 56H70m5 -4l-5 4l5 4') +
        box(94, 22, 60, 52) +
        rect(94, 22, 60, 12, 'fill-ink/10', 4) +
        dot(101, 28, 2, 'fill-ink/30') +
        dot(108, 28, 2, 'fill-ink/30') +
        rect(102, 42, 44, 12, 'fill-signal', 6) +
        rect(102, 58, 32, 10, 'fill-ink/10', 5),
}

/** The drawing of what is documented at `route`, or `undefined` where none is drawn. */
export function illustrationOf(route: string): string | undefined {
    const drawn = DRAWN[route]
    return drawn === undefined
        ? undefined
        : `<svg viewBox="0 0 160 96" aria-hidden="true" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${drawn}</svg>`
}
