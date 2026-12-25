// 38.70, 38.366 — THE WINDOWS NATIVE APP'S WINDOW, over Win32 and WebView2 through `bun:ffi`: a
// top-level window with the page's menu bar, and a WebView2 controller filling its client area, on
// the main thread, which sleeps in `GetMessageW`. What it does is `windowDriver`'s; this module is
// how Windows draws it.
//
// THE MAIN THREAD SLEEPS IN `GetMessageW`, and the launcher's thread wakes it by posting to a
// message-only window (`wakeWin32Window`): a message posted to a window is dispatched by a modal loop — a
// dialog's — where one posted to the thread would be dropped. Bun's loop runs between waits, as it
// does between AppKit's (`appKitLoop`).
//
// WEBVIEW2 IS COM: an interface is a pointer to a table of functions, called here by its index in
// that table as `WebView2.h` declares it, and a handler WebView2 calls back is an object built here
// the same way — a table of four `JSCallback`s, whose `QueryInterface` answers itself to any IID.
// The page's `webkit.messageHandlers` is shimmed onto `chrome.webview.postMessage`, so the bridges
// are the Mac's and Linux's unchanged.

import {
    CFunction,
    dlopen,
    type FFIFunction,
    FFIType,
    JSCallback,
    type Pointer,
    ptr,
    read,
    toArrayBuffer,
} from 'bun:ffi'
import { existsSync } from 'node:fs' // bun has no synchronous file probe
import { dirname, join } from 'node:path' // bun has no path api of its own

import { hotkeyBinding } from '#shared/hotkeyBinding.ts'
import type { NativeMenuItem } from '#shared/menuItem.ts'

import type { Launcher } from './launcherOptions.ts'
import type { MenuBarIcon } from './menuBarExtra.ts'
import { nativeUserAgentSuffix } from './nativeUserAgent.ts'
import type { LauncherThread } from './openNativeWindow.ts'
import { pointerLibrary } from './pointerLibrary.ts'
import { WEB_SCHEMES } from './WEB_SCHEMES.ts'
import { WEBVIEW2_LOADER } from './WEBVIEW2_LOADER.ts'
import { webView2LoaderPath } from './webView2Loader.ts'
import {
    blankPage,
    driveWindow,
    freePath,
    type MenuChoice,
    type NotificationShown,
    WINDOW_HANDLERS,
} from './windowDriver.ts'
import type { WindowHost } from './windowThread.ts'

const P = FFIType.ptr
const i32 = FFIType.i32
const u32 = FFIType.u32
const i64 = FFIType.i64
const u64 = FFIType.u64
const VOID = FFIType.void

const RUNTIME =
    'the Microsoft Edge WebView2 Runtime, from https://go.microsoft.com/fwlink/p/?LinkId=2124703'

/** Opens a library Windows ships, which only a broken system lacks. */
function windowsLibrary<Symbols extends Record<string, FFIFunction>>(
    file: string,
    symbols: Symbols,
) {
    return pointerLibrary(
        file,
        symbols,
        (missing, reason) =>
            new Error(`abide: ${missing} could not be loaded (${reason}).`),
    )
}

const USER32 = windowsLibrary('user32.dll', {
    RegisterClassExW: { args: [P], returns: u32 },
    CreateWindowExW: {
        args: [u32, P, P, u32, i32, i32, i32, i32, P, P, P, P],
        returns: P,
    },
    DefWindowProcW: { args: [P, u32, u64, i64], returns: i64 },
    GetMessageW: { args: [P, P, u32, u32], returns: i32 },
    TranslateMessage: { args: [P], returns: i32 },
    DispatchMessageW: { args: [P], returns: i64 },
    ShowWindow: { args: [P, i32], returns: i32 },
    SetForegroundWindow: { args: [P], returns: i32 },
    IsZoomed: { args: [P], returns: i32 },
    DestroyWindow: { args: [P], returns: i32 },
    SetWindowTextW: { args: [P, P], returns: i32 },
    GetClientRect: { args: [P, P], returns: i32 },
    GetDpiForWindow: { args: [P], returns: u32 },
    SetProcessDpiAwarenessContext: { args: [i64], returns: i32 },
    SetWindowPos: { args: [P, i64, i32, i32, i32, i32, u32], returns: i32 },
    GetWindowLongPtrW: { args: [P, i32], returns: i64 },
    SetWindowLongPtrW: { args: [P, i32, i64], returns: i64 },
    GetWindowRect: { args: [P, P], returns: i32 },
    MonitorFromWindow: { args: [P, u32], returns: P },
    GetMonitorInfoW: { args: [P, P], returns: i32 },
    ReleaseCapture: { args: [], returns: i32 },
    SendMessageW: { args: [P, u32, u64, i64], returns: i64 },
    MessageBoxW: { args: [P, P, P, u32], returns: i32 },
    CreateMenu: { args: [], returns: P },
    CreatePopupMenu: { args: [], returns: P },
    AppendMenuW: { args: [P, u32, u64, P], returns: i32 },
    SetMenu: { args: [P, P], returns: i32 },
    DestroyMenu: { args: [P], returns: i32 },
    GetKeyState: { args: [i32], returns: i32 },
    VkKeyScanW: { args: [u32], returns: i32 },
    LoadIconW: { args: [P, P], returns: P },
    OpenClipboard: { args: [P], returns: i32 },
    GetClipboardData: { args: [u32], returns: P },
    CloseClipboard: { args: [], returns: i32 },
})
const KERNEL32 = windowsLibrary('kernel32.dll', {
    GetModuleHandleW: { args: [P], returns: P },
    GlobalLock: { args: [P], returns: P },
    GlobalUnlock: { args: [P], returns: i32 },
    lstrlenW: { args: [P], returns: i32 },
})
const OLE32 = windowsLibrary('ole32.dll', {
    CoInitializeEx: { args: [P, u32], returns: i32 },
    CoTaskMemFree: { args: [P], returns: VOID },
})
const SHELL32 = windowsLibrary('shell32.dll', {
    ShellExecuteW: { args: [P, P, P, P, P, i32], returns: P },
    Shell_NotifyIconW: { args: [u32, P], returns: i32 },
    ExtractIconW: { args: [P, P, u32], returns: P },
})
const DWMAPI = windowsLibrary('dwmapi.dll', {
    DwmSetWindowAttribute: { args: [P, u32, P, u32], returns: i32 },
})

