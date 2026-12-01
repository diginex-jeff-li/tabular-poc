import {
  ProfileLookupRequestSchema,
  ProfileLookupResponseSchema,
} from 'contracts';
import { Effect } from 'effect';
import { defineHandler } from 'nitro';
import { readBody, runApi } from '../../../http';
import { Accounts } from '../../../services/Accounts';

export default defineHandler((event) =>
  runApi(
    Effect.gen(function* () {
      const { emails } = yield* readBody(event, ProfileLookupRequestSchema);
      const accounts = yield* Accounts;
      return ProfileLookupResponseSchema.parse(yield* accounts.taken(emails));
    }),
  ),
);
