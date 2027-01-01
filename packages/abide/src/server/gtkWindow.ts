// 38.70, 38.373 — THE LINUX NATIVE APP'S WINDOW, over GTK 4 and WebKitGTK through `bun:ffi`: a
// `WebKitWebView` and the page's menu bar in a `GtkWindow`, on the main thread, which sleeps in
// GLib's wait. What it does is `windowDriver`'s; this module is how GTK draws it.
//
// THE MAIN THREAD SLEEPS IN `g_main_context_iteration`, which returns once GLib has dispatched
// something — an event, a signal, or the wake the launcher's thread sends (`wakeGtkWindow`), which GLib
// keeps in an eventfd until the wait reads it, so a wake sent while the thread is busy is not lost.
// Bun's loop runs between waits, as AppKit's does on the Mac (`appKitLoop`).
//
// NO VARIADIC CALL: `bun:ffi` cannot spell one on every ABI, so an object is made with
// `g_object_new_with_properties`, a property set through a `GValue`, and a D-Bus message parsed from
// text by `g_variant_parse`.

import {
    CString,
    type FFIFunction,
    FFIType,
    JSCallback,
    type Pointer,
    ptr,
} from 'bun:ffi'
import { homedir } from 'node:os' // bun exposes no home directory of its own

import type { NativeMenuItem } from '#shared/menuItem.ts'

import { freePath } from './freePath.ts'
import type { Launcher } from './launcherOptions.ts'
import { nativeUserAgentSuffix } from './nativeUserAgent.ts'
import { opened } from './opened.ts'
import { pointerLibrary } from './pointerLibrary.ts'
import {
    driveWindow,
    isAttachment,
    type MenuChoice,
    menuShortcut,
    NON_MAC_SURFACE,
    type NotificationShown,
    WINDOW_HANDLERS,
    type WindowSurface,
    withoutMacRoles,
} from './windowDriver.ts'
import { blankPage } from './windowPage.ts'
import type { LauncherThread, WindowHost } from './windowThread.ts'

const P = FFIType.ptr
const i32 = FFIType.i32
const u32 = FFIType.u32
const i64 = FFIType.i64
const u64 = FFIType.u64
const bool = FFIType.bool
const VOID = FFIType.void
const cstring = FFIType.cstring
const f64 = FFIType.f64

/** 38.373 — what to install where a library is missing, by the file `dlopen` asked for. */
const PACKAGES =
    'WebKitGTK 6.0 and GTK 4 — `libwebkitgtk-6.0-4` on Debian and Ubuntu, `webkitgtk6.0` on Fedora, `webkitgtk-6.0` on Arch'

/** Opens `file`, or throws naming what to install (38.373). */
function library<Symbols extends Record<string, FFIFunction>>(
    file: string,
    symbols: Symbols,
) {
    return pointerLibrary(
        file,
        symbols,
        (missing, reason) =>
            new Error(
                `abide: the window needs ${PACKAGES}, and ${missing} could not be loaded (${reason}). RULEBOOK 38.373.`,
            ),
    )
}

