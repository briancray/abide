import { test } from '@playwright/test'

/** `address` under the project's mount: `SUB_BASE` ends in no slash, so a relative address would lose it. */
export function underMount(address: string): string {
    const base = test.info().project.use.baseURL ?? ''
    return new URL(base).pathname.replace(/\/$/, '') + address
}
