// @vitest-environment node
// Its own file: the runtime is a module singleton, and this one must fail to build.
import { Effect } from 'effect';
import { HTTPError } from 'nitro';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { runApi } from './http';
import { runtime } from './runtime';

beforeAll(() => {
  // A directory under a file can't be created, so opening the database fails.
  process.env.SC_GRID_DATA_DIR = '/dev/null/sc-grid';
});

afterAll(async () => {
  await runtime.dispose();
});

describe('runApi when the database cannot open', () => {
  it('answers a generic 500 and never the startup error', async () => {
    const error = await runApi(Effect.succeed('unreachable')).catch(
      (error_: unknown) => error_,
    );

    expect(HTTPError.isError(error)).toBe(true);
    expect((error as HTTPError).status).toBe(500);
    expect((error as HTTPError).message).toBe('Internal error');
  });
});