const GLIB = library('libglib-2.0.so.0', {
    g_main_context_iteration: { args: [P, bool], returns: bool },
    g_free: { args: [P], returns: VOID },
    g_unix_signal_add: { args: [i32, P, P], returns: u32 },
    g_get_user_special_dir: { args: [i32], returns: P },
    g_variant_parse: { args: [P, cstring, P, P, P], returns: P },
    g_variant_get_child_value: { args: [P, u64], returns: P },
    g_variant_get_uint32: { args: [P], returns: u32 },
    g_variant_unref: { args: [P], returns: VOID },
    g_variant_new_string: { args: [cstring], returns: P },
})
const GOBJECT = library('libgobject-2.0.so.0', {
    g_signal_connect_data: {
        args: [P, cstring, P, P, P, i32],
        returns: u64,
    },
    g_object_new_with_properties: { args: [u64, u32, P, P], returns: P },
    g_object_set_property: { args: [P, cstring, P], returns: VOID },
    g_value_init: { args: [P, u64], returns: P },
    g_value_set_boolean: { args: [P, bool], returns: VOID },
    g_object_ref: { args: [P], returns: P },
    g_object_unref: { args: [P], returns: VOID },
    g_type_check_instance_is_a: { args: [P, u64], returns: bool },
})
const GIO = library('libgio-2.0.so.0', {
    g_menu_new: { args: [], returns: P },
    g_menu_append_submenu: { args: [P, cstring, P], returns: VOID },
    g_menu_append_section: { args: [P, P, P], returns: VOID },
    g_menu_append_item: { args: [P, P], returns: VOID },
    g_menu_item_new: { args: [cstring, cstring], returns: P },
    g_menu_item_set_attribute_value: { args: [P, cstring, P], returns: VOID },
    g_simple_action_group_new: { args: [], returns: P },
    g_simple_action_new: { args: [cstring, P], returns: P },
    g_action_map_add_action: { args: [P, P], returns: VOID },
    g_bus_get_sync: { args: [i32, P, P], returns: P },
    g_dbus_connection_call: {
        args: [P, cstring, cstring, cstring, cstring, P, P, i32, i32, P, P, P],
        returns: VOID,
    },
    g_dbus_connection_call_finish: { args: [P, P, P], returns: P },
    g_dbus_connection_signal_subscribe: {
        args: [P, P, cstring, cstring, cstring, P, i32, P, P, P],
        returns: u32,
    },
    g_dbus_connection_emit_signal: {
        args: [P, P, cstring, cstring, cstring, P, P],
        returns: bool,
    },
    g_app_info_launch_default_for_uri: { args: [cstring, P, P], returns: bool },
})
const GTK = library('libgtk-4.so.1', {
    gtk_init_check: { args: [], returns: bool },
    gtk_window_new: { args: [], returns: P },
    gtk_window_set_title: { args: [P, cstring], returns: VOID },
    gtk_window_set_default_size: { args: [P, i32, i32], returns: VOID },
    gtk_window_set_resizable: { args: [P, bool], returns: VOID },
    gtk_window_set_child: { args: [P, P], returns: VOID },
    gtk_window_present: { args: [P], returns: VOID },
    gtk_window_close: { args: [P], returns: VOID },
    gtk_window_minimize: { args: [P], returns: VOID },
    gtk_window_maximize: { args: [P], returns: VOID },
    gtk_window_unmaximize: { args: [P], returns: VOID },
    gtk_window_is_maximized: { args: [P], returns: bool },
    gtk_window_fullscreen: { args: [P], returns: VOID },
    gtk_window_unfullscreen: { args: [P], returns: VOID },
    gtk_window_is_fullscreen: { args: [P], returns: bool },
    gtk_widget_set_size_request: { args: [P, i32, i32], returns: VOID },
    gtk_widget_set_vexpand: { args: [P, bool], returns: VOID },
    gtk_widget_set_hexpand: { args: [P, bool], returns: VOID },
    gtk_widget_insert_action_group: { args: [P, cstring, P], returns: VOID },
    gtk_widget_add_controller: { args: [P, P], returns: VOID },
    gtk_widget_remove_controller: { args: [P, P], returns: VOID },
    gtk_box_new: { args: [i32, i32], returns: P },
    gtk_box_append: { args: [P, P], returns: VOID },
    gtk_box_remove: { args: [P, P], returns: VOID },
    gtk_box_prepend: { args: [P, P], returns: VOID },
    gtk_popover_menu_bar_new_from_model: { args: [P], returns: P },
    gtk_settings_get_default: { args: [], returns: P },
    gtk_shortcut_controller_new: { args: [], returns: P },
    gtk_shortcut_controller_set_scope: { args: [P, i32], returns: VOID },
    gtk_shortcut_controller_add_shortcut: { args: [P, P], returns: VOID },
    gtk_shortcut_new: { args: [P, P], returns: P },
    gtk_shortcut_trigger_parse_string: { args: [cstring], returns: P },
    gtk_named_action_new: { args: [cstring], returns: P },
    gtk_gesture_click_new: { args: [], returns: P },
    gtk_gesture_single_set_button: { args: [P, u32], returns: VOID },
    gtk_event_controller_set_propagation_phase: {
        args: [P, i32],
        returns: VOID,
    },
    gtk_event_controller_get_current_event_device: { args: [P], returns: P },
    gtk_event_controller_get_current_event_time: { args: [P], returns: u32 },
    gtk_native_get_surface: { args: [P], returns: P },
    gtk_widget_compute_point: { args: [P, P, P, P], returns: bool },
    gtk_alert_dialog_get_type: { args: [], returns: u64 },
    gtk_alert_dialog_set_message: { args: [P, cstring], returns: VOID },
    gtk_alert_dialog_set_buttons: { args: [P, P], returns: VOID },
    gtk_alert_dialog_set_cancel_button: { args: [P, i32], returns: VOID },
    gtk_alert_dialog_set_default_button: { args: [P, i32], returns: VOID },
    gtk_alert_dialog_set_modal: { args: [P, bool], returns: VOID },
    gtk_alert_dialog_choose: { args: [P, P, P, P, P], returns: VOID },
    gtk_alert_dialog_choose_finish: { args: [P, P, P], returns: i32 },
    gdk_toplevel_begin_move: {
        args: [P, P, i32, f64, f64, u32],
        returns: VOID,
    },
})
const WEBKIT = library('libwebkitgtk-6.0.so.4', {
    webkit_web_view_new: { args: [], returns: P },
    webkit_web_view_get_settings: { args: [P], returns: P },
    webkit_web_view_load_uri: { args: [P, cstring], returns: VOID },
    webkit_web_view_load_html: { args: [P, cstring, P], returns: VOID },
    webkit_web_view_reload: { args: [P], returns: VOID },
    webkit_web_view_get_zoom_level: { args: [P], returns: f64 },
    webkit_web_view_set_zoom_level: { args: [P, f64], returns: VOID },
    webkit_web_view_get_title: { args: [P], returns: P },
    webkit_web_view_evaluate_javascript: {
        args: [P, cstring, i64, P, P, P, P, P],
        returns: VOID,
    },
    webkit_web_view_execute_editing_command: {
        args: [P, cstring],
        returns: VOID,
    },
    webkit_web_view_set_background_color: { args: [P, P], returns: VOID },
    webkit_web_view_get_user_content_manager: { args: [P], returns: P },
    webkit_web_view_get_network_session: { args: [P], returns: P },
    webkit_settings_get_user_agent: { args: [P], returns: P },
    webkit_settings_set_user_agent: { args: [P, cstring], returns: VOID },
    webkit_settings_set_enable_developer_extras: {
        args: [P, bool],
        returns: VOID,
    },
    webkit_settings_set_enable_write_console_messages_to_stdout: {
        args: [P, bool],
        returns: VOID,
    },
    webkit_settings_set_enable_fullscreen: { args: [P, bool], returns: VOID },
    webkit_user_script_new: { args: [cstring, i32, i32, P, P], returns: P },
    webkit_user_script_unref: { args: [P], returns: VOID },
    webkit_user_content_manager_add_script: { args: [P, P], returns: VOID },
    webkit_user_content_manager_remove_all_scripts: {
        args: [P],
        returns: VOID,
    },
    webkit_user_content_manager_register_script_message_handler: {
        args: [P, cstring, P],
        returns: bool,
    },
    webkit_policy_decision_ignore: { args: [P], returns: VOID },
    webkit_policy_decision_download: { args: [P], returns: VOID },
    webkit_navigation_policy_decision_get_navigation_action: {
        args: [P],
        returns: P,
    },
    webkit_navigation_action_get_request: { args: [P], returns: P },
    webkit_uri_request_get_uri: { args: [P], returns: P },
    webkit_response_policy_decision_get_response: { args: [P], returns: P },
    webkit_response_policy_decision_is_mime_type_supported: {
        args: [P],
        returns: bool,
    },
    webkit_uri_response_get_http_headers: { args: [P], returns: P },
    webkit_download_set_destination: { args: [P, cstring], returns: VOID },
    webkit_permission_request_allow: { args: [P], returns: VOID },
    webkit_permission_request_deny: { args: [P], returns: VOID },
    webkit_geolocation_permission_request_get_type: { args: [], returns: u64 },
    webkit_user_media_permission_request_get_type: { args: [], returns: u64 },
    webkit_notification_permission_request_get_type: { args: [], returns: u64 },
    webkit_print_operation_new: { args: [P], returns: P },
    webkit_print_operation_run_dialog: { args: [P, P], returns: i32 },
})
const SOUP = library('libsoup-3.0.so.0', {
    soup_message_headers_get_one: { args: [P, cstring], returns: P },
})
const JSC = library('libjavascriptcoregtk-6.0.so.1', {
    jsc_value_to_string: { args: [P], returns: P },
})