// Win32's own numbers, as its headers give them.
const WS_OVERLAPPEDWINDOW = 0x00cf0000
const WS_THICKFRAME = 0x00040000
const WS_MAXIMIZEBOX = 0x00010000
const CW_USEDEFAULT = -0x80000000
const HWND_MESSAGE = -3
const HWND_TOPMOST = -1
const GWL_STYLE = -16
const SWP_NOMOVE = 0x2
const SWP_NOSIZE = 0x1
const SWP_NOZORDER = 0x4
const SWP_FRAMECHANGED = 0x20
const SW_SHOW = 5
const SW_MINIMIZE = 6
const SW_MAXIMIZE = 3
const SW_RESTORE = 9
const WM_SIZE = 0x0005
const WM_CLOSE = 0x0010
const WM_GETMINMAXINFO = 0x0024
const WM_SETICON = 0x0080
const WM_COMMAND = 0x0111
const WM_NCLBUTTONDOWN = 0x00a1
const WM_APP = 0x8000
const TRAY = WM_APP + 1
const HTCAPTION = 2
const MF_STRING = 0
const MF_POPUP = 0x10
const MF_SEPARATOR = 0x800
const MB_OK = 0
const MB_OKCANCEL = 1
const IDOK = 1
const COINIT_APARTMENTTHREADED = 2
const DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
const MONITOR_DEFAULTTONEAREST = 2
const DWMWA_USE_IMMERSIVE_DARK_MODE = 20
const CF_UNICODETEXT = 13
const NIM_ADD = 0
const NIM_MODIFY = 1
const NIF_MESSAGE = 0x1
const NIF_ICON = 0x2
const NIF_TIP = 0x4
const NIF_INFO = 0x10
const NIIF_NOSOUND = 0x10
const NIN_BALLOONUSERCLICK = 0x405
const NOTIFY_ICON_DATA_BYTES = 976
const IDI_APPLICATION = 32512
const VK_SHIFT = 0x10
const VK_CONTROL = 0x11
const VK_MENU = 0x12
const VK_LWIN = 0x5b
const VK_RWIN = 0x5c
// WebView2's own, as `WebView2.h` gives them.
const PERMISSION_MICROPHONE = 1
const PERMISSION_CAMERA = 2
const PERMISSION_GEOLOCATION = 3
const PERMISSION_NOTIFICATIONS = 4
const PERMISSION_ALLOW = 1
const PERMISSION_DENY = 2
const KEY_DOWN = 0
const SYSTEM_KEY_DOWN = 2
const IID_CONTROLLER2 = 'c979903e-d4ca-4228-92eb-47ee3fa96eab'
const IID_SETTINGS2 = 'ee9a0f68-f46c-4e32-ac23-ef8cac224d2a'
const IID_WEBVIEW_4 = '20d02d59-6df2-42dc-bd06-f98a694b1302'
const IID_WEBVIEW_16 = '0eb34dc9-9f91-41e1-8639-95cd5943906b'

// Kept for the process's life: Windows and WebView2 hold each one, and may call it at any time.
const KEPT: unknown[] = []

/** `value` as the NUL-ended UTF-16 a Win32 or WebView2 call reads, which copies it. */
function wide(value: string): Buffer {
    return Buffer.from(`${value}\0`, 'utf16le')
}

/** The UTF-16 text at `address`, freed with `CoTaskMemFree` where `owned`, as WebView2's are. */
function wideAt(address: Pointer | null, owned = true): string {
    if (address === null) return ''
    const length = KERNEL32.symbols.lstrlenW(address)
    const value = Buffer.from(toArrayBuffer(address, 0, length * 2)).toString(
        'utf16le',
    )
    if (owned) OLE32.symbols.CoTaskMemFree(address)
    return value
}

