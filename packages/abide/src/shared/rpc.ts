// `rpc`: a value, a function or a source given an address (16.2), answering the verbs it can (16.111).
// The IN-PROCESS arm is what a
// server-side caller, a page rendering on the server and a test all reach; the WIRE arm is what a
// browser gets in its place (16.28, `#ui/wire.ts`) — and it is `declare` over a body that fetches,
// which is why this module is in the seam both reach rather than in the server's.
//
// A HANDLER BECOMES A VALUE KEPT PER ARGS (16.1, 16.6), so an `Rpc` is not a second kind of value:
// the call hands back that value's entry (16.3), and every probe, trigger and failure on it is the
// reactive core's — the `Rpc`'s own `busy`, `ready`, `refresh` and `invalidate` are the handler's,
// passed through. What this file adds is the normalizing — a plain function or a value becomes the
// keyed value or `reactive` it would have been — and the method.
//
// A HANDLER DECLARING `middleware` IS REACHED THROUGH ITS RUNGS (16.11), in process as over the wire:
// the call hands back a value whose body runs the onion once per args, per request, over the
// handler's own.

import { applyPatch } from './applyPatch.ts'
import { DATED_ARGS } from './DATED_ARGS.ts'
import { DERIVED_ARGS } from './DERIVED_ARGS.ts'
import { FACES } from './FACES.ts'
import { type Failed, isFailed, isFailedNamed } from './Failed.ts'
import { GLOBAL_GETS } from './GLOBAL_GETS.ts'
import { HandlerRoute } from './HandlerRoute.ts'
import { httpBaseOf } from './httpBaseOf.ts'
import { IN_PROCESS_ORIGIN } from './IN_PROCESS_ORIGIN.ts'
import { isAsyncIterable } from './isAsyncIterable.ts'
import { isServer } from './isServer.ts'
import type { Issues } from './Issues.ts'
import type { LedgerRead, Logged } from './ledger.ts'
import { namedLogger } from './log.ts'
import type { Match } from './Match.ts'
import { METHODS } from './METHODS.ts'
import { compose, type Rung } from './Middleware.ts'
import { unmounted } from './mount.ts'
import { outbox, type QueuedCall } from './outbox.ts'
import type { PipeStatus } from './pipe.ts'
import { POSITIONS } from './POSITIONS.ts'
import { principalRotated } from './principalRotated.ts'
import { answerOfCall } from './reactive/answerOfCall.ts'
import {
    acceptedArgs,
    contractOf,
    type Gated,
    gateOf,
    type HeldToAnnotation,
    keyOf,
} from './reactive/argsContract.ts'
import { callLoad } from './reactive/callLoad.ts'
import {
    type ArgsTuple,
    type CallAnswer,
    type KeptIn,
    type Memo,
    type MemoOptions,
    ownerWrites,
} from './reactive/createMemo.ts'
import { DECLARED_TAGS } from './reactive/DECLARED_TAGS.ts'
import {
    type AdoptedFailures,
    type BodyProduced,
    type BodyValue,
    handlerValue,
    type Held,
    isKeyed,
    type Kept,
    keyedValue,
    type Reactive,
    reactive,
    refresh,
    type Refusals,
    type Selection,
    type Shaping,
    STREAMING,
} from './reactive/index.ts'
import { isReactive } from './reactive/isReactive.ts'
import { isThenable } from './reactive/isThenable.ts'
import { MUTATION } from './reactive/MUTATION.ts'
import type { PatchOp } from './reactive/patchLog.ts'
import {
    chunksOfStream,
    nameLoad,
    streamingOrSettled,
} from './reactive/producer.ts'
import { adopting, isStreamBody } from './reactive/Reactive.ts'
import { builtHere, isForwarder } from './reactive/scoped.ts'
import { SERVES_NO_REACTIVE } from './reactive/SERVED_BODIES.ts'
import { checkArgs } from './refuse.ts'
import { remoteCopy } from './remoteCopy.ts'
import { RPC_SERVER } from './RPC_SERVER.ts'
import { RPC_SOURCE } from './RPC_SOURCE.ts'
import { rawInit, rpcRequest } from './rpcRequest.ts'
import type { Schema } from './Schema.ts'
import { surfaceName } from './surfaceName.ts'
import { valueSource } from './valueSource.ts'

/**
 * The member an `Rpc` reaches the handler's value for some args through — what a call answered
 * before 16.3 made it answer as the handler's body does. Abide's own callers that hold the value
 * itself — `invokeHandler`'s seed and server call, `principal`'s document read — reach it through
 * `reachOf`; an app never does.
 */
const REACH_CALL = Symbol('abide.reachCall')

export type Method = (typeof METHODS)[number]

/**
 * What a call is handed beside its args: who may end its load (16.48), what stands in for an
 * answer a browser could not get (16.81), and what hears its body sent (16.132).
 */
export type CallOptions<Args = unknown, Value = unknown> = {
    /** What ends the call's load where it aborts. */
    signal?: AbortSignal | undefined
    /** What the call settles to where a browser could not get its answer. */
    offline?(args: Args): Value
    /** 16.132 — what hears the bytes of the call's body a browser has sent, and their total. */
    onprogress?(sent: number, total: number): void
}

/**
 * A declared handler: callable for what its body answers, with the handler's own members and its
 * mount.
 *
 * 16.3 — the call answers as the handler's body does (`CallAnswer`); the members below are the
 * handler's, passed through.
 *
 * 16.8 — AND ITS FAILURES CARRY THE TRANSPORT'S `HttpError`, which no handler declares and every
 * call can be answered with: a body over `maxBodySize` (413), a closed `crossOrigin` (403), a
 * `timeout` (504), and any failure status whose body was not a `Failed`, rebuilt by `answered`. And
 * the `ValidationError` the wire holds args to the annotation with (19.9), where `Annotated` says it
 * derives a schema at all.
 */
export type Rpc<
    Value,
    Args,
    Failures = never,
    Produced = Value,
    Sent extends Method = Method,
    Answered extends Method = Sent,
> = ReadRpc<Value, Args, Failures, Produced, Sent, Answered> &
    // 11.76, 11.80 — the owner's write and mutation of the value for `args`, past every rung.
    Pick<Memo<Value, Args>, 'set' | 'patch'>

/**
 * 16.111, 16.117 — an `Rpc` less the owner's writes: what an `rpc` over a source or a value is, its
 * writes typed only where its verbs answer them (`Answering`). What a reader of any `Rpc` infers from.
 * `Sent` is the verb a call is sent with and `Answered` every one it answers, as its declaration
 * names them, and `Method` where the type cannot read them.
 */
export type ReadRpc<
    Value,
    Args,
    Failures = never,
    Produced = Value,
    Sent extends Method = Method,
    Answered extends Method = Sent,
