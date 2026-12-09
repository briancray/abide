/**
 * The name of the part a `multipart/form-data` call carries its `Args` as JSON under (16.126): the
 * browser's wire writes it, and the server reads a body holding it as a call's rather than a form's
 * (16.127).
 */
export const ARGS_PART = 'args'
