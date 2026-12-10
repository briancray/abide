/**
 * 16.117 — the member a source hands `rpc` its adapter by (`RpcSource`): a `memo`, a `table`, a `job`,
 * a `pipe` and a `ledger` each carry one, called with what hears the source change.
 */
export const RPC_SOURCE = Symbol.for('abide.rpcSource')