// GLib's own numbers, as its headers give them.
const G_TYPE_BOOLEAN = 5 << 2
const GVALUE_BYTES = 24
const GTK_ORIENTATION_VERTICAL = 1
const GTK_SHORTCUT_SCOPE_GLOBAL = 2
const GTK_PHASE_CAPTURE = 1
const G_BUS_TYPE_SESSION = 2
const G_USER_DIRECTORY_DOWNLOAD = 2
const WEBKIT_INJECT_TOP_FRAME = 1
const WEBKIT_INJECT_AT_DOCUMENT_START = 0
const POLICY_NAVIGATION_ACTION = 0
const POLICY_NEW_WINDOW_ACTION = 1
const POLICY_RESPONSE = 2
const SIGINT = 2
const SIGTERM = 15

// Kept for the process's life: GLib holds each one as a callback it may call at any time.
const CALLBACKS: JSCallback[] = []
function callback(
    run: (...args: never[]) => unknown,
    args: FFIType[],
    returns: FFIType = VOID,
): Pointer {
    const made = new JSCallback(run as (...args: unknown[]) => unknown, {
        args,
        returns,
    })
    CALLBACKS.push(made)
    return made.ptr as Pointer
}

/** Connects `run` to `signal` of `instance`, handed the signal's own arguments, `args` — not the instance, nor the user data. */
function connect(
    instance: Pointer | null,
    signal: string,
    run: (...args: never[]) => unknown,
    args: FFIType[],
    returns: FFIType = VOID,
): void {
    const count = args.length
    GOBJECT.symbols.g_signal_connect_data(
        instance,
        text(signal),
        callback(
            (...given: never[]) => run(...given.slice(1, 1 + count)),
            [P, ...args, P],
            returns,
        ),
        null,
        null,
        0,
    )
}

const ENCODER = new TextEncoder()
function text(value: string): Buffer {
    return Buffer.from(ENCODER.encode(`${value}\0`))
}

/** The text a `char *` GLib owns holds, freed where `owned`. */
function stringAt(address: Pointer | null, owned = false): string {
    if (address === null) return ''
    const value = new CString(address).toString()
    if (owned) GLIB.symbols.g_free(address)
    return value
}

