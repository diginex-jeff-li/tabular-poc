# Invite: paste, fix and send

A person pastes rows from a spreadsheet into the bulk invite grid. Every row gets a Status, invalid cells turn red and are listed in the error drawer, and `Send invites` posts the rows only when every row is ready. The server checks them again and stores them as pending invitations (no email is sent). The draft survives a page reload; a restored row whose email now has a pending invitation is `Not ready`.

## Sub-features

- `paste-rows` adds pasted rows with a header line matched to the template columns.
- `row-checks` marks invalid emails and existing accounts `Not ready` with a message.
- `fix-row` edits a cell in place and re-checks the row.
- `delete-row` removes selected rows.
- `send-gate` refuses to send while any row fails, and stores the rows as pending invitations when all pass; sent rows leave the draft.
- `draft-restore` brings unsent rows back after a reload; a repeat paste of sent emails reads `Not ready` with the pending-invitation message.

## How to get to it (user POV)

- Open `Invite Users` in the top navigation (`/invite-users`).
- Click the grid (or its "Paste your Excel data here" prompt) and press Ctrl+V.

## Driving it with omp browser

Preconditions:

- Tab on `URL + '/invite-users'` with `[role=status]` reading `0 rows`.

- **Paste rows.** Paste this TSV with the paste recipe in `SKILL.md`: `Email\tFirst Name\tLast Name\tRole\tGroups\nana.silva@acme.com\tAna\tSilva\tViewer\tApparel\nbad-email\tBo\tLee\tViewer\t\njane.doe@acme.com\tJane\tDoe\tResponder\t`. Status reads `3 rows 3 changes 2 errors`, and a notice reads `Added 3 rows from the paste.`
- **Row checks.** Read `[role=gridcell][data-col-id="status"]` texts: `Ready`, `Not ready`, `Not ready`. `await tab.text('[aria-label="Validation errors"]')` lists `Row 2: email Invalid email address` and `Row 3: email jane.doe@acme.com already has an account`.
- **Send blocked.** `await tab.click('role/button[name="Send invites"]')`. Status still reads `3 rows 3 changes 2 errors` and no `Stored` badge appears.
- **Fix a row.** In `tab.run`, click the email cell whose text is `bad-email`, then `page.keyboard.type('bo.lee@acme.com')` and `page.keyboard.press('Enter')`. Error count drops to `1 error`.
- **Delete a row.** In `tab.run`, find `xpath///tr[.//*[@data-col-id="email" and normalize-space()="jane.doe@acme.com"]]`, click its `[aria-label="Select row"]`, then `await tab.click('role/button[name="Delete"]')`. Status reads `2 rows 2 changes`. Both statuses read `Ready`.
- **Send.** `await tab.click('role/button[name="Send invites"]')` then `await tab.waitForText('Stored 2 invitations')`. Status reads `0 rows Stored 2 invitations — no email sent`: the sent rows have left the draft.
- **Stored on the server.** `sqlite3 /tmp/verify-sc-grid/<RUN_ID>/data/sc-grid.sqlite "select email, status, invitedById from Invitation"` lists `ana.silva@acme.com|PENDING|admin@acme.com` and `bo.lee@acme.com|PENDING|admin@acme.com`.
- **Draft restore.** `await tab.reload()` and wait for `Bulk invite users`. Status reads `0 rows`: nothing unsent is left, and `Undo` (Ctrl+Z) brings nothing back.
- **Repeat paste.** Paste the same two rows (`Email\tFirst Name\tLast Name\tRole\tGroups\nana.silva@acme.com\tAna\tSilva\tViewer\tApparel\nbo.lee@acme.com\tBo\tLee\tViewer\t`). Once the lookup answers, both read `Not ready` with `<email> already has a pending invitation`, and `Send invites` stores nothing.
- **Proof.** Save `after.aria.txt` and `after.png` after the send, again after the reload (`after-reload.*`), and after the repeat paste (`after-repeat.*`).

## Gotchas

- A paste right after `Clear All` can be dropped. The closing dialog returns focus to the `Clear` button after your click on the grid. Wait about 500 ms after `Clear All`, and check `document.activeElement` is the grid root (a `DIV` with `tabindex=0`) before Ctrl+V.
- Without `overridePermissions` the clipboard write throws, and without `commands: ['Paste']` Ctrl+V does nothing in headless Chromium.
- `[role=row]` matches nothing for body rows. Rows are plain `tr`; scope row lookups with `//tr[...]`.
- The server keeps what a send stored for the whole run (the run's database). Send each email once per run, or expect it to read `already has a pending invitation` the next time.
