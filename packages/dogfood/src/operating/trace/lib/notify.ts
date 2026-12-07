import { log } from '@abide/abide'
import { trace } from '@abide/abide/server'

/** Another service told about an item: handed its id, and nothing else. */
export async function notify(id: number): Promise<void> {
    await trace.span('notify', () => Bun.sleep(150), { timing: true })
    log(`told about item ${id}`)
}
