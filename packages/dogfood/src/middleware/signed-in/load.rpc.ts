import { rpc, signedIn } from '@abide/abide/server'

export default rpc(() => 'loaded', {
    middleware: [signedIn],
    description: 'Loads, for the signed in alone.',
})
