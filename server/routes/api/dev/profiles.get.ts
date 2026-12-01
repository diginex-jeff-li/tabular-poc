import { DevProfilesResponseSchema } from 'contracts';
import { Effect } from 'effect';
import { defineHandler } from 'nitro';
import { runApi } from '../../../http';
import { Scope } from '../../../services/Scope';

// Prototype-only stand-in for login: the real product has no such route.
export default defineHandler(() =>
  runApi(
    Effect.gen(function* () {
      const scope = yield* Scope;
      return DevProfilesResponseSchema.parse(yield* scope.inviters());
    }),
  ),
);
