import { checkedMessage } from './checkedMessage.ts'
import type { Checked, Staged } from './NativeUpdater.ts'
import type { WindowSurface } from './windowDriver.ts'

/**
 * What picking the `update` role does. 38.145 — a staged update is installed by restarting; with
 * none, the feed is read now and the person told what it found, in a dialog on the window (38.178).
 */
export function updateChecker(
    appName: string,
    version: string,
    updates: { readonly staged: Staged | undefined; check(): Promise<Checked> },
    surface: Pick<WindowSurface, 'front' | 'ask' | 'showChecking'>,
    restart: () => void,
): () => void {
    // The check under way. A symbol, since one cancelled can still answer after another began.
    let checking: symbol | undefined
    return () => {
        if (updates.staged !== undefined) return restart()
        surface.front()
        if (checking !== undefined) return
        const check = Symbol()
        checking = check
        const over = (): void => {
            if (checking === check) checking = undefined
        }
        const closeChecking = surface.showChecking(over)
        void updates.check().then((checked) => {
            // 38.178 — cancelled, and perhaps checked again since.
            if (checking !== check) return
            over()
            closeChecking()
            surface.front()
            const staged = checked.outcome === 'staged'
            surface.ask(
                checkedMessage(appName, version, checked),
                staged,
                (accepted) => {
                    if (staged && accepted) restart()
                },
            )
        })
    }
}
