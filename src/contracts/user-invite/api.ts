import { z } from 'zod';
import { InviteVocabularySchema } from './schemas/index.js';

/** `GET /api/me/invite-options`: the signed-in profile's vocabulary. */
export const InviteOptionsResponseSchema = InviteVocabularySchema;

/** `POST /api/profiles/lookup`: which of these emails (at most 2,000) are taken. */
export const ProfileLookupRequestSchema = z.object({
  emails: z.array(z.string()).max(2000),
});

/** One entry per taken email: an account (`member`) or a pending invitation. */
export const ProfileLookupResponseSchema = z.array(
  z.object({ email: z.string(), reason: z.enum(['member', 'pending']) }),
);
export type TakenEmail = z.infer<typeof ProfileLookupResponseSchema>[number];

/** `GET /api/dev/profiles`: prototype-only stand-in for login. */
export const DevProfilesResponseSchema = z.array(
  z.object({ id: z.string(), label: z.string() }),
);
export type DevProfile = z.infer<typeof DevProfilesResponseSchema>[number];
