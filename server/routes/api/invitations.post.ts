import {
  SendInvitationsRequestSchema,
  SendInvitationsResponseSchema,
} from 'contracts';
import { Effect } from 'effect';
import { defineHandler } from 'nitro';
import { profileIdOf, readBody, runApi } from '../../http';
import { Invitations } from '../../services/Invitations';

// 422 with every row's error when the re-check refuses the batch (contracts:
// SendInvitationsRefusedSchema).
export default defineHandler((event) =>
  runApi(
    Effect.gen(function* () {
      const profileId = yield* profileIdOf(event);
      const { rows } = yield* readBody(event, SendInvitationsRequestSchema);
      const invitations = yield* Invitations;
      return SendInvitationsResponseSchema.parse(
        yield* invitations.send(profileId, rows),
      );
    }),
  ),
);
