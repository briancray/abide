import { type Middleware, principal, refuse } from '@abide/abide'

// One rung for a handler's `middleware` and a layout's alike.
export const ownersOnly: Middleware = async (next) => {
    const { role } = await principal.resolved
    return role === 'owner' ? next() : refuse(403, 'Owners only.')
}
