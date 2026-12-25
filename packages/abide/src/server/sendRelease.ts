// 38.289 — `abide build --publish`: the update `abide build` wrote beside what it built (38.146, 38.363,
// 38.372), sent to the releases `ABIDE_URL` keeps (38.290), carrying the seal `login` kept for it (38.287).

import { RELEASES_ADDRESS } from '#shared/ADDRESSES.ts'
import { messageOf } from '#shared/messageOf.ts'

import { sealedFetch } from './heldSeals.ts'
import { FEED_FILE, type UpdateFeed } from './updateFeed.ts'

/** Sends the update in `directory` to the app at `appUrl`; answers why it was refused, or `undefined`. */
export async function sendRelease(
    appUrl: string | undefined,
    directory: string,
    feed: UpdateFeed,
): Promise<string | undefined> {
    if (appUrl === undefined)
        return '--publish sends the build to ABIDE_URL, and none is set. RULEBOOK 38.289.'
    const body = new FormData()
    body.set('feed', await Bun.file(`${directory}/${FEED_FILE}`).text())
    body.set('zip', Bun.file(`${directory}/${feed.file}`), feed.file)
    let answer: Response
    try {
        answer = await sealedFetch(appUrl, `${appUrl}${RELEASES_ADDRESS}`, {
            method: 'POST',
            body,
        })
    } catch (thrown) {
        return `${appUrl} could not be reached: ${messageOf(thrown)}`
    }
    return answer.ok
        ? undefined
        : `${appUrl} answered ${answer.status}: ${await answer.text()}`
}
