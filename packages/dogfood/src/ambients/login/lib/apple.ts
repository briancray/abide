import { login } from '@abide/abide/server'

import { appleSecret } from './appleSecret.ts'

export const apple = login.oidc({
    issuer: 'https://appleid.apple.com',
    clientId: process.env.APPLE_CLIENT_ID ?? '',
    clientSecret: appleSecret,
    redirectUri: '/appleAnswered',
    scopes: ['email', 'name'],
    // Apple posts its answer where a name or an email is asked for.
    responseMode: 'form_post',
})
