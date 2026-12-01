import { Cause, Exit, Option } from 'effect';
import { HTTPError } from 'nitro';
import { runtime } from './runtime';
import type { ApiError } from './errors';
import type { Effect } from 'effect';
import type { SqlClient } from 'effect/sql/SqlClient';

// A tag missing here fails typecheck, so every ApiError has a status.
const STATUS: { [K in ApiError['_tag']]: number } = {
  MigrationError: 500,
  SqlError: 500,
};

/** Runs a route's Effect; a typed failure becomes an `HTTPError` with its status. */
export async function runApi<A>(
  effect: Effect.Effect<A, ApiError, SqlClient>,
): Promise<A> {
  const exit = await runtime.runPromiseExit(effect);
  if (Exit.isSuccess(exit)) {
    return exit.value;
  }
  const error = Cause.findErrorOption(exit.cause);
  if (Option.isNone(error)) {
    throw Cause.squash(exit.cause);
  }
  throw new HTTPError(error.value.message, {
    status: STATUS[error.value._tag],
    cause: error.value,
  });
}