> = ((
    ...args: undefined extends Args
        ? [args?: Args, options?: CallOptions<Args, NoInfer<Value>>]
        : [args: Args, options?: CallOptions<Args, NoInfer<Value>>]
) => CallAnswer<
    Value,
    Failures | Failed<'HttpError', undefined> | Annotated<Args>,
    Produced
>) & {
    /** 16.111 — the verb a call is sent with. */
    method: Sent
    /** 16.111 — every verb the `rpc` answers at its address, `method` first. */
    methods: readonly Answered[]
    description: string | undefined
    /** 11.77 — the value for `args` now, then after each change. */
    readable(...args: ArgsTuple<Args>): ReadableStream<Value>
    /** 46.1 — the calls the outbox holds for this handler, narrowed by a pattern. */
    outbox(pattern?: Partial<Args>): QueuedCall<Value>[]
    refresh(pattern?: Partial<Args>, options?: TriggerOptions): void
    invalidate(pattern?: Partial<Args>, options?: TriggerOptions): void
    isError<Name extends string>(
        error: unknown,
        name: Name,
    ): error is Extract<
        Failures | Failed<'HttpError', undefined> | Annotated<Args>,
        { name: Name }
    >
    /**
     * The call's address, resolved against the mount.
     *
     * 16.9, 16.10 — a mutation's takes no args.
     */
    url(...args: ArgsTuple<Args>): string
    /** The same call, handed back as the `Response` (16.42). */
    raw(args?: Args, init?: RequestInit): Promise<Response>
    /**
     * The handler as the app at `url` answers it, called over the wire (16.134) — on a server alone
     * (16.135), and with no owner write (16.136).
     */
    at(url: string): ReadRpc<Value, Args, Failures, Produced, Sent, Answered>
    /** Where the handler answers: its route under the mount, once its file has loaded (16.88). */
    address: string | undefined
    /** What MCP and OpenAPI name the handler, once it has an address (20.12, 20.23). */
    readonly tool: string | undefined
    timeout: number | undefined
    crossOrigin: boolean | string[]
    maxBodySize: number | undefined
    publish: Publish
    /**
     * Whether the handler declared rungs.
     *
     * 18.8 — rungs a value pushed over the mux would not pass.
     */
    guarded: boolean
}

export type { CallAnswer } from './reactive/createMemo.ts'

/**
 * The `ValidationError` the wire answers args that do not hold to the schema 19.9 derives from
 * `Args`, and `never` where the derived schema is no object's and the wire holds nothing to it.
 *
 * MIRRORS `argsSchemaOf`, which reads the same `Args` off the `Rpc`'s call: an object's schema is
 * derived for ONE record, `undefined` dropped — not a scalar, a list, a callable or a union of
 * records (`anyOf`), and not `any`, `unknown` or `object`, which constrain nothing. `object` is told
 * from `{}`, the one other record with no keys, by `string`, which only `{}` takes.
 */
export type Annotated<Args> = 0 extends 1 & Args
    ? never
    : unknown extends Args
      ? never
      : Derived<Exclude<Args, undefined>>
// `Member` is distributed over and `Whole` is not: a member that is not the whole is one arm of a union.
type Derived<Member, Whole = Member> = Member extends
    readonly unknown[] | ((...given: never[]) => unknown)
    ? never
    : Member extends object
      ? [Whole] extends [Member]
          ? [keyof Member] extends [never]
              ? [string] extends [Member]
                  ? Failed<'ValidationError', Issues<Whole>>
                  : never
              : Failed<'ValidationError', Issues<Whole>>
          : never
      : never

/** Which generated listings carry a handler (20.1). */
export type Publish = {
    mcp?: boolean | undefined
    cli?: boolean | undefined
    openapi?: boolean | undefined
}

export type RpcContext<Args = unknown> = { request: Request; args: () => Args }

/**
 * The context key holding the args as sent.
 *
 * 11.26 — THE ARGS AS SENT, carried on the context under a key no rung spells, so the reach at the
 * onion's center keys the value by them rather than by what the gate made of them.
 */
const SENT: unique symbol = Symbol('abide.sent')

/**
 * 16.108 — what the center of a call's rungs reached and what it settled to, carried on the context
 * under a key no rung spells so a context a rung spread from it carries the same record.
 */
const REACHING: unique symbol = Symbol('abide.reaching')

type Reaching = { reached: unknown; settled: unknown }

/**
 * What a rung's `next` answers as a declaration types it: opaque, so what the rung answers in the
 * handler's place is told apart from the answer it passes on.
 */
declare const REACHED: unique symbol
type Reached = { readonly [REACHED]: true }

/**
 * The refusals a declaration's rungs answer with, read off what each answers.
 *
 * 16.86 — A REFUSAL A RUNG NAMES IS THE `Rpc`'s, and one it does not name is not: a `Failed` whose
 * name is `string` (a `Middleware` declaring no refusals) would widen every name the union narrows
 * by, and a rung answering `unknown` names none.
 */
type RungRefusals<Answers extends readonly unknown[]> =
    Answers[number] extends infer Answer
        ? Answer extends Failed<infer Name, unknown>
            ? string extends Name
                ? never
                : Answer
            : never
        : never

/** One rung of a handler's `middleware`, answering `Answer` in the handler's place or passing on. */
type HandlerRung<Args, Answer> = (
    next: (ctx?: RpcContext<Args>) => Promise<Reached>,
    ctx: RpcContext<Args>,
) => Answer | Promise<Answer>

export type RpcOptions<
    Args = unknown,
    Answers extends readonly unknown[] = unknown[],
> = {
    /** 16.112 — the verbs answered, in place of the ones the value is answered by (16.111). */
    methods?: readonly Method[] | undefined
    /** 16.113 — the address answered at, in place of the rpc file's route. */
    address?: string | undefined
    /** 16.118 — for a table: the columns its rows are read with, and the only ones a write may name. */
    columns?: readonly string[] | undefined
    description?: string | undefined
    /**
     * 16.86 — one rung per answer in `Answers`, each read in context: a rung's own refusals are
     * inferred where the list is written at the declaration.
     *
     * The plain array arm is the context a list built by a GENERIC helper is typed in: the mapped
     * arm is over `Answers`, still being inferred, so the helper's own `Args` read nothing there and
     * are `unknown`. It adds no refusal of its own — `Answers` is still read off the list — and
     * no `Args` either: a `Middleware` asking `args: () => unknown` of its context would otherwise
     * widen a keyed handler's to `unknown`, which its `Keyed` then refuses.
     */
    middleware?:
        | { [At in keyof Answers]: HandlerRung<Args, Answers[At]> }
        | readonly HandlerRung<NoInfer<Args>, unknown>[]
        | undefined
    timeout?: number | undefined
    publish?: Publish | undefined
    crossOrigin?: boolean | string[] | undefined
    maxBodySize?: number | undefined
    /**
     * 16.89 — what a run of a mutation `refresh`es once it answers without a refusal, or what
     * returns it for the call's `Args`. Never a `GET`'s (16.92).
     */
    refreshes?:
        | Refreshed
        | ((args: Args) => Refreshed | PromiseLike<Refreshed>)
        | undefined
}

/**
 * 16.89 — what `refreshes` names: a tag, a `Selection`, or a `memo` or an `Rpc` beside its pattern
 * (13.12) — `[boards, { personId }]` is `boards.refresh({ personId })`. 16.104 — and an `Rpc`'s
 * trigger options: `[whoAmI, undefined, { caller: true }]` is `whoAmI.refresh(undefined, { caller:
 * true })`, the calling browser's copies alone.
 */
export type Refreshed = readonly (
    | string
    | Selection
    | readonly [
          { refresh(pattern: never, options?: TriggerOptions): void },
          Record<string, unknown> | undefined,
          TriggerOptions?,
      ]
)[]

/**
 * A handler `declare` builds the value of: a plain function or a value, which no `memo` or source is.
 *
 * Told by a member both carry and neither of those does, so a `memo` handed in takes its own
 * overload, rather than a plain one that would drop the options it was built with.
 */
// 16.117 — and a source's stream, which a table, a pipe and a ledger take their own signature by.
type Plain = {
    invalidate?: never | undefined
    writable?: never | undefined
}

/**
 * What narrows a trigger on an `Rpc` beside its pattern: `caller`, the `principal.caller` of the one
 * browser whose followed copies it reaches (18.37) — `true` for the one making this request (18.39).
 */
type TriggerOptions = {
    /** 18.37, 18.39 — the one browser reached, by its `principal.caller`, or `true` for the one asking. */
    caller?: string | true | undefined
}

