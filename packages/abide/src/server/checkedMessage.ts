import type { Checked } from './NativeUpdater.ts'

/** 38.178 — what the person is told an update check found, of `appName` at `version`. */
export function checkedMessage(
    appName: string,
    version: string,
    checked: Checked,
): string {
    if (checked.outcome === 'current')
        return `${appName} ${version} is the latest version.`
    if (checked.outcome === 'unreachable')
        return `Updates could not be checked. ${checked.reason}.`
    // 38.143 — reported by the launcher's thread, which read it.
    if (checked.outcome === 'refused')
        return `The update was refused: ${checked.reason}.`
    return `${appName} ${checked.staged.version} is ready. Restart to install it now?`
}
