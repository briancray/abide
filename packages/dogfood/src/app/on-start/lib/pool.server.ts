/** A database pool: slow to connect, as a real one is. */
export const pool = {
    connected: false,
    connectedAt: '',
    upAt: '',
    async connect(): Promise<void> {
        await Bun.sleep(50)
        pool.connected = true
        pool.connectedAt = new Date().toISOString()
    },
    async close(): Promise<void> {
        pool.connected = false
    },
}
