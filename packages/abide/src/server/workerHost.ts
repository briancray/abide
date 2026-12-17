// 55.1 — THE THREAD A WORKER FILE'S CALL RUNS IN ON A SERVER STARTED FROM ITS SOURCES: the stand-in
// posts the file's path first, and the call after it. Bun hands a thread none of the runtime's plugins, so
// the file loads here as written, and a worker file it imports is that module too (55.10).
// 55.18 — save a `.swift` or `.rs` import, which has no module as written: this thread's own plugin
// answers it as the server's thread does, so a worker file calls the app's Swift and Rust too.
import { serveWorker } from '#shared/worker/serveWorker.ts'

import { BRIDGED_FILE, bridgedModuleOf } from './bridgedFileOf.ts'

Bun.plugin({
    name: 'abide-thread-bridged-files',
    setup(build) {
        build.onLoad({ filter: BRIDGED_FILE }, (args) =>
            bridgedModuleOf(args.path),
        )
    },
})

self.onmessage = ({ data }: MessageEvent<string>) => serveWorker(import(data))
