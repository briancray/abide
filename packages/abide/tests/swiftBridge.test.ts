// 38.246, 38.251 — WHAT A `.swift` IMPORT DECLARES, read off symbol graphs written by hand, so a case
// no one Swift package is shaped for runs without a toolchain.

import { expect, test } from 'bun:test'

import { swiftBridge, type SymbolGraph } from '#server/swiftBridge.ts'

const NATIVE = '/app/src/macos/lib'
const ENCODABLE = 's:SE'
const DECODABLE = 's:Se'

/** A module's graph holding a `Codable` struct `Receipt` whose one field is `field: type`. */
function receiptIn(
    module: string,
    field: string,
    type: { spelling: string; precise: string },
): SymbolGraph {
    const struct = `s:${module}7ReceiptV`
    const property = `${struct}${field}`
    return {
        module: { name: module },
        symbols: [
            {
                kind: { identifier: 'swift.struct' },
                identifier: { precise: struct },
                pathComponents: ['Receipt'],
            },
            {
                kind: { identifier: 'swift.property' },
                identifier: { precise: property },
                pathComponents: ['Receipt', field],
                declarationFragments: [
                    { kind: 'keyword', spelling: 'let' },
                    { kind: 'text', spelling: ' ' },
                    { kind: 'identifier', spelling: field },
                    { kind: 'text', spelling: ': ' },
                    {
                        kind: 'typeIdentifier',
                        spelling: type.spelling,
                        preciseIdentifier: type.precise,
                    },
                ],
            },
        ],
        relationships: [
            { kind: 'conformsTo', source: struct, target: ENCODABLE },
            { kind: 'conformsTo', source: struct, target: DECODABLE },
            { kind: 'memberOf', source: property, target: struct },
        ],
    } as SymbolGraph
}

/** A parameter `name` of the struct `Receipt` the module `module` declares. */
function receiptParameter(name: string, module: string) {
    return {
        name,
        declarationFragments: [
            { kind: 'identifier', spelling: name },
            { kind: 'text', spelling: ': ' },
            {
                kind: 'typeIdentifier',
                spelling: 'Receipt',
                preciseIdentifier: `s:${module}7ReceiptV`,
            },
        ],
    }
}

// TWO STRUCTS OF ONE NAME, from two modules, reached by one file, are declared apart — the second by
// its module's path. THE REVERT: name a struct by its own name alone in `declaredStruct`; the file
// declares `Receipt` twice, which no checker accepts.
test('two Codable structs of one name from two modules are declared apart — 38.246, 38.251', () => {
    const shop = receiptIn('Shop', 'total', {
        spelling: 'Int',
        precise: 's:Si',
    })
    const ledger = receiptIn('Ledger', 'memo', {
        spelling: 'String',
        precise: 's:SS',
    })
    shop.symbols.push({
        kind: { identifier: 'swift.func' },
        identifier: { precise: 's:4Shop7matchedyy' },
        pathComponents: ['matched(_:_:)'],
        location: { uri: `file://${NATIVE}/Sources/Shop/Match.swift` },
        declarationFragments: [{ kind: 'keyword', spelling: 'func' }],
        functionSignature: {
            parameters: [
                receiptParameter('sold', 'Shop'),
                receiptParameter('kept', 'Ledger'),
            ],
            returns: [
                {
                    kind: 'typeIdentifier',
                    spelling: 'Bool',
                    preciseIdentifier: 's:Sb',
                },
            ],
        },
    })
    const { manifest } = swiftBridge(
        [shop, ledger],
        new Set(['Shop', 'Ledger']),
        NATIVE,
    )
    const file = manifest.files['Sources/Shop/Match.swift']
    expect(file?.refusal).toBeUndefined()
    expect(file?.declaration).toContain(
        'export type Receipt = { total: number }',
    )
    expect(file?.declaration).toContain(
        'export type Ledger_Receipt = { memo: string }',
    )
    expect(file?.declaration).toContain(
        'export declare function matched(sold: Receipt, kept: Ledger_Receipt): Promise<boolean>',
    )
})
