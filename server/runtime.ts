import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { SqliteClient, SqliteMigrator } from '@effect/sql-sqlite-node';
import { Effect, Layer, ManagedRuntime } from 'effect';
import { migrations } from './migrations';

/** The SQLite database at `filename`, migrated and seeded. Tests pass `:memory:`. */
export const databaseLayer = (filename: string) =>
  SqliteMigrator.layer({ loader: migrations }).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename })),
  );

// Read when the runtime first builds, not at import, so a test can set it first.
const dataFile = Effect.sync(() => {
  const dir = process.env.SC_GRID_DATA_DIR ?? '.data';
  mkdirSync(dir, { recursive: true });
  return path.join(dir, 'sc-grid.sqlite');
});

export const runtime = ManagedRuntime.make(
  Layer.unwrap(Effect.map(dataFile, databaseLayer)),
);
