import { expect, test } from 'bun:test'

import { reactive } from '#shared'

test('then runs its handler once, when the value first lands, and not on a later write — 2.7, 2.22', async () => {
    let release!: (value: string) => void
    const owner = reactive(
        new Promise<string>((resolve) => (release = resolve)),
    )
    const started: string[] = []
    owner.then((value) => {
        started.push(value)
    })
    await Promise.resolve()
    expect(started).toEqual([])
    release('ada')
    await new Promise((resolve) => setTimeout(resolve, 0))
    owner.set('grace')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(started).toEqual(['ada'])
})