/** Sets the boolean property `name` of `object` through a `GValue`. */
function setBooleanProperty(
    object: Pointer | null,
    name: string,
    value: boolean,
): void {
    const holder = new Uint8Array(GVALUE_BYTES)
    GOBJECT.symbols.g_value_init(ptr(holder), G_TYPE_BOOLEAN)
    GOBJECT.symbols.g_value_set_boolean(ptr(holder), value)
    GOBJECT.symbols.g_object_set_property(object, text(name), ptr(holder))
}

/** `GDK_BUTTON_PRIMARY`. */
const PRIMARY_BUTTON = 1

/** A `GdkRGBA`: four floats, each of 0 to 1. */
function rgba([red, green, blue]: [number, number, number]): Float32Array {
    return new Float32Array([red / 255, green / 255, blue / 255, 1])
}

/** 38.374 — a `MenuItem`'s `key` in GTK's accelerator spelling. */
function accelerator(key: string | undefined): string | undefined {
    const shortcut = menuShortcut(key)
    if (shortcut === undefined) return undefined
    let spelled = ''
    if (shortcut.control) spelled += '<Control>'
    if (shortcut.shift) spelled += '<Shift>'
    if (shortcut.alt) spelled += '<Alt>'
    if (shortcut.system) spelled += '<Super>'
    const name =
        GTK_KEY_NAMES[shortcut.key] ??
        (shortcut.functionKey === undefined
            ? shortcut.key
            : `F${shortcut.functionKey}`)
    return `${spelled}${name}`
}

const GTK_KEY_NAMES: Record<string, string> = {
    enter: 'Return',
    return: 'Return',
    tab: 'Tab',
    escape: 'Escape',
    backspace: 'BackSpace',
    delete: 'Delete',
    arrowup: 'Up',
    arrowdown: 'Down',
    arrowleft: 'Left',
    arrowright: 'Right',
    '+': 'plus',
    '-': 'minus',
}

/** Hands the main thread to GLib for good, from the next turn of bun's loop. */
function sleepInGlib(): void {
    const turn = (): void => {
        GLIB.symbols.g_main_context_iteration(null, true)
        setImmediate(turn)
    }
    setImmediate(turn)
}

/**
 * Opens the app's window on a blank page, hands the main thread to GLib, and answers how to point
 * the window at an address. 38.376 — `vibrancy`, `shadow`, `titlebar`, `maxWidth`, `maxHeight`,
 * `alwaysOnTop`, `rememberFrame`, `dock` and `menuBarExtra` have nothing in GTK 4 to change.
 */