/** A GUID's sixteen bytes from its text spelling. */
function guid(text: string): Buffer {
    const hex = text.replaceAll('-', '')
    const bytes = Buffer.alloc(16)
    bytes.writeUInt32LE(Number.parseInt(hex.slice(0, 8), 16), 0)
    bytes.writeUInt16LE(Number.parseInt(hex.slice(8, 12), 16), 4)
    bytes.writeUInt16LE(Number.parseInt(hex.slice(12, 16), 16), 6)
    for (let index = 0; index < 8; index++)
        bytes[8 + index] = Number.parseInt(
            hex.slice(16 + index * 2, 18 + index * 2),
            16,
        )
    KEPT.push(bytes)
    return bytes
}

const METHODS = new Map<string, (...args: unknown[]) => unknown>()

/** Calls method `index` of the COM interface `object`, `object` itself first. */
function call(
    object: Pointer | null,
    index: number,
    args: FFIType[],
    returns: FFIType,
    ...values: unknown[]
): unknown {
    const table = read.ptr(object as Pointer, 0)
    const address = read.ptr(table as unknown as Pointer, index * 8)
    const key = `${address}:${args.join()}:${returns}`
    let method = METHODS.get(key)
    if (method === undefined) {
        method = CFunction({
            ptr: address as unknown as Pointer,
            args: [P, ...args],
            returns,
        }) as unknown as (...args: unknown[]) => unknown
        METHODS.set(key, method)
    }
    return method(object, ...values)
}

/** The interface `method` answers through its out argument, after `args`. */
function got(
    object: Pointer | null,
    index: number,
    ...args: [FFIType, unknown][]
): Pointer | null {
    const out = new BigUint64Array(1)
    call(
        object,
        index,
        [...args.map(([type]) => type), P],
        i32,
        ...args.map(([, value]) => value),
        ptr(out),
    )
    return out[0] === 0n ? null : (Number(out[0]) as unknown as Pointer)
}

/** A 32-bit value `method` answers through its out argument. */
function gotNumber(object: Pointer | null, index: number): number {
    const out = new Int32Array(1)
    call(object, index, [P], i32, ptr(out))
    return out[0] as number
}

function queried(object: Pointer | null, iid: string): Pointer | null {
    return got(object, 0, [P, ptr(guid(iid))])
}

/**
 * A COM handler WebView2 calls `invoke` on, with the two arguments its `Invoke` takes after itself:
 * a sender and its event's arguments, or a completion's `HRESULT` (`i32`) and what it made.
 */
function handler<First = Pointer | null>(
    invoke: (first: First, second: Pointer | null) => void,
    firstType: FFIType = P,
): Pointer {
    const self = new BigUint64Array(1)
    const methods = [
        new JSCallback(
            (object: Pointer, _iid: Pointer, out: Pointer) => {
                new BigUint64Array(toArrayBuffer(out, 0, 8))[0] = BigInt(
                    object as unknown as number,
                )
                return 0
            },
            { args: [P, P, P], returns: i32 },
        ),
        new JSCallback(() => 1, { args: [P], returns: u32 }),
        new JSCallback(() => 1, { args: [P], returns: u32 }),
        new JSCallback(
            (_object: Pointer, first: First, second: Pointer | null) => {
                invoke(first, second)
                return 0
            },
            { args: [P, firstType, P], returns: i32 },
        ),
    ]
    const table = new BigUint64Array(methods.length)
    for (const [index, method] of methods.entries())
        table[index] = BigInt(method.ptr as unknown as number)
    self[0] = BigInt(ptr(table))
    KEPT.push(methods, table, self)
    return ptr(self)
}

/** Subscribes `handler` to the event `add` adds it to; WebView2 hands back a token nobody removes. */
function listen(object: Pointer | null, add: number, events: Pointer): void {
    call(object, add, [P, P], i32, events, ptr(new BigInt64Array(1)))
}

function setBoolean(
    object: Pointer | null,
    index: number,
    value: boolean,
): void {
    call(object, index, [i32], i32, value ? 1 : 0)
}

/** A `COREWEBVIEW2_COLOR` passed by value: four bytes, A R G B, in one register. */
function color([red, green, blue]: [number, number, number]): number {
    return 0xff | (red << 8) | (green << 16) | ((blue << 24) >>> 0)
}

/** The window's client area in pixels: left, top, right, bottom. */
function clientArea(window: Pointer): Int32Array {
    const rect = new Int32Array(4)
    USER32.symbols.GetClientRect(window, ptr(rect))
    return rect
}

/**
 * `ICoreWebView2Controller::put_Bounds`, whose `RECT` is passed by value: on x64 a struct over
 * eight bytes is passed by address, on ARM64 one of sixteen in two registers.
 */
function setBounds(controller: Pointer, rect: Int32Array): void {
    if (process.arch === 'x64') call(controller, 6, [P], i32, ptr(rect))
    else {
        const halves = new BigUint64Array(rect.buffer)
        call(controller, 6, [u64, u64], i32, halves[0], halves[1])
    }
}

const WINDOW_CLASS = 'abideWindow'
let windowProcedure: (
    window: Pointer,
    message: number,
    wParam: bigint,
    lParam: bigint,
) => bigint = () => 0n
let registered = false