/** A handler's options: `RpcOptions` for a mutation, less `refreshes` for a `GET` (16.92). */
type OptionsOf<
    Writes extends boolean,
    Args,
    Answers extends readonly unknown[],
> = [Writes] extends [true]
    ? RpcOptions<Args, Answers>
    : Omit<RpcOptions<Args, Answers>, 'refreshes'>

/**
 * What `rpc` and each verb's `declare` are: a handler in, its `Rpc` out — a body, a `memo`, each
 * source and a plain value, one overload apiece.
 *
 * THE BODY COMES FIRST: a generic call in the options — a rung helper, 16.86 — is resolved once,
 * against the contextual type of the first signature it is checked under, and that answer is kept
 * for the rest. The body's `Args` is read off the handler; the value form's would be `undefined`,
 * and every rung helper was typed for it. The body's `& Plain` turns a `memo` or a source on to its
 * own overload, and the value form turns every function away.
 *
 * 16.92 — `Writes` is false for `GET` alone, whose options have no `refreshes`. 16.122 — `Read` is
 * true for `rpc.GET`, whose verbs are its read alone and whose options name none.
 */
type Declare<
    Writes extends boolean,
    Read extends boolean = false,
    Pinned extends Method = 'GET',
> = Body<Writes, Read, Pinned> & Served<Writes, Read>

/**
 * 16.111 — the body form alone: `rpc.POST`, `rpc.PUT`, `rpc.PATCH` and `rpc.DELETE` (16.122), whose
 * options name no `methods` (`Read`) and whose verb is `Pinned`, or the one `methods` names.
 */
type Body<
    Writes extends boolean,
    Read extends boolean = false,
    Pinned extends Method = 'GET',
> = {
    // 11.2 — keyed where the body declares a parameter, an optional one included; 16.87 — `Args`
    // read off the `args` the options declare where the parameter carries no annotation. A body
    // declaring none infers nothing, and `undefined` is the key an unkeyed `Rpc` is called with.
    // `Args` RAW in the options, never behind a conditional: a generic rung helper listed there
    // (16.86) infers its own `Args` from them while this one is unfixed, and a conditional is
    // evaluated then rather than carried — every such rung was typed for `undefined`.
    //
    // 16.110 — A HANDLER'S VALUE OPTIONS ARE A `memo`'S, its pace and its `store` among them.
    <
        Result = unknown,
        Args = undefined,
        Shaped = BodyValue<Result>,
        Gate = Schema<BodyValue<Result>>,
        ArgsGate = Schema<Args>,
        Answers extends readonly unknown[] = unknown[],
        const Methods extends readonly Method[] = [Pinned],
    >(
        body: ((args: Args) => Result) & Plain,
        options?: MemoOptions<
            Args,
            BodyValue<NoInfer<Result>>,
            Shaped,
            Gate,
            ArgsGate
        > &
            OptionsOf<Writes, Args, Answers> &
            Verbs<Read, Methods>,
    ): Rpc<
        Kept<Shaped>,
        Args,
        | AdoptedFailures<Result>
        | Refusals<Shaped, Gate, BodyValue<Result>, ArgsGate, Args>
        | RungRefusals<Answers>,
        BodyProduced<Result, Kept<Shaped>>,
        Methods[number]
    >
}

/**
 * Every form but the body's, in `Declare`'s order. 16.122 — under `rpc.GET` (`Read`), each answers
 * its read alone and its options name no `methods`.
 */
type Served<Writes extends boolean, Read extends boolean> = {
    // 16.6 — a memo, served as the keyed value it is: `rpc(digest.status)`. 16.111 — read alone, its
    // writes typed where `methods` names their verbs, and its failures the call's own.
    //
    // THE MEMO IS TAKEN WHOLE AND READ BY `MemoOf`, rather than its four parameters inferred from the
    // argument: an argument's `Args` is inferred from `invalidate`'s `Partial<Args>` as well as from
    // the call, and that candidate drops the `undefined` an optional parameter admits — so `rpc(tags)`
    // over `memo((args?: …) => …)` required its args.
    <
        Over extends AnyMemo & { method?: never | undefined },
        Answers extends readonly unknown[] = unknown[],
        const Methods extends readonly Method[] = ['GET'],
    >(
        // 16.119 — an `Rpc` is a `Memo` by its shape, and its `method` is what turns it away.
        source: Over,
        options?: OptionsOf<Writes, MemoOf<Over>['args'], Answers> &
            Verbs<Read, Methods>,
    ): ReadRpc<
        MemoOf<Over>['value'],
        MemoOf<Over>['args'],
        MemoOf<Over>['failures'] | RungRefusals<Answers>,
        MemoOf<Over>['produced'],
        'GET',
        Methods[number]
    > &
        HeldWrites<Methods, MemoOf<Over>['args'], MemoOf<Over>['value']> &
        Answering<
            Methods,
            'POST',
            {
                refresh: Sends<
                    'POST',
                    ReadRpc<unknown, MemoOf<Over>['args']>['refresh']
                >
            }
        >
    // 16.117 — a table: its rows read by a JSON match, written by key and deleted by a match.
    <
        Row extends Record<string, unknown>,
        Answers extends readonly unknown[] = unknown[],
        const Methods extends readonly Method[] = Reading<
            Read,
            ['GET', 'PUT', 'PATCH', 'DELETE']
        >,
    >(
        source: TableFace<Row>,
        options?: OptionsOf<Writes, Match<Row> | undefined, Answers> &
            Verbs<Read, Methods>,
    ): ReadRpc<
        Row[],
        Match<Row> | undefined,
        RungRefusals<Answers>,
        Row[],
        'GET',
        Methods[number]
    > &
        Answering<
            Methods,
            'PUT',
            {
                upsert: Sends<
                    'PUT',
                    (
                        rows: Row | readonly Row[],
                        options?: CallOptions<Row | readonly Row[]>,
                    ) => Promise<unknown>
                >
            }
        > &
        Answering<
            Methods,
            'PATCH',
            {
                update: Sends<
                    'PATCH',
                    (
                        rows: Partial<Row> | readonly Partial<Row>[],
                        options?: CallOptions<
                            Partial<Row> | readonly Partial<Row>[]
                        >,
                    ) => Promise<unknown>
                >
            }
        > &
        Answering<
            Methods,
            'DELETE',
            {
                delete: Sends<
                    'DELETE',
                    (
                        match: Match<Row>,
                        options?: CallOptions<Match<Row>>,
                    ) => Promise<unknown>
                >
            }
        >
    // 16.117 — a job: its status read and followed, and a run started ahead of its schedule.
    <
        Status,
        Input,
        Answers extends readonly unknown[] = unknown[],
        const Methods extends readonly Method[] = Reading<
            Read,
            ['GET', 'POST']
        >,
    >(
        source: JobFace<Status, Input>,
        options?: OptionsOf<Writes, undefined, Answers> & Verbs<Read, Methods>,
    ): ReadRpc<
        Status,
        undefined,
        RungRefusals<Answers>,
        Status,
        'GET',
        Methods[number]
    > &
        Answering<
            Methods,
            'POST',
            {
                run: Sends<
                    'POST',
                    (
                        input?: Input,
                        options?: CallOptions<Input | undefined, Status>,
                    ) => Promise<Status>
                >
            }
        >
    // 16.117 — a ledger: its entries read in order from a position or a cursor, and appended to.
    <
        Entry,
        Answers extends readonly unknown[] = unknown[],
        const Methods extends readonly Method[] = Reading<
            Read,
            ['GET', 'POST']
        >,
    >(
        source: LedgerFace<Entry>,
        options?: OptionsOf<Writes, LedgerRead | undefined, Answers> &
            Verbs<Read, Methods>,
    ): ReadRpc<
        Logged<Entry>[],
        LedgerRead | undefined,
        RungRefusals<Answers>,
        Logged<Entry>[],
        'GET',
        Methods[number]
    > &
        Answering<
            Methods,
            'POST',
            {
                append: Sends<
                    'POST',
                    (
                        entry: Entry,
                        options?: CallOptions<Entry, number> & {
                            key?: string | undefined
                        },
                    ) => Promise<number>
                >
            }
        >
    // 16.117 — a pipe: its status read and followed, and an item pushed through it for its answer.
    <
        In,
        Out,
        Answers extends readonly unknown[] = unknown[],
        const Methods extends readonly Method[] = Reading<
            Read,
            ['GET', 'POST']
        >,
    >(
        source: PipeFace<In, Out>,
        options?: OptionsOf<Writes, undefined, Answers> & Verbs<Read, Methods>,
    ): ReadRpc<
        PipeStatus,
        undefined,
        RungRefusals<Answers>,
        PipeStatus,
        'GET',
        Methods[number]
    > &
        Answering<
            Methods,
            'POST',
            {
                push: Sends<
                    'POST',
                    (input: In, options?: CallOptions<In, Out>) => Promise<Out>
                >
            }
        >
    // 16.1 — a plain value given an address, held as `reactive` holds one, which takes a `reactive`'s options beside the
    // address's (16.6), and no source's (11.81). Never a function: a handler's function is its body,
    // the first signature's (16.1). 16.111 — read alone, its writes typed where `methods` names them.
    <
        Accepted,
        Shaped = Accepted,
        Gate = Schema<Accepted>,
        Answers extends readonly unknown[] = unknown[],
        const Methods extends readonly Method[] = ['GET'],
    >(
        value: [Accepted] extends [(...given: never[]) => unknown]
            ? never
            : Held<Accepted>,
        options?: Omit<Shaping<Accepted, Shaped, Gate>, 'store'> & {
            // NAMED, AND `never`: without it the body form's `args` stopped typing an unannotated
            // body's parameter where `methods` sat beside it (16.87) — `({ n }) => …` read `n` as
            // `any`, the body form still the overload chosen.
            args?: never | undefined
            store?: KeptIn<undefined, NoInfer<Kept<Shaped>>> | undefined
        } & OptionsOf<Writes, undefined, Answers> &
            Verbs<Read, Methods>,
    ): ReadRpc<
        Kept<Shaped>,
        undefined,
        Refusals<Shaped, Gate, Accepted> | RungRefusals<Answers>,
        Kept<Shaped>,
        'GET',
        Methods[number]
    > &
        HeldWrites<Methods, undefined, Kept<Shaped>>
}

