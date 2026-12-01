import { z } from 'zod';
import {
  InviteDraftRowSchema,
  InviteVocabularySchema,
} from './schemas/index.js';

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

/**
 * `POST /api/invitations` with `x-profile-id`: one batch of draft rows (at
 * least one, at most 2,000). The server checks every row again as that
 * profile and stores all of them or none.
 */
export const SendInvitationsRequestSchema = z.object({
  rows: z.array(InviteDraftRowSchema).min(1).max(2000),
});
export type InviteDraftRow = z.infer<typeof InviteDraftRowSchema>;

/** 200: every row is stored as a pending invitation. No email is sent. */
export const SendInvitationsResponseSchema = z.object({
  stored: z.number().int().nonnegative(),
});

/** One row's problem, worded as the grid's ready-row check words it. */
const InvitationRowErrorSchema = z.object({
  rowId: z.string(),
  field: z.string(),
  message: z.string(),
});
export type InvitationRowError = z.infer<typeof InvitationRowErrorSchema>;

/**
 * 422: the re-check refused the batch and nothing was stored. The body is
 * the error JSON every route answers (`status`, `message`), with every
 * row's error under `data.errors`.
 */
export const SendInvitationsRefusedSchema = z.object({
  status: z.literal(422),
  message: z.string(),
  data: z.object({ errors: z.array(InvitationRowErrorSchema) }),
});
