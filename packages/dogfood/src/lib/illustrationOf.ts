// A HEADLESS COMPONENT DRAWN SMALL, for its card on the group's guide (40.55): a wireframe of the
// markup an app spreads it on, in the site's own tokens, so it follows the color scheme. Each is a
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

const DRAWN: Readonly<Record<string, string>> = {
    '/headless/dialog':
        page() +
        rect(0, 0, 160, 96, 'fill-ink/10', 0) +
        box(36, 18, 88, 60) +
        text(46, 28, 40) +
        text(46, 40, 66) +
        text(46, 48, 52) +
        rect(62, 62, 24, 9, 'fill-paper stroke-rule') +
        on(90, 62, 24, 9),
    '/headless/prompts':
        page() +
        rect(0, 0, 160, 96, 'fill-ink/10', 0) +
        box(32, 20, 96, 56) +
        text(42, 30, 50) +
        rect(42, 40, 76, 12, 'fill-paper stroke-rule') +
        on(46, 44, 1.5, 4, 0) +
        on(94, 60, 24, 9),
    '/headless/notices':
        on(8, 10, 144, 18) +
        rect(16, 17, 60, 4, 'fill-paper/80', 2) +
        stroke('M138 15l6 6m0 -6l-6 6', 'stroke-paper') +
        text(12, 40, 100) +
        text(12, 50, 128) +
        text(12, 60, 84) +
        text(12, 70, 116),
    '/headless/toasts':
        page() +
        box(78, 54, 72, 14) +
        dot(87, 61, 3, 'fill-good') +
        text(94, 59, 40) +
        box(78, 72, 72, 14) +
        dot(87, 79, 3, 'fill-signal') +
        text(94, 77, 32) +
        on(130, 76, 14, 6, 2),
    '/headless/announce':
        fill('M30 40h10l14 -12v40l-14 -12h-10z', 'fill-ink/50') +
        stroke('M64 38a12 12 0 0 1 0 20') +
        stroke('M72 30a22 22 0 0 1 0 36') +
        stroke('M80 22a32 32 0 0 1 0 52') +
        rect(96, 40, 52, 16, 'fill-signal/20', 8) +
        text(104, 46, 36),
    '/headless/tooltip':
        box(56, 58, 48, 18) +
        text(66, 65, 28) +
        rect(38, 18, 84, 22, 'fill-ink/80', 4) +
        fill('M74 40l6 7l6 -7z', 'fill-ink/80') +
        rect(46, 27, 60, 4, 'fill-paper/70', 2),
    '/headless/menu':
        box(20, 10, 52, 16) +
        text(28, 16, 24) +
        stroke('M60 16l4 4l4 -4', 'stroke-ink/50') +
        box(20, 30, 72, 58) +
        text(30, 38, 44) +
        tint(24, 47, 64, 12) +
        text(30, 51, 36) +
        text(30, 66, 48) +
        text(30, 78, 30),
    '/headless/toolbar':
        box(14, 34, 132, 28) +
        rect(22, 40, 16, 16, 'fill-paper stroke-signal') +
        rect(42, 40, 16, 16, 'fill-ink/10') +
        rect(62, 40, 16, 16, 'fill-ink/10') +
        rect(86, 40, 16, 16, 'fill-ink/10') +
        rect(106, 40, 32, 16, 'fill-ink/10'),
    '/headless/popover':
        box(20, 12, 64, 16) +
        text(28, 18, 36) +
        fill('M46 36l6 -6l6 6z', 'fill-raised stroke-rule') +
        box(20, 35, 110, 50) +
        text(30, 45, 60) +
        text(30, 55, 84) +
        on(30, 67, 30, 10),
    '/headless/drawer':
        page() +
        rect(0, 0, 160, 96, 'fill-ink/10', 0) +
        rect(96, 0, 64, 96, 'fill-raised stroke-rule', 0) +
        on(98, 40, 3, 16, 1.5) +
        text(108, 12, 36) +
        text(108, 24, 44) +
        text(108, 32, 30) +
        tint(108, 44, 44, 20),
    '/headless/lightbox':
        rect(0, 0, 160, 96, 'fill-ink/80', 0) +
        rect(40, 14, 80, 60, 'fill-paper', 2) +
        fill('M44 70l22 -28l16 18l10 -10l24 20z', 'fill-signal/60') +
        dot(102, 30, 6, 'fill-warm') +
        stroke('M22 40l-8 8l8 8', 'stroke-paper') +
        stroke('M138 40l8 8l-8 8', 'stroke-paper') +
        dot(72, 84, 2, 'fill-paper') +
        dot(80, 84, 2, 'fill-paper/40') +
        dot(88, 84, 2, 'fill-paper/40'),
    '/headless/command-palette':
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
    '/headless/outlet':
        box(10, 8, 140, 80) +
        rect(10, 8, 140, 16, 'fill-ink/10', 4) +
        text(18, 14, 30) +
        rect(100, 12, 44, 8, 'fill-signal/20 stroke-signal', 2) +
        text(18, 34, 80) +
        text(18, 44, 100) +
        rect(110, 34, 34, 46, 'fill-signal/20 stroke-signal', 3),
    '/headless/form':
        text(24, 10, 30) +
        rect(24, 18, 112, 14, 'fill-paper stroke-rule') +
        text(24, 40, 40) +
        rect(24, 48, 112, 14, 'fill-paper stroke-bad') +
        rect(24, 66, 56, 4, 'fill-bad/60', 2) +
        on(24, 76, 40, 12),
    '/headless/dropzone':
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
    '/headless/inline-edit':
        text(20, 22, 70) +
        stroke('M104 28l12 -12l5 5l-12 12h-5z', 'stroke-ink/50') +
        rect(20, 52, 120, 18, 'fill-paper stroke-signal') +
        text(28, 59, 54) +
        on(84, 56, 1.5, 10, 0),
    '/headless/spinbutton':
        rect(30, 34, 100, 28, 'fill-paper stroke-rule', 5) +
        rect(64, 44, 32, 8, 'fill-ink/50', 2) +
        rect(30, 34, 26, 28, 'fill-ink/10', 5) +
        stroke('M38 48h10', 'stroke-ink/60') +
        rect(104, 34, 26, 28, 'fill-signal/20', 5) +
        stroke('M112 48h10m-5 -5v10'),
    '/headless/combobox':
        rect(16, 10, 128, 18, 'fill-paper stroke-signal') +
        rect(22, 14, 30, 10, 'fill-signal/20', 5) +
        text(58, 17, 30) +
        box(16, 32, 128, 54) +
        tint(20, 37, 120, 12) +
        text(28, 41, 54) +
        text(28, 57, 70) +
        text(28, 72, 46),
    '/headless/select':
        rect(30, 10, 100, 18, 'fill-paper stroke-signal') +
        text(38, 17, 44) +
        stroke('M114 16l4 4l4 -4', 'stroke-ink/50') +
        box(30, 32, 100, 52) +
        text(42, 40, 50) +
        tint(34, 50, 92, 12) +
        text(42, 54, 40) +
        stroke('M112 56l3 3l6 -6') +
        text(42, 71, 56),
    '/headless/toggle':
        rect(24, 34, 48, 26, 'fill-signal', 13) +
        dot(59, 47, 9, 'fill-paper') +
        rect(92, 34, 44, 26, 'fill-signal/20 stroke-signal', 5) +
        text(102, 45, 24),
    '/headless/toggle-group':
        rect(16, 34, 128, 26, 'fill-paper stroke-rule', 5) +
        text(26, 45, 22) +
        on(60, 37, 40, 20) +
        rect(70, 45, 20, 4, 'fill-paper/80', 2) +
        text(112, 45, 22),
    '/headless/playback':
        dot(32, 48, 14, 'fill-signal') +
        fill('M28 41v14l11 -7z', 'fill-paper') +
        rect(56, 46, 70, 4, 'fill-ink/15', 2) +
        on(56, 46, 30, 4, 2) +
        dot(86, 48, 6, 'fill-paper stroke-signal') +
        rect(132, 41, 20, 14, 'fill-ink/10', 3),
    '/headless/slider':
        rect(16, 46, 128, 4, 'fill-ink/15', 2) +
        on(50, 46, 60, 4, 2) +
        dot(50, 48, 8, 'fill-paper stroke-signal') +
        dot(110, 48, 8, 'fill-paper stroke-signal') +
        text(40, 24, 20) +
        text(100, 24, 20),
    '/headless/listbox':
        box(30, 10, 100, 76) +
        text(42, 20, 50) +
        tint(34, 30, 92, 14) +
        text(42, 35, 44) +
        stroke('M110 37l3 3l6 -6') +
        text(42, 54, 60) +
        text(42, 68, 36),
    '/headless/calendar': (() => {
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
    '/headless/sortable-list':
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
    '/headless/tree':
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
    '/headless/json-inspector':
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
    '/headless/carousel':
        rect(0, 18, 28, 54, 'fill-ink/10', 4) +
        box(36, 12, 88, 64) +
        tint(44, 20, 72, 34) +
        text(44, 62, 50) +
        rect(132, 18, 28, 54, 'fill-ink/10', 4) +
        on(68, 84, 10, 4, 2) +
        dot(84, 86, 2, 'fill-ink/30') +
        dot(92, 86, 2, 'fill-ink/30'),
    '/headless/sortable-table': (() => {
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
    '/headless/virtual-list':
        text(36, 2, 70) +
        text(36, 10, 56) +
        rect(28, 18, 104, 60, 'fill-raised stroke-signal', 4) +
        rows(36, 26, 5, 11, 80) +
        rect(124, 30, 4, 18, 'fill-signal/50', 2) +
        text(36, 84, 64) +
        text(36, 92, 50),
    '/headless/time':
        dot(48, 48, 26, 'fill-raised stroke-rule') +
        stroke('M48 48v-16m0 16l11 7', 'stroke-ink/60') +
        dot(48, 48, 2.5, 'fill-signal') +
        rect(88, 38, 56, 20, 'fill-signal/20', 4) +
        text(96, 46, 40),
    '/headless/chat':
        rect(12, 8, 80, 16, 'fill-ink/10', 8) +
        text(20, 14, 56) +
        rect(64, 30, 84, 16, 'fill-signal', 8) +
        rect(72, 36, 60, 4, 'fill-paper/80', 2) +
        rect(12, 52, 96, 12, 'fill-ink/10', 6) +
        text(20, 56, 64) +
        rect(8, 72, 144, 18, 'fill-paper stroke-rule', 9) +
        dot(141, 81, 5, 'fill-signal'),
    '/headless/autoscroll':
        box(24, 6, 112, 84) +
        rows(34, 14, 5, 10, 90) +
        tint(30, 62, 100, 10) +
        text(34, 65, 70) +
        dot(118, 80, 7, 'fill-signal') +
        stroke('M114 79l4 4l4 -4', 'stroke-paper'),
    '/headless/tabs':
        text(20, 14, 26) +
        rect(56, 14, 26, 4, 'fill-ink/60', 2) +
        on(52, 24, 34, 3, 1.5) +
        text(96, 14, 26) +
        stroke('M12 27h136', 'stroke-rule') +
        box(12, 34, 136, 54) +
        text(22, 44, 70) +
        text(22, 54, 100) +
        text(22, 64, 84),
    '/headless/disclosure':
        rect(16, 10, 128, 20, 'fill-signal/20', 4) +
        text(26, 18, 60) +
        stroke('M126 17l4 4l4 -4') +
        text(26, 42, 100) +
        text(26, 52, 110) +
        text(26, 62, 80),
    '/headless/accordion':
        box(16, 6, 128, 16) +
        text(24, 12, 54) +
        rect(16, 26, 128, 16, 'fill-signal/20', 4) +
        text(24, 32, 64) +
        stroke('M126 32l4 4l4 -4') +
        text(24, 50, 100) +
        text(24, 58, 84) +
        box(16, 70, 128, 16) +
        text(24, 76, 44),
    '/headless/clamp':
        text(16, 16, 128) +
        text(16, 28, 120) +
        text(16, 40, 128) +
        rect(16, 52, 128, 4, 'fill-ink/8', 2) +
        on(16, 68, 30, 6, 3),
    '/headless/spoiler':
        rect(20, 18, 120, 60, 'fill-ink/70', 6) +
        stroke('M60 48c8 -10 32 -10 40 0c-8 10 -32 10 -40 0z', 'stroke-paper') +
        dot(80, 48, 4, 'fill-paper'),
    '/headless/pagination':
        rect(10, 38, 20, 20, 'fill-paper stroke-rule') +
        stroke('M23 43l-5 5l5 5', 'stroke-ink/50') +
        rect(34, 38, 20, 20, 'fill-paper stroke-rule') +
        on(58, 38, 20, 20) +
        rect(82, 38, 20, 20, 'fill-paper stroke-rule') +
        dot(110, 48, 1.5, 'fill-ink/50') +
        dot(116, 48, 1.5, 'fill-ink/50') +
        rect(130, 38, 20, 20, 'fill-paper stroke-rule'),
    '/headless/breadcrumbs':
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
    '/headless/scroll-spy':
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
    '/headless/wizard':
        stroke('M30 32h100', 'stroke-rule') +
        dot(30, 32, 9, 'fill-signal') +
        stroke('M26 32l3 3l5 -6', 'stroke-paper') +
        dot(80, 32, 9, 'fill-signal') +
        stroke('M76 32l3 3l5 -6', 'stroke-paper') +
        dot(130, 32, 9, 'fill-paper stroke-signal') +
        rect(20, 62, 120, 6, 'fill-ink/15', 3) +
        on(20, 62, 80, 6),
    '/headless/resizable':
        box(10, 10, 60, 76) +
        rows(18, 20, 3, 12, 40) +
        on(74, 32, 4, 32, 2) +
        box(82, 10, 68, 76) +
        rows(90, 20, 3, 12, 50) +
        stroke('M62 48h-6m28 0h6', 'stroke-signal/60'),
    '/headless/pan-zoom': (() => {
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
    '/headless/chart':
        stroke('M20 10v70h128', 'stroke-ink/30') +
        rect(32, 52, 14, 28, 'fill-signal/25', 2) +
        rect(56, 40, 14, 40, 'fill-signal/25', 2) +
        rect(80, 58, 14, 22, 'fill-signal/25', 2) +
        rect(104, 30, 14, 50, 'fill-signal/25', 2) +
        rect(128, 22, 14, 58, 'fill-signal/25', 2) +
        stroke('M39 44L63 30L87 46L111 22L135 14') +
        dot(111, 22, 3, 'fill-signal'),
    '/headless/pie':
        fill(wedge(62, 48, 34, 0, 0.42), 'fill-signal') +
        fill(wedge(62, 48, 34, 0.42, 0.72), 'fill-warm') +
        fill(wedge(62, 48, 34, 0.72, 1), 'fill-cool') +
        dot(116, 30, 4, 'fill-signal') +
        text(124, 28, 24) +
        dot(116, 48, 4, 'fill-warm') +
        text(124, 46, 20) +
        dot(116, 66, 4, 'fill-cool') +
        text(124, 64, 26),
    '/headless/sparkline':
        fill(
            'M14 62L34 54L52 60L72 38L92 46L112 26L130 34L146 20V80H14Z',
            'fill-signal/15',
        ) +
        stroke('M14 62L34 54L52 60L72 38L92 46L112 26L130 34L146 20') +
        dot(146, 20, 3.5, 'fill-signal'),
    '/headless/meter':
        text(16, 28, 40) +
        rect(108, 28, 36, 4, 'fill-ink/50', 2) +
        rect(16, 42, 128, 14, 'fill-ink/10', 7) +
        rect(16, 42, 92, 14, 'fill-good', 7) +
        text(16, 66, 24) +
        text(120, 66, 24),
}

/** The drawing of the headless component documented at `route`, or `undefined` where none is drawn. */
export function illustrationOf(route: string): string | undefined {
    const drawn = DRAWN[route]
    return drawn === undefined
        ? undefined
        : `<svg viewBox="0 0 160 96" aria-hidden="true" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${drawn}</svg>`
}