/**
 * 16.112, 16.122 — the `methods` a form's options name: the verbs, or none under one of `rpc`'s verb
 * members (`Read`), whose member names its verb.
 */
type Verbs<Read extends boolean, Methods> = [Read] extends [true]
    ? { methods?: never | undefined }
    : { methods?: Methods | undefined }

/** 16.122 — a source's default verbs, or its read alone under `rpc.GET`. */
type Reading<Read extends boolean, Derived extends readonly Method[]> = [
    Read,
] extends [true]
    ? ['GET']
    : Derived

/**
 * 16.111, 16.117 — `Member` where `Methods` names the `Verb` it writes by, and nothing where it does
 * not: an `rpc`'s face is the verbs it answers. `methods` the type cannot read names every verb.
 */
type Answering<
    Methods extends readonly Method[],
    Verb extends Method,
    Member,
> = Verb extends Methods[number] ? Member : unknown

/** Any memo: one answering a promise, or one streaming its chunks (`CallAnswer`). */
// biome-ignore lint/suspicious/noExplicitAny: any memo at all, whatever it keeps, takes and refuses.
type AnyMemo = Memo<any, any, any, any> | Memo<unknown[], any, any, unknown>

/** A memo's four parameters, read off it whole (16.6). */
type MemoOf<Over> =
    Over extends Memo<infer Value, infer Args, infer Failures, infer Produced>
        ? { value: Value; args: Args; failures: Failures; produced: Produced }
        : never

/** 16.115-16.117 — a memo's or a value's `set` by `PUT` and `patch` by `PATCH`, its owner's writes (11.76). */
type HeldWrites<Methods extends readonly Method[], Args, Value> = Answering<
    Methods,
    'PUT',
    { set: Sends<'PUT', Memo<Value, Args>['set']> }
> &
    Answering<
        Methods,
        'PATCH',
        { patch: Sends<'PATCH', Memo<Value, Args>['patch']> }
    >

/**
 * 16.117 — a member of an `rpc`'s face, carrying the verb it is sent with and the address it is sent to
 * as an `Rpc` carries its own, so `outbox` is handed one as it is handed an `Rpc` (46.16).
 */
type Sends<Verb extends Method, Write> = Write & {
    readonly method: Verb
    readonly address: string | undefined
}
/** 16.117 — a table as `rpc` reads it: called for rows, and upserted and updated by key. */
type TableFace<Row> = ((match?: Match<Row>) => Row[]) & {
    upsert(rows: Row | readonly Row[]): void
    update(rows: Partial<Row> | readonly Partial<Row>[]): void
    delete(match: Match<Row>): number
    readonly writable: WritableStream<Row>
}

/** 16.117 — a job as `rpc` reads it: a status memo and a run. */
type JobFace<Status, Input> = {
    status: Memo<Status>
    run: (input?: Input) => Promise<Status>
    stop: () => Promise<Status>
}

/** 16.117 — a ledger as `rpc` reads it: a read from a position or a cursor, and an append. */
type LedgerFace<Entry> = ((
    from?:
        | { from?: number | undefined; live?: boolean | undefined }
        | { cursor: string; live?: boolean | undefined },
) => ReadableStream<Logged<Entry>>) & {
    append: (
        entry: Entry,
        options?: { key?: string | undefined },
    ) => Promise<number>
}

/** 16.117 — a pipe as `rpc` reads it: a call for an item's answer, and its status. */
type PipeFace<In, Out> = ((input: In) => Promise<Out>) & {
    readonly status: Memo<PipeStatus>
    readonly readable: ReadableStream<unknown>
    stop(): Promise<void>
}

/** What a handler's triggers do before a call has built its value: nothing, there being no entry (13.19). */
const UNREACHED = {
    refresh: (): void => undefined,
    invalidate: (): void => undefined,
}

/**
 * Builds the handler declarer for one method, which `rpc` builds on for each verb it answers — or, given
 * `copy`, a browser's copy of one, whose value is the wire's and which streams where the build says.
 */
