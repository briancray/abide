/**
 * 27.18 — the names abide's settings had before each began `ABIDE_`, and the one it reads now. A
 * setting left under an old name would be read by nothing and said by nothing: an app with no
 * public URL still starts, and writes its links wrong.
 */
export const RENAMED_SETTINGS: Readonly<Record<string, string>> = {
    APP_URL: 'ABIDE_URL',
    APP_ORIGINS: 'ABIDE_ORIGINS',
    APP_LOGIN_URL: 'ABIDE_LOGIN_URL',
    APP_TLS_CERT: 'ABIDE_TLS_CERT',
    APP_TLS_KEY: 'ABIDE_TLS_KEY',
    APP_NAME: 'ABIDE_APP_NAME',
    APP_VERSION: 'ABIDE_APP_VERSION',
    APP_DATA_DIR: 'ABIDE_DATA_DIR',
    APP_LIBRARY_DIR: 'ABIDE_LIBRARY_DIR',
    APP_RELEASE_KEY: 'ABIDE_UPDATE_PUBLIC_KEY',
    ABIDE_WEB_SEAL: 'ABIDE_TOKEN',
}
