import { log } from '@abide/abide'
import { job, store } from '@abide/abide/server'

import { db } from './db.server.ts'

export const count = job(
    () => {
        const rows = db.sql`SELECT id FROM items`
        db.sql`INSERT INTO runs (ranAt) VALUES (${Date.now()})`
        log.info(`counted ${rows.length} items`)
        return rows.length
    },
    {
        name: 'count',
        cron: '0 8 * * 1-5',
        timeZone: 'America/New_York',
        store: store.database(db, 'count'),
    },
)
