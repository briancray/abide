import { LOOPBACK } from './LOOPBACK.ts'

const LOOPBACK_HOSTS = new Set([LOOPBACK, 'localhost', '[::1]'])

/** Whether `url` is an http address on this machine alone. */
export function isLoopbackUrl(url: URL): boolean {
    return url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname)
}
