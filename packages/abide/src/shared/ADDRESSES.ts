// EVERY ADDRESS THE FRAMEWORK ANSWERS AT, named once for the sides that have to agree about them:
// the build writes them into the browser's bundle, the server answers them, the compiler files
// handlers under them, and a browser dials them. A leaf, with no imports of its own, for the
// reason every constant crossing a seam is one — a string spelled out on two sides is a request
// that silently reaches nothing.

/**
 * The namespace every framework address lives under.
 *
 * UNDER `/__abide`, which is the namespace the framework's own addresses live in (20.4, 25.1).
 * That is what keeps the app's routes and abide's own addresses from colliding: a route whose first
 * segment is `__abide` is refused at build (23.17), so nothing can be shadowed at run time. 38.20
 * is the clause.
 */
export const ABIDE_ADDRESS = '/__abide'

/**
 * Where the browser bundle is served.
 *
 * The bundle's own address below `ABIDE_ADDRESS` (38.16, 38.20). One request path answers
 * everything under `ABIDE_ADDRESS` and the command supplying the app decides what is there, so a
 * command with a second address of its own — the reload client `abide dev` serves (38.17) — adds
 * one rather than a lane.
 */
export const CLIENT_ADDRESS = `${ABIDE_ADDRESS}/client`

/** Where a private handler is answered, below its file's path and then its name (16.70). */
export const PRIVATE_HANDLERS_ADDRESS = `${ABIDE_ADDRESS}/handlers`

/** Where the page the menu bar extra's panel shows is answered, outside every layout (38.167). */
export const MENU_BAR_ADDRESS = `${ABIDE_ADDRESS}/menubar`

// 20.4, 20.8, 36.6 — the generated surfaces, which the CLI reaches as well as the server answers.

/** The generated OpenAPI document. */
export const OPENAPI_ADDRESS = `${ABIDE_ADDRESS}/openapi.json`
/** The MCP endpoint. */
export const MCP_ADDRESS = `${ABIDE_ADDRESS}/mcp`
/** The health check. */
export const HEALTH_ADDRESS = `${ABIDE_ADDRESS}/health`
/** Where a visitor's bridge pairs, and is relayed turns (44.13). */
export const BRIDGE_ADDRESS = `${ABIDE_ADDRESS}/bridge`
/** Where a browser's `pairing` reads its own pairing with a bridge, as it changes (44.67). */
export const PAIRING_ADDRESS = `${ABIDE_ADDRESS}/pairing`
/** Where a `ReportDraft` is sent, for every `onReport` (48.6). */
export const REPORT_ADDRESS = `${ABIDE_ADDRESS}/report`
/** Where the native app's window reads the server's lines for a draft's traces (48.4). */
export const REPORT_LINES_ADDRESS = `${ABIDE_ADDRESS}/report/lines`
/** Where a person signed in to the app approves a device login, abide's own page or the app's (26.46). */
export const DEVICE_ADDRESS = `${ABIDE_ADDRESS}/device`
/** Where the native app or a command starts a device login (26.30). */
export const DEVICE_CODE_ADDRESS = `${DEVICE_ADDRESS}/code`
/** Where the one that started a device login asks for its seal (26.43). */
export const DEVICE_TOKEN_ADDRESS = `${DEVICE_ADDRESS}/token`
/** Where a page reads the device login a code names (26.44). */
export const DEVICE_REQUEST_ADDRESS = `${DEVICE_ADDRESS}/request`
/** Where a device login is approved (26.45). */
export const DEVICE_APPROVE_ADDRESS = `${DEVICE_ADDRESS}/approve`
/** Where a device login is denied (26.45). */
export const DEVICE_DENY_ADDRESS = `${DEVICE_ADDRESS}/deny`
/** Where a page about to ask for a passkey is answered its challenge (26.61). */
export const PASSKEY_CHALLENGE_ADDRESS = `${ABIDE_ADDRESS}/passkey/challenge`
/** Where a build is sent, and the feed and archive it updates from are kept (38.290). */
export const RELEASES_ADDRESS = `${ABIDE_ADDRESS}/releases`
/** Where a page asks a headless host for its staged update (38.369). */
export const UPDATE_ADDRESS = `${ABIDE_ADDRESS}/update`
/** Where a page asks a headless host to install it (38.369). */
export const UPDATE_INSTALL_ADDRESS = `${UPDATE_ADDRESS}/install`
/** Where the shell script installing a native app from what 38.290 keeps is answered (38.291). */
export const INSTALL_ADDRESS = `${ABIDE_ADDRESS}/install`
/** Where the PowerShell script installing the Windows native app is answered (38.291). */
export const POWERSHELL_INSTALL_ADDRESS = `${ABIDE_ADDRESS}/install.ps1`
/** Where a copy of the app's data folder is answered, to whom an `allowSnapshot` lets have it (38.297). */
export const SNAPSHOT_ADDRESS = `${ABIDE_ADDRESS}/snapshot`
/** Where a browser takes, over http, an answer the socket mux began and could not carry (16.94). */
export const PARKED_ADDRESS = `${ABIDE_ADDRESS}/parked`

