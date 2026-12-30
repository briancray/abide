import { database } from '@abide/abide/server'

/** Lists, and who may see or change each. */
export const db = database('sharing', {
    migrations: [
        `CREATE TABLE lists (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
        CREATE TABLE members (
            list INTEGER NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
            person TEXT NOT NULL,
            role TEXT NOT NULL CHECK (role IN ('owner', 'viewer')),
            PRIMARY KEY (list, person)
        )`,
    ],
})
