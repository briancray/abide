// The server seam — what an app reaches through `@abide/abide/server`.
// Request handling, SSR and the rpc boundary. Nothing here may be reached from the client
// entry's static closure.
//
// THE COMPILER IS NOT HERE — it has its own #compiler seam. This module is public surface, so a
// compiler under it is one `export *` from being an app's dependency. `packages/abide/tests/compiler.test.ts` holds that apart.

import { installServer } from './installServer.ts'

// THE WHOLE ISOMORPHIC SURFACE, re-exported rather than owned. A server module imports `rpc` and
// `reactive` through this one specifier — the same callable, by the same name, that `@abide/abide`
// hands a page. What only EMITTED code calls is on `@abide/abide/server/runtime` (`runtime.ts`).
export * from '#shared'
// 18.11 — one write a patch made, as a followed `GET`'s `patch` carries it.
export type { PatchOp } from '#shared/reactive/patchLog.ts'
export {
    type CallAnswer,
    type Publish,
    type Rpc,
    type RpcOptions,
    rpc,
} from '#shared/rpc.ts'
// 44 — a conversation with a model, piped through a handler, and the two agents abide ships.
// 44 — what a page sends and is handed back, which the isomorphic entry carries too.
export type {
    AssistantContent,
    AssistantEvent,
    AssistantMessage,
    AssistantUsage,
} from '#shared/AssistantEvent.ts'
export {
    type AssistantOptions,
    assistant,
    type Agent,
    type AgentEvent,
    type ToolAnswer,
    type Toolbox,
    type ToolDefinition,
} from './assistant.ts'
export type { ClaudeApiConfig } from './claudeApi.ts'
export type { BridgeStatus } from '#shared/BridgeStatus.ts'
export type { BridgeConfig, ToolConnection } from './bridge.ts'
export { agent } from './agent.ts'
export type { OnDeviceConfig } from './onDevice.ts'
// 27 — the resolved configuration.
export { type Config, config } from './config.ts'
// 38.82 — the props `src/macos/launcher.abide` is rendered with.
export type { ConfigField } from './configFields.ts'
// 47 — the app's SQLite database, opened and migrated on first use.
export { database } from './database.ts'
// 47.45-47.47 — the rows of a database's tables, typed from its migrations.
export type { Tables } from './MigratedTables.ts'
// 47.22-47.28 — a table's changes read out, and rows written in.
export { type Sql } from './sql.ts'
export {
    type Change,
    type ColumnMatch,
    type Match,
    type Table,
    table,
} from './table.ts'
// 54 — rungs that let a caller through, another service asked with retries, and work on a schedule.
export { type Job, type JobOptions, type JobStatus, job } from './job.ts'
export { readOnly } from './readOnly.ts'
export { trustedIdentity } from './trustedIdentity.ts'
export { signedIn } from './signedIn.ts'
export { authorize } from './authorize.ts'
// 42 — the app object, and 37's hooks a `<script server>` calls.
export { type App, createApp } from './createApp.ts'
// 37 — the hooks a `<script server>` and a server module call.
export {
    type ConfigDefaults,
    type ConfigOptions,
    type Env,
    middleware,
    onConfig,
    onError,
    onHealth,
    allowSnapshot,
    allowRelease,
    allowInstall,
    allowUpdate,
    onLauncher,
    onAgentArguments,
    onPrincipal,
    onReport,
    onStart,
    onStop,
} from './hooks.ts'
export type { LauncherOptions } from './launcherOptions.ts'
export type { Launch } from './launcherPage.ts'
// 23.10 — whether a host answers, asked before a call to it.
export { reachable } from './reachable.ts'
export { type Component, render } from './render.ts'
// 22.1 — the request being served and the listening server. 22.12 — and where it came from.
export { type ReceivedFrom, request, server } from './requestScope.ts'
// 22.1 — the response being built, and 17's helpers, each a write through it.
export { type RedirectStatus, response, type Values } from './response.ts'
// 8.25, 8.31 — the server's `store`, over the isomorphic one `export *` brings: the same members, and
// `store.database` and `store.redis`. A local export shadows a star export's name, as `onError` does.
export * as store from './stores.ts'
// 26.51 — signing in with an account held at another service.
export {
    type Login,
    type LoginAnswer,
    type LoginClaims,
    login,
    type OauthOptions,
    type OidcOptions,
} from './login.ts'
// 26.64, 26.65 — the server's `passkey`, over the isomorphic one, as `store` is.
export * as passkey from './passkeys.ts'
export type { Passkey } from './verifyPasskey.ts'
// 24 — the trace this work belongs to.
export { trace } from './trace.ts'
// 38.146 — what an app hosting its native app's updates serves.
export type { UpdateFeed } from './updateFeed.ts'

// AN APP THAT IMPORTS `@abide/abide/server` IS ON A SERVER, booted or not: its own tests render, call and
// read `config` through these names without `createApp`.
installServer()
