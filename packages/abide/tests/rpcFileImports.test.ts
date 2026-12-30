// 16.2 — AN RPC FILE IS ONE MODULE HOWEVER ITS IMPORT IS SPELLED: the server mounts one, so a
// second copy has no address and throws when called. Served at run time, bun asks a plugin's
// `onResolve` only for a specifier with an extension, so an extensionless one never reached the
// redirect to the handler's face, and the runtime no longer redirects at resolve at all.
//
// NO EXTENSIONLESS `#src` SPELLING: bun reads `#src/media/getGrid.server` against the first target of
// `"#src/*": ["./*", "./*.ts"]` as a file with an extension and never tries the second, where
// `#src/media/getGrid` reached `.ts` by bun's extension probing alone. A relative extensionless import
// still probes.

import { afterAll, expect, test } from 'bun:test'

import { serveCompilation } from '#server/abideModules.ts'
import { RPC_FILE_SUFFIX } from '#server/MODULE_QUERIES.ts'

import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

afterAll(removeTemporaryModules)

// 16.88 — AND IT KNOWS ITS ADDRESS with no app booted, so a test matching a conversation's results to
// it (`resultsOf`, 44.51) finds them.
// THE REVERTS: drop `rpcFilesPlugin` from `serveCompilation`; every spelling loads the raw file,
// which is not the face the server mounts, and all three comparisons are false. Drop the
// `__addressed` line from it, and the address is `undefined`.
test('every spelling of an rpc file import is the face the server mounts, at its address — 16.2, 16.88', async () => {
    const dir = temporaryModule({
        'package.json': JSON.stringify({
            name: 'spellings',
            type: 'module',
            imports: { '#src/*': ['./*', './*.ts'] },
        }),
        'media/getGrid.rpc.ts': `import { rpc } from '@abide/abide/server'\n\nexport default rpc(() => 42)\n`,
        'lib/spellings.ts': `import withExtension from '#src/media/getGrid.rpc.ts'
import withoutExtension from '../media/getGrid.rpc'
import relative from '../media/getGrid.rpc.ts'

export { relative, withExtension, withoutExtension }
`,
    })
    serveCompilation(dir, {
        files: {},
        modules: {},
        rpcFiles: {
            'media/getGrid.rpc.ts': {
                scope: '/media',
                platform: undefined,
                client: '',
                address: '/media/getGrid',
                args: undefined,
                takesRecord: false,
                elsewhere: undefined,
            },
        },
        tables: {},
        workers: {},
        classes: [],
        build: 'web',
    })
    const spellings = await import(`${dir}/lib/spellings.ts`)
    const mounted = await import(
        `${dir}/media/getGrid.rpc.ts${RPC_FILE_SUFFIX}`
    )
    expect(spellings.withExtension).toBe(mounted.default)
    expect(spellings.withoutExtension).toBe(mounted.default)
    expect(spellings.relative).toBe(mounted.default)
    expect(spellings.relative.address).toBe('/media/getGrid')
})
