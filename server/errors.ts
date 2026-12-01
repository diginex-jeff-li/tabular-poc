import { Data } from 'effect';
import type { MigrationError } from 'effect/sql/Migrator';
import type { SqlError } from 'effect/sql/SqlError';

/** The `x-profile-id` names no profile. */
export class UnknownProfile extends Data.TaggedError('UnknownProfile')<{
  readonly message: string;
}> {}

/** A request the contract rejects: missing header, bad JSON, bad body. */
export class InvalidRequest extends Data.TaggedError('InvalidRequest')<{
  readonly message: string;
}> {}

/** Every typed failure a route may end in. `runApi` maps each tag to a status. */
export type ApiError =
  | InvalidRequest
  | MigrationError
  | SqlError
  | UnknownProfile;