/** Registers the one window class every window here is made of, routing its messages to `windowProcedure`. */
function registerClass(): void {
    if (registered) return
    registered = true
    const procedure = new JSCallback(
        (window: Pointer, message: number, wParam: bigint, lParam: bigint) => {
            const answered = windowProcedure(window, message, wParam, lParam)
            return answered === -1n
                ? USER32.symbols.DefWindowProcW(window, message, wParam, lParam)
                : answered
        },
        { args: [P, u32, u64, i64], returns: i64 },
    )
    KEPT.push(procedure)
    const description = new DataView(new ArrayBuffer(80))
    description.setUint32(0, 80, true)
    description.setBigUint64(
        8,
        BigInt(procedure.ptr as unknown as number),
        true,
    )
    description.setBigUint64(
        24,
        BigInt(KERNEL32.symbols.GetModuleHandleW(null) as unknown as number),
        true,
    )
    const className = wide(WINDOW_CLASS)
    description.setBigUint64(64, BigInt(ptr(className)), true)
    KEPT.push(description, className)
    USER32.symbols.RegisterClassExW(ptr(description))
    USER32.symbols.SetProcessDpiAwarenessContext(
        DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2,
    )
}

/** Hands the main thread to `GetMessageW` for good, from the next turn of bun's loop. */
function sleepInMessages(): void {
    const message = new Uint8Array(48)
    const turn = (): void => {
        if (USER32.symbols.GetMessageW(ptr(message), null, 0, 0) > 0) {
            USER32.symbols.TranslateMessage(ptr(message))
            USER32.symbols.DispatchMessageW(ptr(message))
        }
        setImmediate(turn)
    }
    setImmediate(turn)
}

/** A `MenuItem`'s `key` as a virtual key and its modifiers (53.9). */
type Accelerator = {
    key: number
    control: boolean
    shift: boolean
    alt: boolean
    windows: boolean
    label: string
}

const VIRTUAL_KEYS: Record<string, [number, string]> = {
    enter: [0x0d, 'Enter'],
    return: [0x0d, 'Enter'],
    tab: [0x09, 'Tab'],
    escape: [0x1b, 'Esc'],
    backspace: [0x08, 'Backspace'],
    delete: [0x2e, 'Del'],
    arrowup: [0x26, 'Up'],
    arrowdown: [0x28, 'Down'],
    arrowleft: [0x25, 'Left'],
    arrowright: [0x27, 'Right'],
}

function accelerator(key: string | undefined): Accelerator | undefined {
    if (key === undefined || key === '') return undefined
    const binding = hotkeyBinding(key)
    const function_ = /^f([1-9]|1[0-2])$/.exec(binding.key)
    const named = VIRTUAL_KEYS[binding.key]
    const [virtual, name] =
        named ??
        (function_ !== null
            ? [0x70 + Number(function_[1]) - 1, `F${function_[1]}`]
            : [
                  USER32.symbols.VkKeyScanW(binding.key.charCodeAt(0)) & 0xff,
                  binding.key.toUpperCase(),
              ])
    // 38.367 — ⌘, written for the Mac's menu bar, is Ctrl here, save beside a Ctrl of its own.
    const control = binding.ctrl || binding.mod || binding.meta
    const windows = binding.meta && binding.ctrl
    const shift = binding.shift === true
    let label = ''
    if (control) label += 'Ctrl+'
    if (shift) label += 'Shift+'
    if (binding.alt) label += 'Alt+'
    if (windows) label += 'Win+'
    return {
        key: virtual,
        control,
        shift,
        alt: binding.alt,
        windows,
        label: `${label}${name}`,
    }
}

function held(key: number): boolean {
    return (USER32.symbols.GetKeyState(key) & 0x8000) !== 0
}

/** The app's own icon, drawn from its executable's first. */
function appIcon(): Pointer | null {
    return (
        SHELL32.symbols.ExtractIconW(
            KERNEL32.symbols.GetModuleHandleW(null),
            wide(process.execPath),
            0,
        ) ??
        USER32.symbols.LoadIconW(null, IDI_APPLICATION as unknown as Pointer)
    )
}

/** 38.174 — hands `address` to the app Windows opens it with. */
function openOutside(address: string): void {
    SHELL32.symbols.ShellExecuteW(
        null,
        wide('open'),
        wide(address),
        null,
        null,
        SW_SHOW,
    )
}

/** The text on the clipboard, `''` where it holds none. */
function clipboardText(window: Pointer): string {
    if (USER32.symbols.OpenClipboard(window) === 0) return ''
    const handle = USER32.symbols.GetClipboardData(CF_UNICODETEXT)
    const locked = handle === null ? null : KERNEL32.symbols.GlobalLock(handle)
    const text = locked === null ? '' : wideAt(locked, false)
    if (handle !== null) KERNEL32.symbols.GlobalUnlock(handle)
    USER32.symbols.CloseClipboard()
    return text
}

/** Where a page's `webkit.messageHandlers.<name>.postMessage(body)` reaches the window: `name`, a newline, `body`. */
const MESSAGE_HANDLERS_SHIM = `(() => { const handlers = {}; for (const name of ${JSON.stringify(WINDOW_HANDLERS)}) handlers[name] = { postMessage: (body) => chrome.webview.postMessage(name + '\\n' + String(body)) }; Object.defineProperty(globalThis, 'webkit', { value: { messageHandlers: handlers }, configurable: true }) })()`

