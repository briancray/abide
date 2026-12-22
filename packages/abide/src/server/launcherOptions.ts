// 38.80 — WHAT THE `onLauncher` A `src/macos/launcher.abide` CALLS ANSWERS: the window the native app opens
// and the forms its launcher offers, read as the app launches.

import { isRecord } from '#shared/isRecord.ts'

/** 38.154 — each material `vibrancy` takes, as its `NSVisualEffectMaterial` raw value. */
export const VIBRANCY_MATERIALS = {
    titlebar: 3,
    selection: 4,
    menu: 5,
    popover: 6,
    sidebar: 7,
    headerView: 10,
    sheet: 11,
    windowBackground: 12,
    hudWindow: 13,
    fullScreenUI: 15,
    toolTip: 17,
    contentBackground: 18,
    underWindowBackground: 21,
    underPageBackground: 22,
} as const

/**
 * What `onLauncher` may answer. 38.81 — turning off both forms is not one of them, and 38.185 — a
 * Dock that follows the window with no menu bar extra to bring it back is not either, so the checker
 * refuses each where the answer is typed.
 */
export type LauncherOptions = {
    width?: number | undefined
    height?: number | undefined
    minWidth?: number | undefined
    minHeight?: number | undefined
    /** 38.142 — the address `abide build`'s `updates` directory is served at. */
    update?: string | undefined
    maxWidth?: number | undefined
    maxHeight?: number | undefined
    titlebar?: 'standard' | 'hidden' | 'inset' | undefined
    vibrancy?: keyof typeof VIBRANCY_MATERIALS | undefined
    appearance?: 'system' | 'light' | 'dark' | undefined
    resizable?: boolean | undefined
    fullScreen?: boolean | undefined
    alwaysOnTop?: boolean | undefined
    shadow?: boolean | undefined
    rememberFrame?: boolean | undefined
    inspector?: boolean | undefined
    panelWidth?: number | undefined
    panelHeight?: number | undefined
    /** 38.340 — a network listener beside the window's, and 38.342, 38.343 — `'http'` lets a login cross it in the clear. */
    network?: boolean | 'http' | undefined
    /** 38.340 — the port the network listener serves on, in place of the one it served last. */
    networkPort?: number | undefined
} & (
    | {
          start?: true | 'immediately' | undefined
          connect?: boolean | undefined
      }
    | { start: false; connect?: true | undefined }
) &
    (
        | { dock?: boolean | undefined; menuBarExtra?: boolean | undefined }
        | { dock: 'window'; menuBarExtra: true }
    )

/** The options with each default filled in. */
export type Launcher = {
    width: number
    height: number
    minWidth: number
    minHeight: number
    maxWidth: number
    maxHeight: number
    titlebar: NonNullable<LauncherOptions['titlebar']>
    vibrancy: LauncherOptions['vibrancy']
    appearance: NonNullable<LauncherOptions['appearance']>
    resizable: boolean
    fullScreen: boolean
    alwaysOnTop: boolean
    shadow: boolean
    rememberFrame: boolean
    inspector: boolean
    dock: boolean | 'window'
    menuBarExtra: boolean
    panelWidth: number
    panelHeight: number
    start: boolean | 'immediately'
    connect: boolean
    update: string | undefined
    network: boolean | 'http'
    /** 0 where `onLauncher` names none. */
    networkPort: number
}

const SIZES = [
    'width',
    'height',
    'minWidth',
    'minHeight',
    'maxWidth',
    'maxHeight',
    'panelWidth',
    'panelHeight',
] as const
const SWITCHES = [
    'start',
    'connect',
    'resizable',
    'fullScreen',
    'alwaysOnTop',
    'shadow',
    'rememberFrame',
    'inspector',
    'dock',
    'menuBarExtra',
    'network',
] as const
const CHOICES: Record<string, readonly string[]> = {
    titlebar: ['standard', 'hidden', 'inset'],
    vibrancy: Object.keys(VIBRANCY_MATERIALS),
    appearance: ['system', 'light', 'dark'],
    // 38.183, 38.187 — beside the booleans `SWITCHES` takes.
    dock: ['window'],
    start: ['immediately'],
    network: ['http'],
}

/**
 * The launcher what `onLauncher` answered sets, or the refusal naming what is wrong with it — read
 * at run time, where an untyped answer can still name a key it does not take.
 */
export function launcherOf(answered: unknown): Launcher | string {
    const launcher: Launcher = {
        width: 1100,
        height: 760,
        minWidth: 480,
        minHeight: 360,
        maxWidth: Number.POSITIVE_INFINITY,
        maxHeight: Number.POSITIVE_INFINITY,
        titlebar: 'standard',
        vibrancy: undefined,
        appearance: 'system',
        resizable: true,
        fullScreen: true,
        alwaysOnTop: false,
        shadow: true,
        rememberFrame: true,
        inspector: true,
        dock: true,
        menuBarExtra: false,
        panelWidth: 360,
        panelHeight: 480,
        start: true,
        connect: true,
        update: undefined,
        network: false,
        networkPort: 0,
    }
    if (answered === undefined) return launcher
    if (!isRecord(answered))
        return '`onLauncher` answers an object. RULEBOOK 38.80'
    const set = launcher as Record<string, unknown>
    for (const [key, value] of Object.entries(answered)) {
        // 59.1 — a known option given `undefined` keeps its default; an unknown one is still refused.
        if (value === undefined && Object.hasOwn(launcher, key)) continue
        if (
            (SIZES as readonly string[]).includes(key) &&
            typeof value === 'number' &&
            value > 0
        )
            set[key] = value
        else if (
            (SWITCHES as readonly string[]).includes(key) &&
            typeof value === 'boolean'
        )
            set[key] = value
        else if (
            Object.hasOwn(CHOICES, key) &&
            (CHOICES[key] as readonly unknown[]).includes(value)
        )
            set[key] = value
        else if (
            key === 'networkPort' &&
            Number.isInteger(value) &&
            (value as number) > 0 &&
            (value as number) < 65536
        )
            set[key] = value
        else if (
            key === 'update' &&
            typeof value === 'string' &&
            URL.canParse(value)
        )
            set[key] = value
        else
            return `\`${key}\` is not a launcher option, or ${JSON.stringify(value)} is not a value it takes. RULEBOOK 38.80`
    }
    // 38.81.
    if (!launcher.start && !launcher.connect)
        return '`onLauncher` turns off both start and connect, which leaves the launcher nothing to do. RULEBOOK 38.81'
    // 38.185.
    if (launcher.dock === 'window' && !launcher.menuBarExtra)
        return "`onLauncher` answers `dock: 'window'` with no `menuBarExtra: true`, which leaves nothing to bring a closed window back. RULEBOOK 38.185"
    // 38.151.
    if (
        launcher.maxWidth < launcher.minWidth ||
        launcher.maxHeight < launcher.minHeight
    )
        return '`onLauncher` answers a maximum size below its minimum size. RULEBOOK 38.151'
    return launcher
}
