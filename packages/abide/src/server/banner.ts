import { networkInterfaces } from 'node:os' // bun exposes no network interface list of its own

import { useColor } from '#shared/log.ts'
import { paint as painted } from '#shared/paint.ts'

import type { AppPackage } from './config.ts'

/**
 * What `start`, `dev` and the shell print once the app is listening: the app, as `command` ran it
 * (38.326), and every address it answers at.
 *
 * THE LOCAL ADDRESS IS THE FIRST URL PRINTED, because a harness reading the output takes the first
 * `http://` it finds (`addressOf` in the tests). 38.58, 38.136 — the network rows follow it where the
 * listener binds every interface, which `Bun.serve` given no `hostname` does whatever `url` says, and
 * are left out where `hostname` names one interface.
 */
export function banner(
    host: string,
    command: string,
    identity: AppPackage,
    server: Bun.Server<unknown>,
    hostname: string | undefined,
): string {
    const color = useColor()
    const paint = (code: string, text: string): string =>
        painted(color, code, text)
    const local = server.url.href
    const title =
        command === ''
            ? paint('1;36', host)
            : `${paint('1;36', host)} ${paint('1', command)}`
    const named =
        identity.name === undefined
            ? ''
            : `  ${paint('2', `${identity.name}${identity.version === undefined ? '' : ` ${identity.version}`}`)}`
    let text = `\n  ${title}${named}\n\n  ${paint('32', '➜')}  ${paint('1', 'Local:')}    ${paint('36', local)}\n`
    const everyInterface =
        hostname === undefined || hostname === '0.0.0.0' || hostname === '::'
    if (everyInterface)
        for (const address of networkAddresses())
            text += `  ${paint('32', '➜')}  ${paint('1', 'Network:')}  ${paint('36', `${server.url.protocol}//${address}:${server.port}/`)}\n`
    return text
}

/** This machine's external IPv4 addresses. */
function networkAddresses(): string[] {
    const addresses: string[] = []
    for (const entries of Object.values(networkInterfaces()))
        for (const entry of entries ?? [])
            if (entry.family === 'IPv4' && !entry.internal)
                addresses.push(entry.address)
    return addresses
}
