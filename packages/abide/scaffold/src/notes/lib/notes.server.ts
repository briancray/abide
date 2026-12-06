import { database, table } from '@abide/abide/server'

// A server file: it runs on the server alone, and no browser can import it.
const db = database('notes', {
    migrations: [
        `CREATE TABLE notes (
            id INTEGER PRIMARY KEY,
            owner TEXT NOT NULL,
            text TEXT NOT NULL,
            addedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
    ],
})

/** Every note, each kept for the browser that wrote it. */
export const notes = table(db, 'notes')
