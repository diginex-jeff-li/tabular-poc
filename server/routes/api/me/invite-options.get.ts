import { InviteOptionsResponseSchema } from 'contracts';
import { Effect } from 'effect';
import { defineHandler } from 'nitro';
import { profileIdOf, runApi } from '../../../http';
import { Scope } from '../../../services/Scope';

export default defineHandler((event) =>
  runApi(
    Effect.gen(function* () {
      const scope = yield* Scope;
      const vocabulary = yield* scope.vocabularyFor(yield* profileIdOf(event));
      return InviteOptionsResponseSchema.parse(vocabulary);
    }),
  ),
);
