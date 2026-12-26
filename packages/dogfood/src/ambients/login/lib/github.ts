import { fetchAndHandle } from '@abide/abide'
import { login } from '@abide/abide/server'

export const github = login.oauth({
    authorize: 'https://github.com/login/oauth/authorize',
    token: 'https://github.com/login/oauth/access_token',
    clientId: process.env.GITHUB_CLIENT_ID ?? '',
    clientSecret: process.env.GITHUB_CLIENT_SECRET,
    redirectUri: '/githubAnswered',
    identify: async (accessToken) => {
        const user = await fetchAndHandle<{ id: number; login: string }>(
            'https://api.github.com/user',
            { headers: { authorization: `Bearer ${accessToken}` } },
        )
        return { sub: String(user.id), name: user.login }
    },
})
