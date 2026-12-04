import { rpc } from '@abide/abide/server'

import { NOTES } from './lib/NOTES.server.ts'

export default rpc(() => NOTES, { description: 'Every note.' })