function openGtkWindow(
    appName: string,
    version: string,
    options: Launcher,
    base: string,
    background: [number, number, number] | null,
    launcher: LauncherThread,
): (address: string) => void {
    if (!GTK.symbols.gtk_init_check())
        throw new Error(
            'abide: the window could not reach a display: DISPLAY and WAYLAND_DISPLAY name none this process can open. RULEBOOK 38.373.',
        )
    // 38.157.
    if (options.appearance !== 'system')
        setBooleanProperty(
            GTK.symbols.gtk_settings_get_default(),
            'gtk-application-prefer-dark-theme',
            options.appearance === 'dark',
        )
    const window = GTK.symbols.gtk_window_new()
    GTK.symbols.gtk_window_set_title(window, text(appName))
    GTK.symbols.gtk_window_set_default_size(
        window,
        options.width,
        options.height,
    )
    GTK.symbols.gtk_window_set_resizable(window, options.resizable)
    const column = GTK.symbols.gtk_box_new(GTK_ORIENTATION_VERTICAL, 0)
    GTK.symbols.gtk_window_set_child(window, column)

    const view = WEBKIT.symbols.webkit_web_view_new()
    GTK.symbols.gtk_widget_set_vexpand(view, true)
    GTK.symbols.gtk_widget_set_hexpand(view, true)
    // 38.86 — the page's own floor, which the window cannot shrink past.
    GTK.symbols.gtk_widget_set_size_request(
        view,
        options.minWidth,
        options.minHeight,
    )
    GTK.symbols.gtk_box_append(column, view)
    const settings = WEBKIT.symbols.webkit_web_view_get_settings(view)
    // 38.140 — WebKitGTK's own agent, the app's version and name after it.
    WEBKIT.symbols.webkit_settings_set_user_agent(
        settings,
        text(
            `${stringAt(WEBKIT.symbols.webkit_settings_get_user_agent(settings))} ${nativeUserAgentSuffix(version, appName)}`,
        ),
    )
    // 38.163.
    WEBKIT.symbols.webkit_settings_set_enable_developer_extras(
        settings,
        options.inspector,
    )
    // The page's console in the app's log (38.186) too, where its developer tools are on.
    WEBKIT.symbols.webkit_settings_set_enable_write_console_messages_to_stdout(
        settings,
        options.inspector,
    )
    // 38.159, 38.191.
    WEBKIT.symbols.webkit_settings_set_enable_fullscreen(
        settings,
        options.fullScreen,
    )
    if (background !== null)
        WEBKIT.symbols.webkit_web_view_set_background_color(
            view,
            ptr(rgba(background)),
        )
    WEBKIT.symbols.webkit_web_view_load_html(
        view,
        text(blankPage(background)),
        null,
    )
    // The window is titled by the page it shows.
    connect(
        view,
        'notify::title',
        () => {
            const title = stringAt(
                WEBKIT.symbols.webkit_web_view_get_title(view),
            )
            GTK.symbols.gtk_window_set_title(window, text(title || appName))
        },
        [P],
    )

    // 38.155 — THE PRESS A DRAG STARTS FROM, seen before the page sees it: the page posts `drag` a
    // moment after its press, and GTK moves a window from the press's own device, place and time.
    const press = {
        device: null as Pointer | null,
        x: 0,
        y: 0,
        time: 0,
    }
    const presses = GTK.symbols.gtk_gesture_click_new()
    GTK.symbols.gtk_gesture_single_set_button(presses, PRIMARY_BUTTON)
    GTK.symbols.gtk_event_controller_set_propagation_phase(
        presses,
        GTK_PHASE_CAPTURE,
    )
    connect(
        presses,
        'pressed',
        (_count: number, x: number, y: number) => {
            press.device =
                GTK.symbols.gtk_event_controller_get_current_event_device(
                    presses,
                )
            press.time =
                GTK.symbols.gtk_event_controller_get_current_event_time(presses)
            const from = new Float32Array([x, y])
            const to = new Float32Array(2)
            if (
                GTK.symbols.gtk_widget_compute_point(
                    view,
                    window,
                    ptr(from),
                    ptr(to),
                )
            ) {
                press.x = to[0] as number
                press.y = to[1] as number
            }
        },
        [i32, f64, f64],
    )
    GTK.symbols.gtk_widget_add_controller(view, presses)

    const manager =
        WEBKIT.symbols.webkit_web_view_get_user_content_manager(view)
    let menuBar: Pointer | null = null
    let shortcuts: Pointer | null = null
    // What each menu action runs, by the number its one callback is handed as the user data.
    let actions = 0
    const choices = new Map<number, () => void>()
    const activated = callback(
        (_action: never, _parameter: never, key: Pointer) =>
            choices.get(Number(key))?.(),
        [P, P, P],
    )
    const desktopId = `${process.execPath.slice(process.execPath.lastIndexOf('/') + 1)}.desktop`
    const session = GIO.symbols.g_bus_get_sync(G_BUS_TYPE_SESSION, null, null)
    // 38.190 — each notification shown, by its id, to the id the server gave it; and the page's back.
    const shownIds = new Map<string, number>()
    const pageIds = new Map<number, string>()

    const evaluate = (script: string): void => {
        WEBKIT.symbols.webkit_web_view_evaluate_javascript(
            view,
            text(script),
            -1,
            null,
            null,
            null,
            null,
            null,
        )
    }
    const edit = (command: string) => (): void => {
        WEBKIT.symbols.webkit_web_view_execute_editing_command(
            view,
            text(command),
        )
    }
    const surface: WindowSurface = {
        ...NON_MAC_SURFACE,
        load: (address: string) =>
            WEBKIT.symbols.webkit_web_view_load_uri(view, text(address)),
        reload: () => WEBKIT.symbols.webkit_web_view_reload(view),
        openOutside,
        evaluate,
        evaluateEvery: evaluate,
        installScripts: (window: readonly string[], every: string) => {
            WEBKIT.symbols.webkit_user_content_manager_remove_all_scripts(
                manager,
            )
            for (const source of [...window, every]) {
                const script = WEBKIT.symbols.webkit_user_script_new(
                    text(source),
                    WEBKIT_INJECT_TOP_FRAME,
                    WEBKIT_INJECT_AT_DOCUMENT_START,
                    null,
                    null,
                )
                WEBKIT.symbols.webkit_user_content_manager_add_script(
                    manager,
                    script,
                )
                WEBKIT.symbols.webkit_user_script_unref(script)
            }
        },
        front: () => GTK.symbols.gtk_window_present(window),
        close: () => GTK.symbols.gtk_window_close(window),
        zoom: () =>
            GTK.symbols.gtk_window_is_maximized(window)
                ? GTK.symbols.gtk_window_unmaximize(window)
                : GTK.symbols.gtk_window_maximize(window),
        pageZoom: () => WEBKIT.symbols.webkit_web_view_get_zoom_level(view),
        setPageZoom: (zoom) =>
            WEBKIT.symbols.webkit_web_view_set_zoom_level(view, zoom),
        roles: {
            minimize: () => GTK.symbols.gtk_window_minimize(window),
            fullscreen: () => {
                if (!options.fullScreen) return
                if (GTK.symbols.gtk_window_is_fullscreen(window))
                    GTK.symbols.gtk_window_unfullscreen(window)
                else GTK.symbols.gtk_window_fullscreen(window)
            },
            undo: edit('Undo'),
            redo: edit('Redo'),
            cut: edit('Cut'),
            copy: edit('Copy'),
            paste: edit('Paste'),
            selectAll: edit('SelectAll'),
        },
        setBackground: (color: [number, number, number]) =>
            WEBKIT.symbols.webkit_web_view_set_background_color(
                view,
                ptr(rgba(color)),
            ),
        drag: () => {
            if (press.device === null) return
            GTK.symbols.gdk_toplevel_begin_move(
                GTK.symbols.gtk_native_get_surface(window),
                press.device,
                PRIMARY_BUTTON,
                press.x,
                press.y,
                press.time,
            )
        },
        print: () =>
            WEBKIT.symbols.webkit_print_operation_run_dialog(
                WEBKIT.symbols.webkit_print_operation_new(view),
                window,
            ),
        ask: (message, cancellable, answered) =>
            ask(window, message, cancellable, answered),
        setMenu: (
            menu: NativeMenuItem[],
            choose: (item: MenuChoice) => void,
        ) => {
            choices.clear()
            const group = GIO.symbols.g_simple_action_group_new()
            const controller = GTK.symbols.gtk_shortcut_controller_new()
            GTK.symbols.gtk_shortcut_controller_set_scope(
                controller,
                GTK_SHORTCUT_SCOPE_GLOBAL,
            )
            // Names unique across every menu built, so an action of an earlier bar is never one of this one's.
            const action = (
                item: MenuChoice,
                keys: string | undefined,
            ): string => {
                actions += 1
                const name = `item${actions}`
                const made = GIO.symbols.g_simple_action_new(text(name), null)
                choices.set(actions, () => choose(item))
                GOBJECT.symbols.g_signal_connect_data(
                    made,
                    text('activate'),
                    activated,
                    actions as never,
                    null,
                    0,
                )
                GIO.symbols.g_action_map_add_action(group, made)
                if (keys !== undefined)
                    GTK.symbols.gtk_shortcut_controller_add_shortcut(
                        controller,
                        GTK.symbols.gtk_shortcut_new(
                            GTK.symbols.gtk_shortcut_trigger_parse_string(
                                // 38.383 — `|` is GTK's own "or".
                                text(keys.replace(/^(.*>)plus$/, '$&|$1equal')),
                            ),
                            GTK.symbols.gtk_named_action_new(
                                text(`menu.${name}`),
                            ),
                        ),
                    )
                return name
            }
            // A separator is where one section of a GTK menu ends and the next begins.
            const build = (items: NativeMenuItem[]): Pointer | null => {
                const menu = GIO.symbols.g_menu_new()
                let section = GIO.symbols.g_menu_new()
                const close = (): void => {
                    GIO.symbols.g_menu_append_section(menu, null, section)
                    section = GIO.symbols.g_menu_new()
                }
                for (const item of items) {
                    if (item === 'separator') {
                        close()
                        continue
                    }
                    if (item.items !== undefined) {
                        GIO.symbols.g_menu_append_submenu(
                            section,
                            text(item.label),
                            build(item.items),
                        )
                        continue
                    }
                    const keys = accelerator(item.key)
                    const entry = GIO.symbols.g_menu_item_new(
                        text(item.label),
                        text(`menu.${action(item, keys)}`),
                    )
                    if (keys !== undefined)
                        GIO.symbols.g_menu_item_set_attribute_value(
                            entry,
                            text('accel'),
                            GLIB.symbols.g_variant_new_string(text(keys)),
                        )
                    GIO.symbols.g_menu_append_item(section, entry)
                }
                close()
                return menu
            }
            const model = build(withoutMacRoles(menu))
            GTK.symbols.gtk_widget_insert_action_group(
                window,
                text('menu'),
                group,
            )
            const bar = GTK.symbols.gtk_popover_menu_bar_new_from_model(model)
            if (menuBar !== null) GTK.symbols.gtk_box_remove(column, menuBar)
            GTK.symbols.gtk_box_prepend(column, bar)
            menuBar = bar
            if (shortcuts !== null)
                GTK.symbols.gtk_widget_remove_controller(window, shortcuts)
            GTK.symbols.gtk_widget_add_controller(window, controller)
            shortcuts = controller
        },
        notify: (notification: NotificationShown) => {
            if (session === null) return
            const replaces = shownIds.get(notification.id) ?? 0
            const parameters = GLIB.symbols.g_variant_parse(
                null,
                text(
                    `(${gvariantString(appName)}, uint32 ${replaces}, '', ${gvariantString(notification.title)}, ${gvariantString(notification.body)}, ['default', ${gvariantString('Open')}], {'desktop-entry': <${gvariantString(desktopId.replace(/\.desktop$/, ''))}>${notification.silent ? ", 'suppress-sound': <true>" : ''}}, -1)`,
                ),
                null,
                null,
                null,
            )
            GIO.symbols.g_dbus_connection_call(
                session,
                text('org.freedesktop.Notifications'),
                text('/org/freedesktop/Notifications'),
                text('org.freedesktop.Notifications'),
                text('Notify'),
                parameters,
                null,
                0,
                -1,
                null,
                callback(
                    (_connection: never, result: Pointer) => {
                        const reply = GIO.symbols.g_dbus_connection_call_finish(
                            session,
                            result,
                            null,
                        )
                        if (reply === null) return
                        const id = GLIB.symbols.g_variant_get_uint32(
                            GLIB.symbols.g_variant_get_child_value(reply, 0),
                        )
                        shownIds.set(notification.id, id)
                        pageIds.set(id, notification.id)
                        GLIB.symbols.g_variant_unref(reply)
                    },
                    [P, P, P],
                ),
                null,
            )
        },
        closeNotification: (id: string) => {
            const shown = shownIds.get(id)
            if (session === null || shown === undefined) return
            shownIds.delete(id)
            pageIds.delete(shown)
            GIO.symbols.g_dbus_connection_call(
                session,
                text('org.freedesktop.Notifications'),
                text('/org/freedesktop/Notifications'),
                text('org.freedesktop.Notifications'),
                text('CloseNotification'),
                GLIB.symbols.g_variant_parse(
                    null,
                    text(`(uint32 ${shown},)`),
                    null,
                    null,
                    null,
                ),
                null,
                0,
                -1,
                null,
                null,
                null,
            )
        },
        // 38.188, 38.374 — the count on the app's launcher entry, as the Unity launcher API has it,
        // which docks and panels that show one read.
        setBadge: (label: string) => {
            if (session === null) return
            const count = Number.parseInt(label, 10)
            const visible = label !== ''
            GIO.symbols.g_dbus_connection_emit_signal(
                session,
                null,
                text('/'),
                text('com.canonical.Unity.LauncherEntry'),
                text('Update'),
                GLIB.symbols.g_variant_parse(
                    null,
                    text(
                        `(${gvariantString(`application://${desktopId}`)}, {'count': <int64 ${Number.isFinite(count) ? count : 1}>, 'count-visible': <${visible}>})`,
                    ),
                    null,
                    null,
                    null,
                ),
                null,
            )
        },
    }
    const driven = driveWindow(
        appName,
        version,
        options,
        base,
        launcher,
        surface,
    )
    for (const name of WINDOW_HANDLERS) {
        WEBKIT.symbols.webkit_user_content_manager_register_script_message_handler(
            manager,
            text(name),
            null,
        )
        connect(
            manager,
            `script-message-received::${name}`,
            (value: Pointer) =>
                driven.hear(
                    name,
                    stringAt(JSC.symbols.jsc_value_to_string(value), true),
                ),
            [P],
        )
    }
    // 38.190 — a click on a notification this app showed brings the window forward on its page.
    if (session !== null)
        GIO.symbols.g_dbus_connection_signal_subscribe(
            session,
            null,
            text('org.freedesktop.Notifications'),
            text('ActionInvoked'),
            text('/org/freedesktop/Notifications'),
            null,
            0,
            callback(
                (
                    _connection: never,
                    _sender: never,
                    _path: never,
                    _interface: never,
                    _signal: never,
                    parameters: Pointer,
                ) => {
                    const id = GLIB.symbols.g_variant_get_uint32(
                        GLIB.symbols.g_variant_get_child_value(parameters, 0),
                    )
                    const page = pageIds.get(id)
                    if (page === undefined) return
                    pageIds.delete(id)
                    shownIds.delete(page)
                    driven.clicked(page)
                },
                [P, P, P, P, P, P, P],
            ),
            null,
            null,
        )
    // 38.174, 38.176, 38.192 — WHAT A PAGE ASKS OF ITS WINDOW, as WebKitGTK asks it: a scheme it cannot
    // load is the system's to open, a new window onto the app is the window, and an answer it cannot
    // show, or one sent as an attachment, is saved.
    connect(
        view,
        'decide-policy',
        (decision: Pointer, type: number) => {
            if (type === POLICY_RESPONSE) {
                const response =
                    WEBKIT.symbols.webkit_response_policy_decision_get_response(
                        decision,
                    )
                const headers =
                    WEBKIT.symbols.webkit_uri_response_get_http_headers(
                        response,
                    )
                const disposition =
                    headers === null
                        ? ''
                        : stringAt(
                              SOUP.symbols.soup_message_headers_get_one(
                                  headers,
                                  text('Content-Disposition'),
                              ),
                          )
                if (
                    isAttachment(disposition) ||
                    !WEBKIT.symbols.webkit_response_policy_decision_is_mime_type_supported(
                        decision,
                    )
                ) {
                    WEBKIT.symbols.webkit_policy_decision_download(decision)
                    return true
                }
                return false
            }
            if (
                type !== POLICY_NAVIGATION_ACTION &&
                type !== POLICY_NEW_WINDOW_ACTION
            )
                return false
            const uri = stringAt(
                WEBKIT.symbols.webkit_uri_request_get_uri(
                    WEBKIT.symbols.webkit_navigation_action_get_request(
                        WEBKIT.symbols.webkit_navigation_policy_decision_get_navigation_action(
                            decision,
                        ),
                    ),
                ),
            )
            if (type === POLICY_NEW_WINDOW_ACTION) driven.newWindow(uri)
            else if (driven.loads(uri)) return false
            WEBKIT.symbols.webkit_policy_decision_ignore(decision)
            return true
        },
        [P, i32],
        bool,
    )
    // 38.192 — saved to the person's Downloads folder, under the name it suggests, numbered where taken.
    const downloads =
        stringAt(
            GLIB.symbols.g_get_user_special_dir(G_USER_DIRECTORY_DOWNLOAD),
        ) || `${homedir()}/Downloads`
    connect(
        WEBKIT.symbols.webkit_web_view_get_network_session(view),
        'download-started',
        (download: Pointer) => {
            let saving = ''
            connect(
                download,
                'decide-destination',
                (suggested: Pointer) => {
                    saving = freePath(
                        downloads,
                        stringAt(suggested) || 'download',
                    )
                    WEBKIT.symbols.webkit_download_set_destination(
                        download,
                        text(saving),
                    )
                    return true
                },
                [P],
                bool,
            )
            connect(
                download,
                'failed',
                () =>
                    driven.downloadFailed(
                        saving.slice(saving.lastIndexOf('/') + 1),
                    ),
                [P],
            )
        },
        [P],
    )
    // 38.194 — the camera, the microphone and the person's location, once the person allows it.
    connect(
        view,
        'permission-request',
        (request: Pointer) => {
            const is = (type: bigint | number): boolean =>
                GOBJECT.symbols.g_type_check_instance_is_a(
                    request,
                    type as never,
                )
            if (
                is(
                    WEBKIT.symbols.webkit_notification_permission_request_get_type(),
                )
            ) {
                WEBKIT.symbols.webkit_permission_request_allow(request)
                return true
            }
            const reached = is(
                WEBKIT.symbols.webkit_geolocation_permission_request_get_type(),
            )
                ? 'location'
                : is(
                        WEBKIT.symbols.webkit_user_media_permission_request_get_type(),
                    )
                  ? 'capture'
                  : undefined
            if (reached === undefined) return false
            // Held until the person answers, which is after WebKit has let go of it.
            GOBJECT.symbols.g_object_ref(request)
            driven.allow(reached, (allowed) => {
                if (allowed)
                    WEBKIT.symbols.webkit_permission_request_allow(request)
                else WEBKIT.symbols.webkit_permission_request_deny(request)
                GOBJECT.symbols.g_object_unref(request)
            })
            return true
        },
        [P],
        bool,
    )
    // 38.76 — the app is stopped first, and the process ends after.
    connect(
        window,
        'close-request',
        () => {
            driven.quit()
            return true
        },
        [],
        bool,
    )
    for (const signal of [SIGTERM, SIGINT])
        GLIB.symbols.g_unix_signal_add(
            signal,
            callback(
                () => {
                    driven.quit()
                    return true
                },
                [P],
                bool,
            ),
            null,
        )
    GTK.symbols.gtk_window_present(window)
    sleepInGlib()
    return driven.navigate
}

