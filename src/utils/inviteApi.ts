import {
  InviteOptionsResponseSchema,
  ProfileLookupResponseSchema,
} from 'contracts';
import type { InviteVocabulary, TakenEmail } from 'contracts';

/** The response body as JSON; a failed request throws with the server's message. */
async function json(response: Response): Promise<unknown> {
  const body: unknown = await response.json().catch((): null => null);
  if (!response.ok) {
    const message =
      body && typeof body === 'object' && 'message' in body
        ? String(body.message)
        : response.statusText;
    throw new Error(`${response.status} ${message}`);
  }
  return body;
}

/** The roles and groups this profile knows and may assign. */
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
