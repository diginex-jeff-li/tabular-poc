import { Effect } from 'effect';
import { SqlClient } from 'effect/sql/SqlClient';
import { defineHandler } from 'nitro';
import { runApi } from '../../http';

export default defineHandler(() =>
  runApi(
    Effect.gen(function* () {
      const sql = yield* SqlClient;
      const migrations = yield* sql<{ id: number; name: string }>`
        SELECT migration_id AS id, name FROM effect_sql_migrations
        ORDER BY migration_id`;
      return { ok: true, migrations };
    }),
  ),
);