export function declare<Declared extends Method>(
    method: Declared,
    copy?: { streams: boolean },
): Declare<Declared extends 'GET' ? false : true, false, Declared> {
    return ((handler: unknown, options?: RpcOptions): unknown => {
        // 16.92 — for a caller the types did not reach.
        if (method === 'GET' && options?.refreshes !== undefined)
            throw new Error(
                'abide: a `GET` was declared with `refreshes`, which only a mutation takes. Refresh from the write that changed the value. RULEBOOK 16.92.',
            )
        // 16.6, and 16.7's `ttl` of 0 on a mutation over a body: each call is a write, so nothing a
        // previous call produced is served to the next one. 13.16 — and marked, so a sweep never
        // sends it again. A value has no body to run again, and takes no `ttl` (11.81).
        const cacheOptions =
            method === 'GET' ? undefined : { ttl: 0, [MUTATION]: true as const }
        // 16.6 — A PLAIN FUNCTION'S VALUE IS BUILT WITH THE WHOLE OPTIONS OBJECT: `reactive` reads
        // the keys that are its own and passes over the address's, so nothing splits them. 16.7's
        // `ttl` is a default the handler's own overrides.
        const value = handlerValue(
            handler,
            cacheOptions === undefined || typeof handler !== 'function'
                ? options
                : {
                      ...cacheOptions,
                      ...options,
                      // A `ttl` given `undefined` declares none, and 0 stands.
                      ttl:
                          (options as { ttl?: number | undefined } | undefined)
                              ?.ttl ?? cacheOptions.ttl,
                  },
        )
        const keyed = isKeyed(value)
        // 16.32 — a handler whose body is an async generator answers its chunks; a browser's copy is
        // told so by the build, since its body is the wire's. One whose body hands a generator back
        // is read off the value each call reaches (`answerOfCall`).
        const streams =
            copy !== undefined
                ? copy.streams
                : typeof handler === 'function' &&
                  !isReactive(handler) &&
                  !isKeyed(handler) &&
                  isStreamBody(handler as (args: never) => unknown)
        // 19.7 — the handler's `args` gate and its parameter defaults, on the `Rpc` too, for the
        // wire to coerce and key by. 11.27, 11.29 — THE DEFAULTS ARE APPLIED AT THE CALL rather than
        // left to the value's own reach: a value behind rungs is keyed ahead of the handler's, and
        // the seed buffer files the call by the args it was handed.
        const contract = contractOf(keyed ? value : undefined)
        const reach = (args?: unknown): unknown =>
            keyed ? (value as (args: unknown) => unknown)(args) : value
        // 16.11, 16.12 — THE RUNGS, IN REGISTRATION ORDER, around the reach. Built once, at the
        // declaration (16.14); a value keyed by args, so a second call with the same args in one
        // request joins the first (1.8) and a server files one per request (11.32).
        // `Reached` is the declaration's view of `next`; at run time it answers the handler's value.
        const rungs = (options?.middleware ?? []) as readonly Rung<
            RpcContext,
            unknown
        >[]
        // A rung that handed `next` a context of its own making chose those args.
        const argsOf = (ctx: RpcContext): unknown =>
            SENT in ctx ? (ctx as { [SENT]: unknown })[SENT] : ctx.args()
        // 16.121 — THE REQUEST IS READ WHEN A RUNG READS IT, so rungs that never do run in an
        // `App.run` scope made without one (42.8).
        const contextOf = (args: unknown, reaching: Reaching): RpcContext =>
            ({
                get request() {
                    return RPC_SERVER.request()
                },
                args: argsOnce(gateOf(contract), args),
                [SENT]: args,
                [REACHING]: reaching,
            }) as RpcContext
        // 16.32 BEHIND RUNGS — A STREAM'S CHUNKS ARE FORWARDED, not collected. The center of the
        // onion is an async function, and a `Reactive` is thenable (1.4), so handing a streaming value
        // out through it would wait out the whole run and answer the accumulation once it closed. So
        // the center waits only until the value settles or turns out to stream (9.6), and hands a
        // stream on as its chunks — a generator, which is not thenable. The value the call reaches
        // resolves to it and is a stream of its own from then (9.6), so a second call joining it
        // (1.8) reads the same accumulation. A refusal a rung answers with is the value's refusal.
        const center = async (
            args: unknown,
            reaching?: Reaching,
        ): Promise<unknown> => {
            const reached = reach(args)
            const started = performance.now()
            try {
                const settled = await streamingOrSettled(reached)
                if (settled === STREAMING) return chunksOfStream(reached)
                if (reaching !== undefined) {
                    reaching.reached = reached
                    reaching.settled = settled
                }
                return settled
            } finally {
                RPC_SERVER.handled?.(rpc, performance.now() - started)
            }
        }
        const onion =
            rungs.length === 0
                ? null
                : compose(rungs, async (ctx: RpcContext) =>
                      center(
                          argsOf(ctx),
                          (ctx as { [REACHING]?: Reaching | undefined })[
                              REACHING
                          ],
                      ),
                  )
        // 16.108, 13.4 — AN ANSWER THE RUNGS HANDED THROUGH UNTOUCHED IS THE HANDLER'S VALUE, ADOPTED
        // (11.12): the entry a call reads then follows that value's refresh, invalidate and writes,
        // where the settled snapshot never moved. One a rung made itself, or a refusal, is the answer.
        const answer =
            onion === null
                ? center
                : async (args: unknown): Promise<unknown> => {
                      const reaching: Reaching = {
                          reached: undefined,
                          settled: undefined,
                      }
                      const answered = await onion(contextOf(args, reaching))
                      return reaching.reached !== undefined &&
                          answered === reaching.settled &&
                          !isFailed(answered)
                          ? adopting(reaching.reached as Reactive<unknown>)
                          : answered
                  }
        // 16.89 — `refreshes` IS THE OUTERMOST LAYER, outside every rung, so what any of them
        // refuses with refreshes nothing; and it is no rung, so a guarded `GET`'s follow (18.8) does
        // not count it as one.
        const refreshes = options?.refreshes
        const wrapped =
            onion === null && refreshes === undefined
                ? null
                : keyedValue(
                      refreshes === undefined
                          ? answer
                          : (args: unknown) =>
                                answerThenRefresh(
                                    answer(args),
                                    () =>
                                        refreshEach(
                                            typeof refreshes === 'function'
                                                ? refreshes(args)
                                                : refreshes,
                                        ),
                                    () => rpc.address ?? 'a handler',
                                ),
                      // 16.117 — it holds the answer per request, so it follows and looks at the
                      // source as the value behind it does.
                      {
                          ...cacheOptions,
                          [RPC_SOURCE]: (
                              options as Partial<
                                  Record<typeof RPC_SOURCE, unknown>
                              >
                          )?.[RPC_SOURCE],
                      } as typeof cacheOptions,
                  )
        const reachThrough =
            wrapped === null ? reach : (wrapped as (args: unknown) => unknown)
        // 16.3 — the handler's own `Reactive`. A `Keyed` reaches its entry, which is 1.7's start
        // and 1.8's join; an unkeyed value has one entry and the call is the reach of it.
        //
        // 41.13 — AND REPORTED, where the call is made in a page's render: the browser's own call for
        // this handler and these args is then answered from what this one reached, rather than by
        // running the handler again. In a browser nothing fills the slot, so the report is one load
        // of a `null`.
        //
        // 15.8 — AND REFUSED AHEAD OF THE HANDLER where the args leave a parameter of its route no
        // spelling (30.3, 30.19), as the wire refuses them: a render and the browser's call then
        // reach the same refusal, and there is no request for the render to report.
        //
        // THE ROUTE IS COMPILED ONCE PER ADDRESS, which is stamped after the declaration (16.10),
        // and every call, `rpc.url` and `rpc.raw` read it.
        let route: HandlerRoute | undefined
        const routeAt = (address: string): HandlerRoute => {
            if (route?.address !== address) route = new HandlerRoute(address)
            return route
        }
        const reachCall = (given?: unknown, options?: CallOptions): unknown => {
            // 15.8, 19.9 — the args every way of calling the handler is held to.
            let args: unknown
            try {
                args = acceptedArgs(rpc, given)
            } catch (refused) {
                if (!isFailed(refused)) throw refused
                return reactive(() => refused)
            }
            const route =
                rpc.address === undefined ? undefined : routeAt(rpc.address)
            if (route?.segments !== undefined) {
                try {
                    route.path(args as Record<string, unknown> | undefined)
                } catch (refused) {
                    return reactive(() => refused)
                }
            }
            const reached = callLoad(
                reachThrough,
                args,
                options?.signal,
                rpc.timeout ?? RPC_SERVER.timeout(),
                options?.offline as ((args: unknown) => unknown) | undefined,
                options?.onprogress,
            )
            RPC_SERVER.reached?.(rpc, args, reached, route)
            // 38.199 — what `settled` names a call still in flight by.
            nameLoad(reached, method, rpc.address)
            return reached
        }
        // 16.3 — WHAT A CALL ANSWERS IS WHAT THE HANDLER'S BODY ANSWERS: a promise of the value or
        // its refusal, or the stream of its chunks. The value the call reached stays the handler's,
        // carried on the answer for a derived `reactive` handing it back whole to adopt (11.12).
        const call = (given?: unknown, options?: CallOptions): unknown =>
            answerOfCall(reachCall(given, options), streams, options?.signal)
        // THE HANDLER'S OWN TRIGGERS, handed the pattern, which a `Keyed` narrows by.
        //
        // 13.19 — AND NOT YET BUILT, NEITHER BUILDS IT: building an unkeyed value starts its body
        // (1.7), so a trigger over a server's never-called write would run it.
        // Until a call reaches it the handler has no entry, and a trigger does nothing.
        const built = value as Record<
            'refresh' | 'invalidate',
            (pattern?: unknown) => void
        >
        const faceHere = (): typeof built =>
            builtHere(value) ? built : UNREACHED
        // 16.134 — one copy per app reached, so a call made through two `at`s of one URL is one copy's.
        const copies = new Map<string, unknown>()
        const rpc = Object.assign(call, contract, {
            [REACH_CALL]: reachCall,
            method,
            methods: [method] as readonly Method[],
            description: options?.description,
            address: undefined as string | undefined,
            timeout: options?.timeout,
            crossOrigin: options?.crossOrigin ?? false,
            maxBodySize: options?.maxBodySize,
            publish: options?.publish ?? {},
            guarded: rungs.length > 0,
            [DERIVED_ARGS]: undefined as HeldToAnnotation[typeof DERIVED_ARGS],
            [DATED_ARGS]: undefined as HeldToAnnotation[typeof DATED_ARGS],
            isError: isFailedNamed,
            at(url: string): unknown {
                const sendTo = RPC_SERVER.sendTo
                if (sendTo === null)
                    throw new Error(
                        'abide: `handler.at` was called in a browser. It sends from a server, which holds the seal the other app signs it in by; call a handler of this app that calls `.at`. RULEBOOK 16.135.',
                    )
                const base = httpBaseOf(url)
                if (base === undefined)
                    throw new Error(
                        `abide: \`handler.at\` was handed ${JSON.stringify(url)}, which is no http or https URL. RULEBOOK 16.134.`,
                    )
                let copy = copies.get(base)
                if (copy === undefined) {
                    const address = addressOf(rpc)
                    copy = remoteCopy(
                        declare as never,
                        method,
                        rpc.methods,
                        unmounted(address) ?? address,
                        streams,
                        () => base,
                        sendTo(base),
                        (
                            options as
                                | { [RPC_SOURCE]?: RpcSource | undefined }
                                | undefined
                        )?.[RPC_SOURCE]?.members ?? {},
                    )
                    ;(copy as { at: unknown }).at = rpc.at
                    copies.set(base, copy)
                }
                return copy
            },
            url(args?: Record<string, unknown>): string {
                return rpcRequest(method, routeAt(addressOf(rpc)), args).url
            },
            raw(
                args?: Record<string, unknown>,
                init?: RequestInit,
            ): Promise<Response> {
                const asked = rpcRequest(method, routeAt(addressOf(rpc)), args)
                const given = rawInit(asked, init)
                // IN PROCESS ON A SERVER, through the app the process holds; OVER THE WIRE elsewhere.
                if (RPC_SERVER.raw !== null)
                    return RPC_SERVER.raw(
                        new Request(
                            new URL(asked.url, IN_PROCESS_ORIGIN),
                            given,
                        ),
                    )
                // 26.24 — a sign-in made raw is still a sign-in.
                return fetch(asked.url, given).then((answer) => {
                    principalRotated(answer, given.method ?? method)
                    return answer
                })
            },
        }) satisfies Gated<unknown>
        const members = rpc as unknown as Record<string, unknown>
        // 20.23 — read as it is asked for: the address is given once the file has loaded (16.88).
        Object.defineProperty(rpc, 'tool', {
            get: (): string | undefined =>
                rpc.address === undefined
                    ? undefined
                    : surfaceName(
                          method,
                          unmounted(rpc.address) ?? rpc.address,
                      ),
        })
        // 7.10, 7.18 — A TRIGGER ON A SERVER REACHES EVERY BROWSER HOLDING WHAT IT NAMES, through the
        // mux (18.3) — 18.37, or the one browser `caller` names. None follow in a browser, where the
        // trigger is the copy's own, and a copy cannot tell whose caller it is (18.38, 26.22).
        for (const name of ['refresh', 'invalidate'] as const)
            members[name] = (
                pattern?: unknown,
                options?: TriggerOptions,
            ): void => {
                const caller = options?.caller
                if (caller !== undefined && !isServer())
                    throw new Error(
                        `abide: \`${name}\` was given a \`caller\` in a browser, which cannot tell whose browser it is. Trigger it from the server. RULEBOOK 18.38.`,
                    )
                faceHere()[name](pattern)
                for (const followers of RPC_SERVER.following)
                    followers.broadcast(rpc, name, pattern, caller)
            }
        // 11.76, 11.77 — A HANDLER IS A MEMO WITH AN ADDRESS (16.6): its owner writes and follows the
        // value for some args as a memo's does — reached past every rung, since the owner is no caller.
        // The handler's own value takes the owner's write as what it produced, and its followers are
        // sent it; a browser's copy takes it as a write to this page's copy, not synced until the
        // server's answer (3.10).
        Object.assign(
            members,
            ownerWrites(
                reach as (args: unknown) => Reactive<unknown>,
                copy !== undefined,
            ),
        )
        members.outbox = (pattern?: unknown): QueuedCall[] =>
            outbox(rpc as never, pattern as Record<string, unknown> | undefined)
        // 21.8, 18.5 — a `GET` over a `global` value, the value it is serving for some args: a cache
        // may hold it for as long as it lives, and the mux may feed it. A request-local one is a
        // forwarder to a value built per request (11.32).
        //
        // READ OFF THE VALUE rather than off the call: behind a rung the call settles to what the
        // value produced, and holds no way back to it. A keyed value is looked up without a reach,
        // so asking starts nothing (11.54).
        if (method === 'GET' && !isForwarder(value))
            GLOBAL_GETS.set(
                rpc,
                keyed
                    ? {
                          key: (args) => keyOf(contract, args),
                          at: (key) =>
                              (
                                  value as { entries: Map<string, unknown> }
                              ).entries.get(key),
                          reach: (args) => reach(args),
                      }
                    : { key: () => '', at: () => value, reach: () => value },
            )
        // 13.15 — the tags its followers carry: a handed value's own, as the build reads them (18.4),
        // or the `GET`'s where it built the value itself.
        if (method === 'GET') {
            const tags =
                value === handler
                    ? DECLARED_TAGS.get(value as object)
                    : (options as { tags?: string[] | undefined } | undefined)
                          ?.tags
            if (tags !== undefined) DECLARED_TAGS.set(rpc, tags)
        }
        return rpc
    }) as Declare<Declared extends 'GET' ? false : true, false, Declared>
}

