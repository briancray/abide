// 54.46-54.49 — A PROXY KNOWN BY ITS HOST NAME, looked up through a DNS the test answers, on a clock it
// moves. That a request is signed in by what this decides is `trustedIdentity.test.ts`'s.

import { afterEach, beforeEach, expect, jest, spyOn, test } from 'bun:test'

import { proxyCheck } from '#server/proxyCheck.ts'

const REQUEST = new Request('http://app.invalid/')
const from = (address: string) => ({
    address,
    family: address.includes(':') ? ('IPv6' as const) : ('IPv4' as const),
    port: 1,
})

// What the name resolves to: no address is a lookup that fails.
let resolved: string[] = []
const lookup = spyOn(Bun.dns, 'lookup')

beforeEach(() => {
    jest.useFakeTimers()
    lookup.mockClear()
    lookup.mockImplementation(async () => {
        if (resolved.length === 0) throw new Error('ENOTFOUND')
        const records: { address: string; family: 4 | 6; ttl: number }[] = []
        for (const address of resolved)
            records.push({
                address,
                family: address.includes(':') ? 6 : 4,
                ttl: 1,
            })
        return records
    })
})

afterEach(() => {
    jest.useRealTimers()
})

// THE REVERT: drop the `askAfter` test from `NamedProxy.current`; the four requests of the first minute
// are four lookups. THE REVERT: drop `asking`; the two at once are two.
test('a host name is looked up, and again only once a minute old — 54.46', async () => {
    resolved = ['10.0.0.7', 'fd12::7']
    const isProxy = proxyCheck(['gateway.internal'])
    expect(lookup).toHaveBeenCalledTimes(0)
    expect(
        await Promise.all([
            isProxy(from('10.0.0.7'), REQUEST),
            isProxy(from('10.0.0.8'), REQUEST),
        ]),
    ).toEqual([true, false])
    expect(await isProxy(from('fd12::7'), REQUEST)).toBe(true)
    expect(await isProxy(from('::ffff:10.0.0.7'), REQUEST)).toBe(true)
    expect(lookup).toHaveBeenCalledTimes(1)
    // Deployed again, at another address.
    resolved = ['10.0.0.8']
    jest.advanceTimersByTime(60_001)
    expect(await isProxy(from('10.0.0.7'), REQUEST)).toBe(false)
    expect(await isProxy(from('10.0.0.8'), REQUEST)).toBe(true)
    expect(lookup).toHaveBeenCalledTimes(2)
})

// THE REVERT: clear `addresses` where the lookup throws; the gateway is no proxy while DNS is down.
test('a lookup that fails keeps the last addresses, and one that never resolved is asked again — 54.47', async () => {
    resolved = []
    const isProxy = proxyCheck(['gateway.internal'])
    expect(await isProxy(from('10.0.0.7'), REQUEST)).toBe(false)
    resolved = ['10.0.0.7']
    expect(await isProxy(from('10.0.0.7'), REQUEST)).toBe(true)
    resolved = []
    jest.advanceTimersByTime(60_001)
    expect(await isProxy(from('10.0.0.7'), REQUEST)).toBe(true)
    expect(lookup).toHaveBeenCalledTimes(3)
})

test('an address listed beside a name answers with no lookup — 54.46', () => {
    const isProxy = proxyCheck(['gateway.internal', '10.0.0.0/8'])
    expect(isProxy(from('10.0.0.7'), REQUEST)).toBe(true)
    expect(lookup).toHaveBeenCalledTimes(0)
})

test('an entry that is no address, subnet or host name throws — 54.48', () => {
    for (const entry of [
        '',
        ' ',
        '10.0.0.300',
        'gateway:8080',
        'http://gateway.internal',
        'gateway.internal/8',
    ])
        expect(() => proxyCheck([entry])).toThrow('RULEBOOK 54.48')
})

// THE REVERT: drop `list !== listed` from `proxyCheck`; the second gateway is no proxy. THE REVERT: make
// the check anew per request; the name is looked up twice.
test('a list a function answers is read as a request asks, its names kept while it is the same — 54.49', async () => {
    resolved = ['10.0.0.7']
    let listed: readonly string[] = ['gateway.internal']
    const isProxy = proxyCheck(() => listed)
    expect(await isProxy(from('10.0.0.7'), REQUEST)).toBe(true)
    expect(await isProxy(from('10.0.0.8'), REQUEST)).toBe(false)
    expect(lookup).toHaveBeenCalledTimes(1)
    listed = ['10.0.0.8']
    expect(isProxy(from('10.0.0.8'), REQUEST)).toBe(true)
    expect(isProxy(from('10.0.0.7'), REQUEST)).toBe(false)
    listed = []
    expect(isProxy(from('10.0.0.8'), REQUEST)).toBe(false)
    listed = ['gateway:8080']
    expect(() => isProxy(from('10.0.0.8'), REQUEST)).toThrow('RULEBOOK 54.48')
})
