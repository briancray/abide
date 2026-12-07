import { rpc } from '@abide/abide/server'

// No middleware of its own: the section's layout guards it.
export default rpc(() => ['Item 1', 'Item 2'], {
    description: 'Two items, for an owner alone.',
})
