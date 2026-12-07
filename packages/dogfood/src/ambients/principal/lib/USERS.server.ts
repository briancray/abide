/** Who can sign in, by id. */
export const USERS = [
    { id: '1', name: 'User 1', role: 'owner' },
    { id: '2', name: 'User 2', role: 'member' },
] as const

declare module '@abide/abide' {
    // What `onPrincipal` in signIn.rpc.ts adds; absent while nobody is signed in.
    interface Principal {
        name?: string
        role?: string
    }
}
