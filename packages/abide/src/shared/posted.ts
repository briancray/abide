import { answeredValue } from './answerOf.ts'
import { orThrow } from './Failed.ts'
import { mounted } from './mount.ts'
import { rpcRequest } from './rpcRequest.ts'

/** Posts `args` to the page's own server at `address`, below its mount, and throws what refuses it. */
export async function posted(
    address: string,
    args: Record<string, unknown>,
): Promise<void> {
    orThrow(await answeredValue(rpcRequest('POST', mounted(address), args)))
}