/**
 * 16.117 — WHAT A SOURCE HANDS `rpc`, its `RPC_SOURCE` member called with what hears it change: what
 * its `GET` answers, each write and its verb, its read's options, and how its change is heard. The
 * memo holding the `GET`'s answer per args is its one consumer (`createKeyed`): it follows the source
 * at each run and looks at it at each reach. Every field is every source's, and `follow` and `look`
 * do nothing on one with nothing to follow or look at.
 */
export type RpcSource = {
    /** What the `GET` answers: a body run per args, a memo, or a value. */
    read: unknown
    /** Each member the source is written by, and its verb. */
    members: Readonly<Record<string, Method>>
    /** 16.111 — whether its members' verbs are answered with no `methods` declared. */
    written: boolean
    /** A member's write in process, or `undefined` where it is the `Rpc`'s own owner write (11.76). */
    write(member: string): ((...given: unknown[]) => unknown) | undefined
    /** 47.26 — at each run of the `GET`: what heard the source is told its next change. */
    follow(): void
    /** At each reach of the `GET`, before what it holds answers. */
    look(): void
    /** 16.115 — `global` where the app's options give none. */
    global: boolean | undefined
    /** 16.123, 16.125 — the `args` gate where the app's options give none. */
    args: unknown
    /** 16.118 — the source read and written by `columns` alone, where it has columns. */
    columns: ((columns: readonly string[]) => RpcSource) | undefined
    /** 18.50 — where its read hands on numbered entries: how one resumes past those a reader holds. */
    positions: Positions | undefined
}

