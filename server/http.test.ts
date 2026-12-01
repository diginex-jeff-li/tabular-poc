// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Effect } from 'effect';
import { MigrationError } from 'effect/sql/Migrator';
import { SqlError, UnknownError } from 'effect/sql/SqlError';
import { HTTPError } from 'nitro';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { InvalidRequest, UnknownProfile } from './errors';
import { runApi } from './http';
import { runtime } from './runtime';
import type { ApiError } from './errors';

const dataDir = mkdtempSync(path.join(tmpdir(), 'sc-grid-http-'));

beforeAll(() => {
  process.env.SC_GRID_DATA_DIR = dataDir;
});

afterAll(async () => {
  await runtime.dispose();
  rmSync(dataDir, { recursive: true, force: true });
});

const statusOf = (failure: ApiError) =>
  runApi(Effect.fail(failure)).catch((error: unknown) =>
    HTTPError.isError(error) ? error.status : error,
  );

describe('runApi', () => {
  it('answers with the Effect value', async () => {
    expect(await runApi(Effect.succeed({ ok: true }))).toEqual({ ok: true });
  });

  it('maps each tagged error to its status', async () => {
    const statuses = {
      InvalidRequest: await statusOf(new InvalidRequest({ message: 'bad' })),
      MigrationError: await statusOf(
        new MigrationError({ kind: 'Failed', message: 'migration failed' }),
      ),
      SqlError: await statusOf(
        new SqlError({ reason: new UnknownError({ cause: 'disk full' }) }),
      ),
      UnknownProfile: await statusOf(
        new UnknownProfile({ message: 'No profile x' }),
      ),
    } satisfies Record<ApiError['_tag'], unknown>;

    expect(statuses).toEqual({
      InvalidRequest: 400,
      MigrationError: 500,
      SqlError: 500,
      UnknownProfile: 404,
    });
  });

  it('answers a 500 with a generic message and no database text', async () => {
    const error = await runApi(
      Effect.fail(
        new SqlError({
          reason: new UnknownError({ cause: 'no such table: Secret' }),
        }),
      ),
    ).catch((error_: unknown) => error_);

    expect(HTTPError.isError(error) && error.status).toBe(500);
    expect(HTTPError.isError(error) && error.message).toBe('Internal error');
    expect(JSON.stringify(error)).not.toContain('Secret');
  });

  it('keeps a 4xx message', async () => {
    const error = await runApi(
      Effect.fail(new UnknownProfile({ message: 'No profile x' })),
    ).catch((error_: unknown) => error_);

    expect(HTTPError.isError(error) && error.message).toBe('No profile x');
  });
});