/** Loads WebView2's loader, or throws naming what is missing (38.366). */
function loader() {
    const beside = join(dirname(process.execPath), WEBVIEW2_LOADER)
    const file = existsSync(beside) ? beside : webView2LoaderPath()
    try {
        return dlopen(file, {
            CreateCoreWebView2EnvironmentWithOptions: {
                args: [P, P, P, P],
                returns: i32,
            },
        })
    } catch (thrown) {
        throw new Error(
            `abide: the window needs ${WEBVIEW2_LOADER} beside the app, and ${file} could not be loaded (${(thrown as Error).message}). RULEBOOK 38.366.`,
        )
    }
}

/**
 * Opens the app's window on a blank page, hands the main thread to `GetMessageW`, and answers how
 * to point the window at an address. 38.369 — `vibrancy`, `shadow`, `titlebar`, `rememberFrame`,
 * `dock` and `menuBarExtra` have nothing here to change.
 */
function openWin32Window(
    appName: string,
    version: string,
    options: Launcher,
    base: string,
    background: [number, number, number] | null,
    launcher: LauncherThread,
    _menuBarIcon: MenuBarIcon | undefined,
): (address: string) => void {
    OLE32.symbols.CoInitializeEx(null, COINIT_APARTMENTTHREADED)
    registerClass()
    const WebView2 = loader()
    let style = WS_OVERLAPPEDWINDOW
    if (!options.resizable) style &= ~(WS_THICKFRAME | WS_MAXIMIZEBOX)
    const window = USER32.symbols.CreateWindowExW(
        0,
        wide(WINDOW_CLASS),
        wide(appName),
        style,
        CW_USEDEFAULT,
        CW_USEDEFAULT,
        CW_USEDEFAULT,
        CW_USEDEFAULT,
        null,
        null,
        KERNEL32.symbols.GetModuleHandleW(null),
        null,
    ) as Pointer
    const scale = (): number => USER32.symbols.GetDpiForWindow(window) / 96
    USER32.symbols.SetWindowPos(
        window,
        0,
        0,
        0,
        Math.round(options.width * scale()),
        Math.round(options.height * scale()),
        SWP_NOMOVE | SWP_NOZORDER,
    )
    // 38.157.
    if (options.appearance === 'dark')
        DWMAPI.symbols.DwmSetWindowAttribute(
            window,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            ptr(new Int32Array([1])),
            4,
        )
    // 38.160.
    if (options.alwaysOnTop)
        USER32.symbols.SetWindowPos(
            window,
            HWND_TOPMOST,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE,
        )
    const icon = appIcon()
    USER32.symbols.SendMessageW(
        window,
        WM_SETICON,
        0n,
        BigInt(icon as unknown as number),
    )
    USER32.symbols.SendMessageW(
        window,
        WM_SETICON,
        1n,
        BigInt(icon as unknown as number),
    )

    // The web view arrives a moment after the window: what is asked of it before then waits.
    let controller: Pointer | null = null
    let view: Pointer | null = null
    const waiting: (() => void)[] = []
    const whenReady = (run: () => void): void => {
        if (view === null) waiting.push(run)
        else run()
    }
    // Each script a document is given, and the id WebView2 keeps it by once added.
    let scripts: string[] = []
    const scriptIds: (string | undefined)[] = []
    let title = appName
    let badge = ''
    const showTitle = (): void => {
        USER32.symbols.SetWindowTextW(
            window,
            wide(badge === '' ? title : `(${badge}) ${title}`),
        )
    }
    const menuChoices = new Map<number, () => void>()
    let menuShortcuts: { shortcut: Accelerator; choose: () => void }[] = []
    let menuBar: Pointer | null = null
    // 38.159 — the window filling its monitor, with the frame it is restored to.
    let restoreStyle = 0n
    const restoreRect = new Int32Array(4)
    let filling = false
    // 38.190 — the notification-area icon a notification is shown from, and the one shown last.
    let trayAdded = false
    let notificationShown: string | undefined

    const surface = {
        load: (address: string) =>
            whenReady(() => call(view, 5, [P], i32, ptr(wide(address)))),
        reload: () => whenReady(() => call(view, 31, [], i32)),
        evaluate: (script: string) =>
            whenReady(() =>
                call(view, 29, [P, P], i32, ptr(wide(script)), null),
            ),
        // A script that changed replaces its old one for every document after, and runs in the
        // page standing now, as WebKit's user scripts reach it on the Mac and on Linux.
        installScripts: (installed: readonly string[]) =>
            whenReady(() => {
                const next = [MESSAGE_HANDLERS_SHIM, ...installed]
                const first = scripts.length === 0
                for (const [index, script] of next.entries()) {
                    if (scripts[index] === script) continue
                    const old = scriptIds[index]
                    if (old !== undefined)
                        call(view, 28, [P], i32, ptr(wide(old)))
                    scriptIds[index] = undefined
                    call(
                        view,
                        27,
                        [P, P],
                        i32,
                        ptr(wide(script)),
                        handler<number>((_result, id) => {
                            scriptIds[index] = wideAt(id, false)
                        }, i32),
                    )
                    if (!first) surface.evaluate(script)
                }
                scripts = next
            }),
        front: () => {
            USER32.symbols.ShowWindow(window, SW_SHOW)
            USER32.symbols.SetForegroundWindow(window)
        },
        close: () => USER32.symbols.SendMessageW(window, WM_CLOSE, 0n, 0n),
        minimize: () => USER32.symbols.ShowWindow(window, SW_MINIMIZE),
        zoom: () =>
            USER32.symbols.ShowWindow(
                window,
                USER32.symbols.IsZoomed(window) ? SW_RESTORE : SW_MAXIMIZE,
            ),
        fullscreen: () => {
            if (!options.fullScreen) return
            if (filling) {
                USER32.symbols.SetWindowLongPtrW(
                    window,
                    GWL_STYLE,
                    restoreStyle,
                )
                USER32.symbols.SetWindowPos(
                    window,
                    0,
                    restoreRect[0] as number,
                    restoreRect[1] as number,
                    (restoreRect[2] as number) - (restoreRect[0] as number),
                    (restoreRect[3] as number) - (restoreRect[1] as number),
                    SWP_NOZORDER | SWP_FRAMECHANGED,
                )
                if (menuBar !== null) USER32.symbols.SetMenu(window, menuBar)
                filling = false
                return
            }
            restoreStyle = USER32.symbols.GetWindowLongPtrW(window, GWL_STYLE)
            USER32.symbols.GetWindowRect(window, ptr(restoreRect))
            const monitor = new Int32Array(10)
            monitor[0] = 40
            USER32.symbols.GetMonitorInfoW(
                USER32.symbols.MonitorFromWindow(
                    window,
                    MONITOR_DEFAULTTONEAREST,
                ),
                ptr(monitor),
            )
            USER32.symbols.SetMenu(window, null)
            USER32.symbols.SetWindowLongPtrW(
                window,
                GWL_STYLE,
                restoreStyle & ~BigInt(WS_OVERLAPPEDWINDOW),
            )
            USER32.symbols.SetWindowPos(
                window,
                0,
                monitor[1] as number,
                monitor[2] as number,
                (monitor[3] as number) - (monitor[1] as number),
                (monitor[4] as number) - (monitor[2] as number),
                SWP_NOZORDER | SWP_FRAMECHANGED,
            )
            filling = true
        },
        edit: (
            command: 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'selectAll',
        ) => {
            // A page cannot read the clipboard through `execCommand`, so a paste is typed in.
            if (command === 'paste') {
                const text = clipboardText(window)
                whenReady(() =>
                    call(
                        view,
                        36,
                        [P, P, P],
                        i32,
                        ptr(wide('Input.insertText')),
                        ptr(wide(JSON.stringify({ text }))),
                        null,
                    ),
                )
                return
            }
            surface.evaluate(`document.execCommand(${JSON.stringify(command)})`)
        },
        setBackground: (shade: [number, number, number]) =>
            whenReady(() => {
                const second = queried(controller, IID_CONTROLLER2)
                if (second !== null) call(second, 27, [u32], i32, color(shade))
            }),
        drag: () => {
            USER32.symbols.ReleaseCapture()
            USER32.symbols.SendMessageW(
                window,
                WM_NCLBUTTONDOWN,
                BigInt(HTCAPTION),
                0n,
            )
        },
        print: () =>
            whenReady(() => {
                const sixteenth = queried(view, IID_WEBVIEW_16)
                if (sixteenth !== null) call(sixteenth, 114, [i32], i32, 0)
                else surface.evaluate('print()')
            }),
        ask: (message: string, cancellable: boolean) =>
            new Promise<boolean>((resolve) =>
                // Out of whatever callback asked, so the dialog's own loop does not run inside it.
                setImmediate(() =>
                    resolve(
                        USER32.symbols.MessageBoxW(
                            window,
                            wide(message),
                            wide(appName),
                            cancellable ? MB_OKCANCEL : MB_OK,
                        ) === IDOK,
                    ),
                ),
            ),
        setMenu: (
            menu: NativeMenuItem[],
            choose: (item: MenuChoice) => void,
        ) => {
            menuChoices.clear()
            menuShortcuts = []
            let next = 1
            const build = (items: NativeMenuItem[], into: Pointer): void => {
                for (const item of items) {
                    if (item === 'separator') {
                        USER32.symbols.AppendMenuW(into, MF_SEPARATOR, 0n, null)
                        continue
                    }
                    if (item.items !== undefined) {
                        const submenu =
                            USER32.symbols.CreatePopupMenu() as Pointer
                        build(item.items, submenu)
                        USER32.symbols.AppendMenuW(
                            into,
                            MF_POPUP,
                            BigInt(submenu as unknown as number),
                            wide(item.label),
                        )
                        continue
                    }
                    const id = next++
                    const chosen = (): void => choose(item)
                    menuChoices.set(id, chosen)
                    const shortcut = accelerator(item.key)
                    if (shortcut !== undefined)
                        menuShortcuts.push({ shortcut, choose: chosen })
                    USER32.symbols.AppendMenuW(
                        into,
                        MF_STRING,
                        BigInt(id),
                        wide(
                            shortcut === undefined
                                ? item.label
                                : `${item.label}\t${shortcut.label}`,
                        ),
                    )
                }
            }
            const bar = USER32.symbols.CreateMenu() as Pointer
            build(menu, bar)
            if (!filling) USER32.symbols.SetMenu(window, bar)
            if (menuBar !== null) USER32.symbols.DestroyMenu(menuBar)
            menuBar = bar
        },
        // 38.190 — shown as a notification from the app's icon in the notification area, which
        // Windows draws as a toast; a later one replaces it.
        notify: (notification: NotificationShown) => {
            const data = Buffer.alloc(NOTIFY_ICON_DATA_BYTES)
            data.writeUInt32LE(NOTIFY_ICON_DATA_BYTES, 0)
            data.writeBigUInt64LE(BigInt(window as unknown as number), 8)
            data.writeUInt32LE(1, 16)
            data.writeUInt32LE(NIF_MESSAGE | NIF_ICON | NIF_TIP | NIF_INFO, 20)
            data.writeUInt32LE(TRAY, 24)
            data.writeBigUInt64LE(BigInt(icon as unknown as number), 32)
            data.write(appName.slice(0, 127), 40, 'utf16le')
            data.write(notification.body.slice(0, 255), 304, 'utf16le')
            data.write(notification.title.slice(0, 63), 820, 'utf16le')
            data.writeUInt32LE(notification.silent ? NIIF_NOSOUND : 0, 948)
            SHELL32.symbols.Shell_NotifyIconW(
                trayAdded ? NIM_MODIFY : NIM_ADD,
                ptr(data),
            )
            trayAdded = true
            notificationShown = notification.id
        },
        closeNotification: (id: string) => {
            if (notificationShown === id) notificationShown = undefined
        },
        // 38.188, 38.370 — Windows draws no count on a taskbar button an app has not drawn itself,
        // so the badge stands before the window's title, as a browser tab shows one.
        setBadge: (label: string) => {
            badge = label === 'flag' ? '•' : label
            showTitle()
        },
    }
    const driven = driveWindow(appName, options, base, launcher, surface)

    windowProcedure = (hwnd, message, wParam, lParam) => {
        if (hwnd !== window) return -1n
        if (message === WM_SIZE) {
            if (controller !== null) setBounds(controller, clientArea(window))
            return 0n
        }
        if (message === WM_CLOSE) {
            // 38.76 — the app is stopped first, and the process ends after.
            driven.quit()
            return 0n
        }
        if (message === WM_COMMAND) {
            menuChoices.get(Number(wParam & 0xffffn))?.()
            return 0n
        }
        if (message === WM_GETMINMAXINFO) {
            // 38.86 — the window's floor and ceiling, in this monitor's pixels.
            const info = new Int32Array(
                toArrayBuffer(Number(lParam) as unknown as Pointer, 0, 40),
            )
            const ratio = scale()
            info[6] = Math.round(options.minWidth * ratio)
            info[7] = Math.round(options.minHeight * ratio)
            // No ceiling is `Infinity`, which leaves Windows its own.
            if (Number.isFinite(options.maxWidth))
                info[8] = Math.round(options.maxWidth * ratio)
            if (Number.isFinite(options.maxHeight))
                info[9] = Math.round(options.maxHeight * ratio)
            return 0n
        }
        if (message === TRAY) {
            if (
                Number(lParam & 0xffffn) === NIN_BALLOONUSERCLICK &&
                notificationShown !== undefined
            ) {
                const id = notificationShown
                notificationShown = undefined
                driven.clicked(id)
            }
            return 0n
        }
        return -1n
    }

    const userData = join(
        process.env.LOCALAPPDATA ?? dirname(process.execPath),
        appName,
        'WebView2',
    )
    const environmentMade = handler<number>((result, environment) => {
        if (result !== 0 || environment === null) {
            void surface
                .ask(`${appName} needs ${RUNTIME}.`, false)
                .then(() => driven.quit())
            return
        }
        call(
            environment,
            3,
            [P, P],
            i32,
            window,
            handler<number>((result, made) => {
                if (result !== 0 || made === null) return
                controller = made
                call(controller, 1, [], u32)
                view = got(controller, 25)
                configure()
                setBounds(controller, clientArea(window))
                for (const run of waiting.splice(0)) run()
            }, i32),
        )
    }, i32)
    const created = WebView2.symbols.CreateCoreWebView2EnvironmentWithOptions(
        null,
        ptr(wide(userData)),
        null,
        environmentMade,
    )
    if (created !== 0)
        throw new Error(
            `abide: the window needs ${RUNTIME} (WebView2 answered 0x${(created >>> 0).toString(16)}). RULEBOOK 38.366.`,
        )

    const configure = (): void => {
        const settings = got(view, 3)
        // 38.163.
        setBoolean(settings, 12, options.inspector)
        setBoolean(settings, 10, false)
        const second = queried(settings, IID_SETTINGS2)
        if (second !== null) {
            // 38.140 — WebView2's own agent, the app's version and name after it.
            const agent = wideAt(got(second, 21))
            call(
                second,
                22,
                [P],
                i32,
                ptr(
                    wide(`${agent} ${nativeUserAgentSuffix(version, appName)}`),
                ),
            )
        }
        if (background !== null) surface.setBackground(background)
        // The window is titled by the page it shows.
        listen(
            view,
            46,
            handler(() => {
                title = wideAt(got(view, 48)) || appName
                showTitle()
            }),
        )
        // 38.88 — what a page posts, under the handler it names.
        listen(
            view,
            34,
            handler((_sender, args) => {
                const message = wideAt(got(args, 5))
                const newline = message.indexOf('\n')
                if (newline === -1) return
                driven.hear(
                    message.slice(0, newline),
                    message.slice(newline + 1),
                )
            }),
        )
        // 38.174 — a scheme the window cannot load is the system's to open.
        listen(
            view,
            7,
            handler((_sender, args) => {
                const address = wideAt(got(args, 3))
                const scheme = address.slice(
                    0,
                    Math.max(address.indexOf(':'), 0),
                )
                if (
                    WEB_SCHEMES.has(scheme) ||
                    scheme === 'about' ||
                    scheme === 'data'
                )
                    return
                call(args, 8, [i32], i32, 1)
                openOutside(address)
            }),
        )
        // 38.176 — a new window onto the app is the window; any other address opens outside it.
        listen(
            view,
            44,
            handler((_sender, args) => {
                const address = wideAt(got(args, 3))
                call(args, 6, [i32], i32, 1)
                if (!driven.showInWindow(address)) openOutside(address)
            }),
        )
        // 38.194 — the camera, the microphone and the person's location, once the person allows it.
        listen(
            view,
            23,
            handler((_sender, args) => {
                const kind = gotNumber(args, 4)
                if (kind === PERMISSION_NOTIFICATIONS) {
                    call(args, 7, [i32], i32, PERMISSION_ALLOW)
                    return
                }
                const reached =
                    kind === PERMISSION_GEOLOCATION
                        ? 'your location'
                        : kind === PERMISSION_CAMERA ||
                            kind === PERMISSION_MICROPHONE
                          ? 'your camera or microphone'
                          : undefined
                if (reached === undefined) return
                call(args, 1, [], u32)
                const deferral = got(args, 8)
                void surface
                    .ask(`Allow ${appName} to use ${reached}?`, true)
                    .then((allowed) => {
                        call(
                            args,
                            7,
                            [i32],
                            i32,
                            allowed ? PERMISSION_ALLOW : PERMISSION_DENY,
                        )
                        call(deferral, 3, [], i32)
                        call(args, 2, [], u32)
                    })
            }),
        )
        // 38.192 — saved to the person's Downloads folder, under the name it suggests, numbered
        // where taken, with WebView2's own tray of downloads left closed.
        const fourth = queried(view, IID_WEBVIEW_4)
        if (fourth !== null)
            listen(
                fourth,
                75,
                handler((_sender, args) => {
                    const suggested = wideAt(got(args, 6))
                    const name =
                        suggested.slice(suggested.lastIndexOf('\\') + 1) ||
                        'download'
                    const downloads = join(
                        process.env.USERPROFILE ?? '',
                        'Downloads',
                    )
                    call(
                        args,
                        7,
                        [P],
                        i32,
                        ptr(wide(freePath(downloads, name))),
                    )
                    call(args, 9, [i32], i32, 1)
                }),
            )
        // 38.159, 38.191 — a page's own fullscreen request fills the screen with the window.
        listen(
            view,
            52,
            handler(() => {
                const wants = gotNumber(view, 54) !== 0
                if (wants !== filling) surface.fullscreen()
            }),
        )
        // 38.367 — a menu item's shortcut, pressed while the page has the keyboard.
        listen(
            controller,
            19,
            handler((_sender, args) => {
                const kind = gotNumber(args, 3)
                if (kind !== KEY_DOWN && kind !== SYSTEM_KEY_DOWN) return
                const key = gotNumber(args, 4)
                const control = held(VK_CONTROL)
                const shift = held(VK_SHIFT)
                const alt = held(VK_MENU)
                const windows = held(VK_LWIN) || held(VK_RWIN)
                for (const { shortcut, choose } of menuShortcuts) {
                    if (
                        shortcut.key === key &&
                        shortcut.control === control &&
                        shortcut.shift === shift &&
                        shortcut.alt === alt &&
                        shortcut.windows === windows
                    ) {
                        call(args, 8, [i32], i32, 1)
                        choose()
                        return
                    }
                }
            }),
        )
        call(view, 6, [P], i32, ptr(wide(blankPage(background))))
    }

    USER32.symbols.ShowWindow(window, SW_SHOW)
    sleepInMessages()
    return driven.navigate
}

/** 38.190 — notifications on Windows are the system's, which asks nobody before one is shown. */
async function requestNotificationPermission(): Promise<boolean> {
    return true
}

/**
 * A message-only window the launcher's thread posts its wake to (`wakeWin32Window`), as a number: a
 * window handle's significant bits are its low 32.
 */
function openWakePort(): number {
    registerClass()
    const wake = USER32.symbols.CreateWindowExW(
        0,
        wide(WINDOW_CLASS),
        null,
        0,
        0,
        0,
        0,
        0,
        HWND_MESSAGE as unknown as Pointer,
        null,
        KERNEL32.symbols.GetModuleHandleW(null),
        null,
    )
    return Number(wake as unknown as number)
}

/** The Windows window, as `windowThread` asks a platform's for it. */
export function win32Window(): WindowHost {
    return {
        openWakePort,
        openNativeWindow: openWin32Window,
        requestNotificationPermission,
    }
}
