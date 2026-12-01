import { Cause, Effect, Exit, Option } from 'effect';
import { HTTPError } from 'nitro';
import { z } from 'zod';
import { InvalidRequest } from './errors';
import { runtime } from './runtime';
import type { ApiError } from './errors';
import type { ManagedRuntime } from 'effect';
import type { H3Event } from 'nitro';

// A tag missing here fails typecheck, so every ApiError has a status.
const STATUS: { [K in ApiError['_tag']]: number } = {
  InvalidRequest: 400,
  InvitationsRefused: 422,
  MigrationError: 500,
  SqlError: 500,
  UnknownProfile: 404,
};

/** What a route's Effect may require: the services the runtime provides. */
type ApiServices = ManagedRuntime.ManagedRuntime.Services<typeof runtime>;

/**
 * Runs a route's Effect; a typed failure becomes an `HTTPError` with its
 * status. A 500 answers a generic message and logs the cause on the server.
 * A refused send also answers its row errors, under `data.errors`.
 */
export async function runApi<A>(
  effect: Effect.Effect<A, ApiError, ApiServices>,
): Promise<A> {
  const exit = await runtime.runPromiseExit(effect);
  if (Exit.isSuccess(exit)) {
    return exit.value;
  }
  const error = Cause.findErrorOption(exit.cause);
  if (Option.isNone(error) || STATUS[error.value._tag] >= 500) {
    // Log on Effect's default runtime: when the app runtime failed to build
    // (the database would not open), running anything on it fails again.
    await Effect.runPromise(Effect.logError('Internal error', exit.cause));
    throw new HTTPError('Internal error', { status: 500 });
  }
  const failure = error.value;
  throw new HTTPError(failure.message, {
    status: STATUS[failure._tag],
    data: 'errors' in failure ? { errors: failure.errors } : undefined,
  });
}

/** Parses `value` with `schema`, or fails with a 400 naming what is wrong. */
const parseWith = <S extends z.ZodType>(schema: S, value: unknown) => {
  const result = schema.safeParse(value);
  return result.success
    ? Effect.succeed(result.data)
    : Effect.fail(
        new InvalidRequest({ message: z.prettifyError(result.error) }),
      );
};

/** The JSON request body, parsed with `schema`. */
export const readBody = <S extends z.ZodType>(event: H3Event, schema: S) =>
  Effect.tryPromise({
    try: () => event.req.json() as Promise<unknown>,
    catch: () => new InvalidRequest({ message: 'Body is not valid JSON' }),
  }).pipe(Effect.flatMap((body) => parseWith(schema, body)));

/** The signed-in profile's id from the `x-profile-id` header. */
export const profileIdOf = (event: H3Event) => {
  const id = event.req.headers.get('x-profile-id');
  return id
    ? Effect.succeed(id)
    : Effect.fail(
        new InvalidRequest({ message: 'Missing x-profile-id header' }),
      );
};
