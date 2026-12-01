import { expect, test } from 'bun:test'

import { createApp } from '@abide/abide/server'
import { mount } from '@abide/harness/abide'

import { DEALS } from '../../pipeline/lib/DEALS.server.ts'
import ExportDeals from './ExportDeals.abide'

test('the link downloads a CSV file', async () => {
    await using app = await createApp()
    using _link = await mount(ExportDeals({}))
    const href = document.querySelector('a')?.getAttribute('href') ?? ''
    const answer = await app.fetch(
        new Request(new URL(href, 'http://crm.invalid')),
    )
    expect(answer.headers.get('content-type')).toStartWith('text/csv')
})

// THE REVERT: write the name unquoted; the row is four columns under a header of three.
test('a deal whose name holds a comma or a quote is one column', async () => {
    await using app = await createApp()
    DEALS.push({
        id: 'd8',
        name: 'Acme, the "big" one',
        company: 'Acme',
        stage: 'lead',
        amount: 900,
    })
    const answer = await app.fetch(
        new Request('http://crm.invalid/deals/exportDeals'),
    )
    DEALS.pop()
    expect(await answer.text()).toEndWith(
        '\n"Acme, the ""big"" one",900,lead\n',
    )
})

// THE REVERT: hand `Intl.NumberFormat` the first range as it was sent; it throws, and the status is 500.
test('an amount is written for whatever language a browser asks for', async () => {
    await using app = await createApp()
    const amount = async (language: string) => {
        const answer = await app.fetch(
            new Request('http://crm.invalid/deals/getDealAmount?id=d3', {
                headers: { 'accept-language': language },
            }),
        )
        return `${answer.status} ${await answer.json()}`
    }
    expect(await amount('de-DE,de;q=0.9')).toBe('200 15.000')
    expect(await amount('de;q=0.9')).toBe('200 15.000')
    expect(await amount('*')).toStartWith('200 ')
})
