import { database } from '@abide/abide/server'

/** The app's own file, which a restarted server opens on. */
export const db = database('records', {
    migrations: [
        `CREATE TABLE items (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            savedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
        'CREATE TABLE runs (ranAt INTEGER NOT NULL)',
    ],
})
