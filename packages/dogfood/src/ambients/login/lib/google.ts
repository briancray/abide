import { login } from '@abide/abide/server'

export const google = login.oidc({
    issuer: 'https://accounts.google.com',
    clientId: process.env.GOOGLE_CLIENT_ID ?? '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    redirectUri: '/googleAnswered',
    scopes: ['email', 'profile'],
})
