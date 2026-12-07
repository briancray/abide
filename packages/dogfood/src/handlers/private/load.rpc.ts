import { rpc, signedIn } from '@abide/abide/server'

export default rpc(() => 'loaded', {
    middleware: [signedIn],
    description: 'A value for a signed-in caller alone.',
})
