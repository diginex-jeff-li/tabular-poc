import { Data } from 'effect';
import type { InvitationRowError } from 'contracts';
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

/** The send re-check failed: every row's error; nothing was stored. */
export class InvitationsRefused extends Data.TaggedError('InvitationsRefused')<{
  readonly message: string;
  readonly errors: ReadonlyArray<InvitationRowError>;
}> {}

/** Every typed failure a route may end in. `runApi` maps each tag to a status. */
export type ApiError =
  | InvalidRequest
  | InvitationsRefused
  | MigrationError
  | SqlError
  | UnknownProfile;