/** 18.50 — a log of numbered entries, as a read of it resumes. */
export type Positions = {
    /** The log's own name, or one standing in where its store has none, and its last number. */
    standing(): Promise<{ log: string; last: number }>
    of(chunk: unknown): number
}

/** A value carrying its `RpcSource`, built with what hears it change. */
type Sourced = { [RPC_SOURCE](heard: () => void): RpcSource }

/**
 * 16.122 — `rpc` under one verb named: a body answering that verb alone, and under `GET` a value or a
 * source answering its read alone.
 */
type Verbed = {
    readonly GET: Declare<false, true>
    readonly POST: Body<true, true, 'POST'>
    readonly PUT: Body<true, true, 'PUT'>
    readonly PATCH: Body<true, true, 'PATCH'>
    readonly DELETE: Body<true, true, 'DELETE'>
}

/**
 * A value, a function or a source given an address: one name over the verbs the value answers by
 * (16.111, 16.117), the ones `methods` names (16.112), or the one its member names (16.122).
 */
export const rpc: Declare<true> & Verbed = Object.assign(
    (value: unknown, options?: RpcOptions): unknown =>
        declared(value, options, undefined),
    {
        GET: verbed('GET'),
        POST: verbed('POST'),
        PUT: verbed('PUT'),
        PATCH: verbed('PATCH'),
        DELETE: verbed('DELETE'),
    },
) as unknown as Declare<true> & Verbed

/** 16.122 — `rpc` under `verb`. */
function verbed(
    verb: Method,
): (value: unknown, options?: RpcOptions) => unknown {
    return (value, options) => declared(value, options, verb)
}

/** `rpc`, its verb named by its member (16.122) where `pinned` is one, as `methods` names it. */
function declared(
    value: unknown,
    options: RpcOptions | undefined,
    pinned: Method | undefined,
): unknown {
    // 16.119 — an `rpc` is answered at the one address it was declared at: a server block exporting
    // one, imported from a server file, would answer it twice.
    if (isRpc(value))
        throw new Error(
            "abide: this value is an `rpc` already, answered at its own address. A <script server> exports bare values; import a server file's `rpc` where it is called instead. RULEBOOK 16.119.",
        )
    // 16.109 — the server owns no `Reactive`, as a handler or as a value it serves.
    if (isReactive(value)) throw new TypeError(SERVES_NO_REACTIVE)
    const {
        methods: named,
        address: _address,
        columns,
        ...rest
    } = options ?? {}
    // 16.122 — a member names its verb, which `methods` beside it would name again.
    if (named !== undefined && pinned !== undefined)
        throw new Error(
            `abide: \`rpc.${pinned}\` was declared with \`methods\`, and its member names its verb. Write \`rpc\` with \`methods\` in place of the member. RULEBOOK 16.122.`,
        )
    const methods = pinned === undefined ? named : [pinned]
    const sourced = isSourced(value)
    if (!sourced && typeof value === 'function') {
        if (columns !== undefined) refuseColumns()
        const verbs = calledVerbs(methods)
        const main = declare(verbs[0] as Method)(
            value as never,
            rest as never,
        ) as unknown as { methods: readonly Method[] }
        main.methods = verbs
        return main
    }
    // 47.26 — a source's change refreshes this `GET`, which `main` is by the time one is heard.
    const heard = (): void => main.refresh()
    let source = sourced
        ? (value as Sourced)[RPC_SOURCE](heard)
        : valueSource(value)
    if (columns !== undefined)
        source = source.columns?.(columns) ?? refuseColumns()
    const verbs = sourceVerbs(source.members, methods, source.written)
    // 16.89 — `refreshes` is the writes', each face's. A value answering `GET` alone hands it to its
    // read, which refuses it (16.92).
    const { refreshes: _writes, ...read } = rest
    const given = (verbs.length === 1 ? rest : read) as {
        global?: boolean | undefined
        args?: unknown
    }
    const main = declare('GET')(
        source.read as never,
        {
            ...given,
            global: given.global ?? source.global,
            args: given.args ?? source.args,
            [RPC_SOURCE]: source,
        } as never,
    ) as unknown as Record<string, unknown> & {
        methods: readonly Method[]
        address: string | undefined
        [FACES]: Partial<Record<Method, unknown>>
        refresh(): void
        (args?: unknown): unknown
    }
    main.methods = verbs
    const faces: Partial<Record<Method, unknown>> = {}
    const shared = facesOptions(rest)
    for (const member in source.members) {
        const verb = source.members[member] as Method
        if (!verbs.includes(verb)) continue
        // 16.117 — EACH WRITE IS A MEMBER, in process here: the source's own, or the `Rpc`'s owner
        // write on the entry it serves. One face on both sides: a source's own answers a promise here
        // as it does on the browser's copy, and each names the verb it is sent with there.
        const own = source.write(member)
        if (own !== undefined)
            main[member] = async (...given: unknown[]) => {
                const answer = await own(...given)
                // A refusal the source answered rejects, as a call of the `Rpc` does (16.3).
                if (isFailed(answer)) throw answer
                return answer
            }
        const write = main[member] as (...given: unknown[]) => unknown
        Object.defineProperties(write, {
            method: { value: verb },
            address: { get: () => main.address },
        })
        // 16.116 — WHAT THE BROWSER SENDS IS WHAT THE MEMBER IS GIVEN, and a `patch` handed a function
        // sends the JSON Patch it made, applied here to the value as it stands.
        faces[verb] = declare(verb)(
            (async (args: {
                given?: unknown[] | string | undefined
                ops?: PatchOp[] | string | undefined
                key?: string | undefined
            }) => {
                // A `DELETE` carries its args in the query, each member JSON text where no schema
                // read it back (16.9).
                const given = jsonOf(args?.given) ?? []
                const ops = jsonOf(args?.ops)
                const handed =
                    own !== undefined
                        ? // 16.144 — a source's write is handed the one thing it writes, and the options
                          // the wire may name: never what stood beside it, which would be read as a
                          // `signal`. 46.23 — a queued call's key, the same on every send of it.
                          [
                              given[0],
                              {
                                  key:
                                      args?.key ??
                                      RPC_SERVER.request().headers.get(
                                          'idempotency-key',
                                      ) ??
                                      undefined,
                              },
                          ]
                        : ops === undefined
                          ? given
                          : [...given, (held: unknown) => applyPatch(held, ops)]
                const answered = await write(...handed)
                // 16.115 — an owner write by `PUT` or `PATCH` answers the value it leaves, which the
                // copy then holds: a `set`'s args are absent where it was handed the value alone.
                if (own === undefined && verb !== 'POST')
                    return main(
                        verb === 'PUT' && given.length < 2
                            ? undefined
                            : given[0],
                    )
                return answered === undefined ? null : answered
            }) as never,
            shared as never,
        )
    }
    main[FACES] = faces
    ;(main as unknown as { [POSITIONS]: Positions | undefined })[POSITIONS] =
        source.positions
    return main
}

