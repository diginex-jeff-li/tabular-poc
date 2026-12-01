# Invite: agent tools

The bulk invite page exposes eight tools so an AI agent can fill the draft: through WebMCP when the browser has `document.modelContext`, and through the `window.scInvite` bridge otherwise. Agent adds, edits and deletes show up in the grid at once. Only a person can send.

## Sub-features

- `banner` states whether WebMCP is available and how many tools registered.
- `bridge` lists the tools on `window.scInvite.tools` and runs them with `window.scInvite.call(name, args)`.
- `add-rows` appends rows and returns their ids and errors.
- `read-rows` returns every row with its status and the current errors.

## How to get to it (user POV)

- An agent on `/invite-users`. A WebMCP-capable browser discovers the tools; an agent that runs page scripts uses `window.scInvite`.

## Driving it with omp browser

Preconditions:

- Tab on `URL + '/invite-users'` with `0 rows`.

- **Banner.** `String(await tab.ariaSnapshot())` contains `WebMCP: 8 agent tools registered on this page` in omp's Chromium. A browser without `document.modelContext` shows `WebMCP not available in this browser — agent tools only via window.scInvite` instead.
- **Tool list.** `await tab.evaluate(() => window.scInvite.tools.map(t => t.name))` returns `get_invite_form`, `read_rows`, `add_rows`, `update_rows`, `delete_rows`, `validate`, `read_pasted_table`, `propose_column_mapping`.
- **Add rows.** `await tab.evaluate(() => window.scInvite.call('add_rows', { rows: [{ email: 'carl.ng@acme.com Carl Ng Viewer' }] }))` returns one id in `added` and `totalErrors: 0`. The grid shows `1 rows 1 change` and the row reads `Ready` with the line split into email, names and role.
- **Read rows.** `await tab.evaluate(() => window.scInvite.call('read_rows'))` returns the same row with `status: "Ready"`.
- **Proof.** The tool call results in `steps.md`, then `after.aria.txt` and `after.png` showing the row in the grid.

## Gotchas

- There is no send or confirm tool. An `Agent proposed` row needs a person's Confirm or edit before `Send invites` counts it.
- The bridge is the real agent path only for this feature. Seeding rows through it for another feature skips that feature's UI.