/** `value` as a GVariant text string, quoted for `g_variant_parse`. */
function gvariantString(value: string): string {
    return `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`
}

/** 38.174 — hands `uri` to the app the desktop opens it with. */
function openOutside(uri: string): void {
    if (!GIO.symbols.g_app_info_launch_default_for_uri(text(uri), null, null))
        opened(uri)
}

// What answers each dialog open with the button chosen, by the number its callback is handed.
const ASKED = new Map<number, (chosen: number) => void>()
let asked = 0
let dialogAnswered: Pointer | null = null

/** 38.178 — a dialog modal to `window`, telling `answered` whether it was accepted. */
function ask(
    window: Pointer | null,
    message: string,
    cancellable: boolean,
    answered?: (accepted: boolean) => void,
): void {
    dialogAnswered ??= callback(
        (dialog: Pointer, result: Pointer, key: Pointer) => {
            const chosen = GTK.symbols.gtk_alert_dialog_choose_finish(
                dialog,
                result,
                null,
            )
            const answer = ASKED.get(Number(key))
            ASKED.delete(Number(key))
            GOBJECT.symbols.g_object_unref(dialog)
            answer?.(chosen)
        },
        [P, P, P],
    )
    const dialog = GOBJECT.symbols.g_object_new_with_properties(
        GTK.symbols.gtk_alert_dialog_get_type(),
        0,
        null,
        null,
    )
    GTK.symbols.gtk_alert_dialog_set_message(dialog, text(message))
    const labels = cancellable ? ['Cancel', 'OK'] : ['OK']
    const words = labels.map(text)
    const list = new BigUint64Array(labels.length + 1)
    for (const [index, word] of words.entries()) list[index] = BigInt(ptr(word))
    GTK.symbols.gtk_alert_dialog_set_buttons(dialog, ptr(list))
    GTK.symbols.gtk_alert_dialog_set_cancel_button(dialog, 0)
    GTK.symbols.gtk_alert_dialog_set_default_button(dialog, labels.length - 1)
    GTK.symbols.gtk_alert_dialog_set_modal(dialog, true)
    asked += 1
    const key = asked
    ASKED.set(key, (chosen) => answered?.(!cancellable || chosen === 1))
    // The labels must outlive the call that copies them.
    void words
    GTK.symbols.gtk_alert_dialog_choose(
        dialog,
        window,
        null,
        dialogAnswered,
        key as never,
    )
}

/** The main thread's wake is GLib's own, which `wakeGtkWindow` reaches from the launcher's thread. */
function openWakePort(): number {
    return 1
}

/** The Linux window, as `windowThread` asks a platform's for it. */
export function gtkWindow(): WindowHost {
    return {
        openWakePort,
        openNativeWindow: openGtkWindow,
    }
}
