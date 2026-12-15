// 38.292 — `abide build --native --publish`: the update `abide build` wrote beside the `.app` (38.146),
// sent to the releases `APP_URL` keeps (38.293), carrying the seal `signin` kept for it (38.290).

import { RELEASES_ADDRESS } from '#shared/ADDRESSES.ts'

import { keepRefreshed, sealedHeaders } from './heldSeals.ts'
import { FEED_FILE, type UpdateFeed } from './updateFeed.ts'

/** Sends the update in `directory` to the app at `appUrl`; answers why it was refused, or `undefined`. */
export async function sendRelease(
    appUrl: string | undefined,
    directory: string,
    feed: UpdateFeed,
): Promise<string | undefined> {
    if (appUrl === undefined)
        return '--publish sends the build to APP_URL, and none is set. RULEBOOK 38.292.'
    const body = new FormData()
    body.set('feed', await Bun.file(`${directory}/${FEED_FILE}`).text())
    body.set('zip', Bun.file(`${directory}/${feed.file}`), feed.file)
    let answer: Response
    try {
        answer = await fetch(`${appUrl}${RELEASES_ADDRESS}`, {
            method: 'POST',
            headers: await sealedHeaders(appUrl),
            body,
        })
    } catch (thrown) {
        return `${appUrl} could not be reached: ${(thrown as Error).message}`
    }
    await keepRefreshed(appUrl, answer)
    return answer.ok
        ? undefined
        : `${appUrl} answered ${answer.status}: ${await answer.text()}`
}
