import { rpc } from '@abide/abide/server'

export default rpc(() => [{ id: '0', text: 'Last year’s notes' }], {
    description: 'Every archived note.',
})
