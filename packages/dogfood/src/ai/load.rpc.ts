import { rpc, signedIn } from '@abide/abide/server'

export default rpc(() => 'loaded', {
    middleware: [signedIn],
    description: 'Loads, for a caller who is signed in.',
})
