import { refuse } from '@abide/abide'
import { rpc } from '@abide/abide/server'

import { docsDirectory } from '#src/lib/directories.server.ts'

// A file of the docs app's `src`, by its path below the app's root — never a path out of it.
const SOURCE_FILE = /^src\/(?:[\w-]+\/)*[\w-][\w.-]*\.(?:ts|abide|css|json)$/

export default rpc(
    async ({ path }: { path: string }) => {
        const file =
            SOURCE_FILE.test(path) && Bun.file(`${docsDirectory()}/${path}`)
        if (!file || !(await file.exists()))
            throw refuse.notFound({ path, method: 'GET' })
        return file.text()
    },
    {
        description:
            'The text of one file of the docs app, by its path below the app, e.g. src/reactive/watch/lib/Clock.abide — a page\'s examples and their tests are under its `lib`. Use it for a ```show code="path"``` block.',
    },
)
