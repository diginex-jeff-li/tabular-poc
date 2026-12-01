import {
  DevProfilesResponseSchema,
  InviteOptionsResponseSchema,
  ProfileLookupResponseSchema,
  SendInvitationsRefusedSchema,
  SendInvitationsResponseSchema,
} from 'contracts';
import type {
  DevProfile,
  InvitationRowError,
  InviteDraftRow,
  InviteVocabulary,
  TakenEmail,
} from 'contracts';

/** A request the server answered with an error status. */
export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(`${status} ${message}`);
  }
}

/** The response body as JSON; a failed request throws with the server's message. */
async function json(response: Response): Promise<unknown> {
  const body: unknown = await response.json().catch((): null => null);
  if (!response.ok) {
    throw new RequestError(
      response.status,
      body && typeof body === 'object' && 'message' in body
        ? String(body.message)
        : response.statusText,
    );
  }
  return body;
}

/** The profiles the "Signed in as" switcher offers (prototype stand-in for login). */
export async function fetchDevProfiles(): Promise<Array<DevProfile>> {
  const response = await fetch('/api/dev/profiles');
  return DevProfilesResponseSchema.parse(await json(response));
}

/** The roles and groups this profile knows and may assign; 404 for an unknown profile. */
export async function fetchInviteOptions(
  profileId: string,
): Promise<InviteVocabulary> {
  const response = await fetch('/api/me/invite-options', {
    headers: { 'x-profile-id': profileId },
  });
  return InviteOptionsResponseSchema.parse(await json(response));
}

/** Which of these emails (at most 2,000) already have an account or an invitation. */
export async function lookupTaken(
  profileId: string,
  emails: Array<string>,
): Promise<Array<TakenEmail>> {
  const response = await fetch('/api/profiles/lookup', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-profile-id': profileId },
    body: JSON.stringify({ emails }),
  });
  return ProfileLookupResponseSchema.parse(await json(response));
}

/** What the server did with a batch: stored every row, or refused it with every row's error. */
export type SendOutcome =
  | { stored: number }
  | { errors: Array<InvitationRowError> };

/**
 * Posts one batch as this profile. The server checks it again and stores all
 * of it or none; a refusal (422) answers the row errors. Any other failure
 * throws.
 */
export async function sendInvitations(
  profileId: string,
  rows: Array<InviteDraftRow>,
): Promise<SendOutcome> {
  const response = await fetch('/api/invitations', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-profile-id': profileId },
    body: JSON.stringify({ rows }),
  });
  if (response.status === 422) {
    const refused = SendInvitationsRefusedSchema.parse(await response.json());
    return { errors: refused.data.errors };
  }
  return SendInvitationsResponseSchema.parse(await json(response));
}