/** `value`, or what it reads as where it is JSON text. */
function jsonOf<Value>(value: Value | string | undefined): Value | undefined {
    return typeof value === 'string' ? (JSON.parse(value) as Value) : value
}

/** 16.117 — whether `value` is a source carrying its `RpcSource`. */
function isSourced(value: unknown): value is Sourced {
    return (
        value !== null &&
        (typeof value === 'object' || typeof value === 'function') &&
        typeof (value as Partial<Sourced>)[RPC_SOURCE] === 'function'
    )
}

/** 16.111, 16.112 — a function's one verb: `GET`, or the one `methods` names. */
function calledVerbs(
    declared: readonly Method[] | undefined,
): readonly Method[] {
    if (declared === undefined) return ['GET']
    for (const verb of declared)
        if (!METHODS.includes(verb))
            throw new Error(
                `abide: an \`rpc\` was declared with \`methods\` naming ${JSON.stringify(verb)}, which a function does not answer by. RULEBOOK 16.112.`,
            )
    if (declared.length !== 1)
        throw new Error(
            `abide: an \`rpc\` over a function was declared with \`methods\` naming ${declared.length} verbs, and a function is called by one. RULEBOOK 16.112.`,
        )
    return declared
}

/**
 * 16.111, 16.112, 16.117 — the verbs a value or a source answers by: its read, `GET`, then each its
 * members write by where its kind is `written` by default, or the ones `methods` keeps of them — the
 * read always among them.
 */
function sourceVerbs(
    members: Record<string, Method>,
    declared: readonly Method[] | undefined,
    written: boolean,
): readonly Method[] {
    const able: Method[] = ['GET']
    for (const member in members) {
        const verb = members[member] as Method
        if (!able.includes(verb)) able.push(verb)
    }
    if (declared === undefined) return written ? able : ['GET']
    for (const verb of declared)
        if (!able.includes(verb))
            throw new Error(
                `abide: an \`rpc\` was declared with \`methods\` naming ${JSON.stringify(verb)}, which this value answers by only as ${able.join(', ')}. RULEBOOK 16.112, 16.117.`,
            )
    if (!declared.includes('GET'))
        throw new Error(
            'abide: an `rpc` over a value was declared with `methods` leaving out `GET`, which every value is read by. RULEBOOK 16.112.',
        )
    // The read first: it is what a call of the `rpc` sends.
    return ['GET', ...declared.filter((verb) => verb !== 'GET')]
}

function refuseColumns(): never {
    throw new Error(
        'abide: an `rpc` was declared with `columns`, which only a table is read and written by. RULEBOOK 16.118.',
    )
}

/** Whether `value` is an `Rpc` already. */
function isRpc(value: unknown): boolean {
    return typeof value === 'function' && REACH_CALL in value
}

/** The options a value's write faces share with it: who may call them, and how. */
function facesOptions(options: RpcOptions): RpcOptions {
    return {
        refreshes: options.refreshes,
        description: options.description,
        middleware: options.middleware,
        timeout: options.timeout,
        publish: options.publish,
        crossOrigin: options.crossOrigin,
        maxBodySize: options.maxBodySize,
    }
}

/** The handler's mount address, or a throw naming where one comes from. */
function addressOf(rpc: { address: string | undefined }): string {
    if (rpc.address === undefined)
        throw new Error(
            'abide: this handler has no address yet. A handler is given one where it is mounted: an `rpc` a server file exports (RULEBOOK 16.2), or a value a <script server> exports (RULEBOOK 16.70).',
        )
    return rpc.address
}

/**
 * A rung's `ctx.args()`: the args validated on the first ask, and that answer kept after it.
 *
 * 16.17, 16.18, 16.19 — validated against the `args` the value declared on the first ask, and the
 * answer kept for every rung after it. A refusal is thrown, so it leaves the whole onion (16.21)
 * and is answered at its own status.
 */
function argsOnce(
    gate: Schema<unknown> | undefined,
    args: unknown,
): () => unknown {
    let asked = false
    let answer: unknown
    return () => {
        if (asked) return answer
        // Validated BEFORE it is marked asked, so a rung that caught the refusal and asks again is
        // refused again rather than handed nothing.
        answer = gate === undefined ? args : checkArgs(gate, args)
        asked = true
        return answer
    }
}

/**
 * What a handler's run answered, with its `refreshes` run once it is known not to be a refusal.
 *
 * 16.90 — before the answer settles, so nothing the call's caller does next reads from before the
 * write. 16.91 — a stream's at its close, where the write is whole, and not where it fails: a
 * failure is thrown out of `yield*` past the refresh.
 */
async function answerThenRefresh(
    answer: Promise<unknown>,
    refresh: () => void | Promise<void>,
    named: () => string,
): Promise<unknown> {
    const answered = await answer
    if (isFailed(answered)) return answered
    if (isAsyncIterable(answered))
        return refreshedAtClose(answered, refresh, named)
    const refreshing = refreshOrWarn(refresh, named)
    if (refreshing !== undefined) await refreshing
    return answered
}

async function* refreshedAtClose(
    chunks: AsyncIterable<unknown>,
    refresh: () => void | Promise<void>,
    named: () => string,
): AsyncGenerator<unknown> {
    yield* chunks
    const refreshing = refreshOrWarn(refresh, named)
    if (refreshing !== undefined) await refreshing
}

const REFRESHES_LOG = namedLogger('abide:reactive')

/**
 * 16.102 — A FAILING `refreshes` LEAVES THE ANSWER AS THE HANDLER MADE IT: the write has landed, and
 * a refusal or a 500 here is a write a retrying client makes twice. Warned once instead.
 */
function refreshOrWarn(
    refresh: () => void | Promise<void>,
    named: () => string,
): void | Promise<void> {
    const warn = (failure: unknown): void =>
        REFRESHES_LOG.warning(
            `${named()}: its refreshes failed, and the write is answered as it returned.`,
            failure,
        )
    try {
        const refreshing = refresh()
        if (refreshing !== undefined) return refreshing.catch(warn)
    } catch (failure) {
        warn(failure)
    }
}

/**
 * 16.89 — `refresh` over each entry `refreshes` named, its tags as one selection, once a promise of
 * them settles: 16.101 runs the function in the call's scope, so it may `await principal.resolved`
 * for whose entry the write changed.
 */
export function refreshEach(
    refreshed: Refreshed | PromiseLike<Refreshed>,
): void | Promise<void> {
    if (isThenable(refreshed))
        return Promise.resolve(refreshed).then(refreshEach)
    // 16.103 — one entry failing leaves the rest to refresh; the first failure is what 16.102 warns.
    let tags: string[] | undefined
    let failed: { failure: unknown } | undefined
    for (const entry of refreshed as Refreshed) {
        if (typeof entry === 'string') {
            ;(tags ??= []).push(entry)
            continue
        }
        try {
            if (Array.isArray(entry))
                entry[0].refresh(entry[1] as never, entry[2])
            else refresh(entry as Selection)
        } catch (failure) {
            failed ??= { failure }
        }
    }
    if (tags !== undefined) refresh({ tags })
    if (failed !== undefined) throw failed.failure
}

/** The handler's value for `args`, as `rpc` reached it: what abide's own callers hold (`REACH_CALL`). */
export function reachOf(
    rpc: unknown,
    args?: unknown,
    options?: CallOptions,
): unknown {
    return (
        rpc as {
            [REACH_CALL]: (args?: unknown, options?: CallOptions) => unknown
        }
    )[REACH_CALL](args, options)
}
