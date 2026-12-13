// 38.82, 38.84, 38.85 — THE LAUNCH PAGE, ANSWERED: `src/native/launcher.abide` where it paints, into
// a document carrying its own stylesheet, and the built-in page where it has none or fails. The
// native app's launcher answers it, and so does `abide dev --native` (38.261).

import type { CompiledFile } from './abideModules.ts'
import { reportUnexpected } from './hooks.ts'
import { type Launch, launcherPage } from './launcherPage.ts'
import {
    type Component,
    DEFAULT_DOCUMENT,
    intoHead,
    renderDocument,
} from './render.ts'

/** `src/native/launcher.abide`'s module, where the app has one that paints. */
export type LaunchModule = { default: (props: Launch) => Component }

/** The launch page for `props`: the app's own where `launchPage` is one, else abide's. */
export async function launchAnswer(
    launchPage: LaunchModule | undefined,
    document: string,
    props: Launch,
): Promise<Response> {
    const headers = { 'content-type': 'text/html; charset=utf-8' }
    if (launchPage !== undefined)
        try {
            return new Response(
                await renderDocument(launchPage.default(props), document),
                { headers },
            )
        } catch (thrown) {
            // 38.85 — the built-in page stands in for one that failed.
            reportUnexpected(thrown)
        }
    return new Response(launcherPage(props), { headers })
}

/**
 * The document `src/native/launcher.abide` renders into: abide's own, which the page writes its
 * `<html>` onto (35.15).
 *
 * 38.84 — THE PAGE'S OWN `<style>` IS IN ITS HEAD. A component's stylesheet reaches a browser with
 * its client module, and a launch page has none: it is rendered before the app it would load from
 * is served.
 */
export function launchDocument(launcher: CompiledFile | undefined): string {
    const sheet = launcher?.sheet
    return sheet === undefined
        ? DEFAULT_DOCUMENT
        : intoHead(DEFAULT_DOCUMENT, `<style>\n${sheet}</style>`)
}
