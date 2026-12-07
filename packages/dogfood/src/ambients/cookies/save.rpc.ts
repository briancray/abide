import { cookies, rpc } from '@abide/abide/server'

/** Remembers the section the caller last opened, on the answer's set-cookie. */
export default rpc.POST(
    ({ section }: { section: string }) => {
        cookies().set('section', section, {
            maxAge: 60 * 60 * 24 * 365,
            httpOnly: true,
        })
    },
    { description: 'Remembers the section the caller last opened.' },
)
