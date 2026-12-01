import type { MigrationError } from 'effect/sql/Migrator';
import type { SqlError } from 'effect/sql/SqlError';

/** Every typed failure a route may end in. `runApi` maps each tag to a status. */
export type ApiError = MigrationError | SqlError;
