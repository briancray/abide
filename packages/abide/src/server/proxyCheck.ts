// 54.29, 54.46-54.49 — WHICH PEERS ARE PROXIES: the app's own function, or the addresses, subnets and
// host names it lists. A NAME IS LOOKED UP, since a platform that names its services hands each
// deployment another address: at most once a minute, and only as a request naming a caller asks.

import { BlockList, isIP } from 'node:net' // bun has no subnet matcher or address test of its own

import { namedLogger } from '#shared/log.ts'

import type { ReceivedFrom } from './requestScope.ts'

type Peer = NonNullable<ReceivedFrom>

const PROXY_LOG = namedLogger('abide:proxy')
const LOOKUP_MILLISECONDS = 60_000
// Letters, digits, `-`, `_` and dots, its last label not all digits, which is a mistyped address.
const HOST_NAME = /^(?:[\w-]+\.)*[\w-]*[a-z_-][\w-]*\.?$/i

/** 54.29 — whether a peer is one of `proxies`: a promise of it only for a peer whose address is not listed, where a name is. */
export function proxyCheck(
    proxies:
        | readonly string[]
        | ((peer: Peer, request: Request) => boolean | readonly string[]),
): (peer: Peer, request: Request) => boolean | Promise<boolean> {
    if (typeof proxies !== 'function') return listCheck(proxies)
    // 54.49 — THE CHECK OF THE LIST LAST ANSWERED IS KEPT, and with it what its names resolved to: made
    // anew per request, every request would look them up.
    let listed = ''
    let check: ((peer: Peer) => boolean | Promise<boolean>) | undefined
    return (peer, request) => {
        const answer = proxies(peer, request)
        if (typeof answer === 'boolean') return answer
        const list = JSON.stringify(answer)
        if (check === undefined || list !== listed) {
            check = listCheck(answer)
            listed = list
        }
        return check(peer)
    }
}

/** 54.46, 54.48 — whether a peer is one a list names. */
function listCheck(
    proxies: readonly string[],
): (peer: Peer) => boolean | Promise<boolean> {
    const listed = new BlockList()
    const names: NamedProxy[] = []
    for (const proxy of proxies) {
        const [address = '', bits, ...rest] = proxy.split('/')
        const version = isIP(address)
        const family = version === 6 ? 'ipv6' : 'ipv4'
        if (version !== 0 && rest.length === 0) {
            if (bits === undefined) listed.addAddress(address, family)
            else listed.addSubnet(address, Number(bits), family)
        } else if (HOST_NAME.test(proxy)) names.push(new NamedProxy(proxy))
        else
            throw new TypeError(
                `abide: trustedIdentity's proxies name '${proxy}', which is no address, subnet or host name. RULEBOOK 54.48.`,
            )
    }
    if (names.length === 0) return (peer) => holds(listed, peer)
    return (peer) => holds(listed, peer) || anyNamed(names, peer)
}

function holds(addresses: BlockList, peer: Peer): boolean {
    return addresses.check(
        peer.address,
        peer.family === 'IPv6' ? 'ipv6' : 'ipv4',
    )
}

async function anyNamed(names: NamedProxy[], peer: Peer): Promise<boolean> {
    for (const name of names) if (holds(await name.current(), peer)) return true
    return false
}

/** A proxy known by its host name, and the addresses that name last resolved to. */
class NamedProxy {
    private readonly name: string
    private addresses: BlockList | undefined = undefined
    private askAfter = 0
    private asking: Promise<BlockList> | undefined = undefined

    constructor(name: string) {
        this.name = name
    }

    /** The name's addresses, looked up again once a minute old; requests arriving meanwhile share the lookup. */
    async current(): Promise<BlockList> {
        if (this.addresses !== undefined && Date.now() < this.askAfter)
            return this.addresses
        this.asking ??= this.lookUp().finally(() => {
            this.asking = undefined
        })
        return this.asking
    }

    // 54.47 — A LOOKUP THAT FAILS KEEPS THE LAST ANSWER for a minute more, so a DNS outage signs nobody
    // out; with no answer yet there is nothing to keep, and the next request asks again.
    private async lookUp(): Promise<BlockList> {
        try {
            const found = new BlockList()
            for (const { address, family } of await Bun.dns.lookup(this.name))
                found.addAddress(address, family === 6 ? 'ipv6' : 'ipv4')
            this.addresses = found
        } catch (thrown) {
            PROXY_LOG.warning(`could not look up ${this.name}`, thrown)
        }
        this.askAfter = Date.now() + LOOKUP_MILLISECONDS
        return this.addresses ?? new BlockList()
    }
}