/**
 * The socket the dev reload client holds open.
 *
 * 38.17 — the LISTENER upgrades it on the main thread and the dev WORKER serves the script that
 * opens it.
 */
export const DEV_ADDRESS = `${ABIDE_ADDRESS}/dev`

/**
 * 38.260, 38.261 — where `abide dev --macos`'s window is handed its credential, by the listener, at
 * `/<credential>` below it; and, at `/open`, where the launch page's forms lead back to the app.
 */
export const DEV_WINDOW_ADDRESS = `${DEV_ADDRESS}/window`

/** 38.261 — where the launch page's forms lead back to the app, below the window's address. */
export const DEV_OPEN_ADDRESS = `${DEV_WINDOW_ADDRESS}/open`

/** Where the window's process asks for a Develop menu item, by its name below this. */
export const DEV_DEVELOP_ADDRESS = `${DEV_WINDOW_ADDRESS}/develop`

/** 38.261 — the launcher page, as `abide dev --macos`'s app answers it. */
export const DEV_LAUNCHER_ADDRESS = `${DEV_ADDRESS}/launcher`

/**
 * Where the one web socket a page follows its `GET`s over is served, below the app's root.
 *
 * 18.1 — the server answers the upgrade there, and a browser's mux dials it.
 */
export const SOCKET_ADDRESS = `${ABIDE_ADDRESS}/socket`

/**
 * Where a browser loads the principal document the server resolved from the sealed cookie.
 *
 * 26.2.
 */
export const PRINCIPAL_ADDRESS = `${ABIDE_ADDRESS}/principal`

/** Where a page of a native build reads `principal.at`'s document through its own server (26.36). */
export const PRINCIPAL_AT_ADDRESS = `${PRINCIPAL_ADDRESS}/at`

/** Where a page of a native build has its own server log in for `principal.at` (26.35, 26.36). */
export const PRINCIPAL_AT_LOGIN_ADDRESS = `${PRINCIPAL_AT_ADDRESS}/login`

/** Where a page of a native build has its own server forget `principal.at`'s seal (26.35, 26.36). */
export const PRINCIPAL_AT_CLEAR_ADDRESS = `${PRINCIPAL_AT_ADDRESS}/clear`

/**
 * Where an app with `ABIDE_OFFLINE` on serves its service worker, and where every other app serves
 * the one that removes it.
 *
 * 45.1, 45.9.
 */
export const WORKER_ADDRESS = `${ABIDE_ADDRESS}/worker.js`

/** The web app manifest an app answers where it keeps its pages offline and has an icon (45.15). */
export const APP_MANIFEST_ADDRESS = `${ABIDE_ADDRESS}/manifest.webmanifest`
