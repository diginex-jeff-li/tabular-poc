# Invite: paste, fix and send

A person pastes rows from a spreadsheet into the bulk invite grid. Every row gets a Status, invalid cells turn red and are listed in the error drawer, and `Send invites` only reports a send when every row is ready. The draft survives a page reload as unsent.

## Sub-features

- `paste-rows` adds pasted rows with a header line matched to the template columns.
- `row-checks` marks invalid emails and existing accounts `Not ready` with a message.
- `fix-row` edits a cell in place and re-checks the row.
- `delete-row` removes selected rows.
- `send-gate` refuses to send while any row fails, and reports a simulated send when all pass.
- `draft-restore` brings the draft back after a reload, still unsent.

## How to get to it (user POV)

- Open `Invite Users` in the top navigation (`/invite-users`).
- Click the grid (or its "Paste your Excel data here" prompt) and press Ctrl+V.

## Driving it with omp browser

Preconditions:

- Tab on `URL + '/invite-users'` with `[role=status]` reading `0 rows`.

- **Paste rows.** Paste this TSV with the paste recipe in `SKILL.md`: `Email\tFirst Name\tLast Name\tRole\tGroups\nana.silva@acme.com\tAna\tSilva\tViewer\tApparel\nbad-email\tBo\tLee\tViewer\t\njane.doe@acme.com\tJane\tDoe\tResponder\t`. Status reads `3 rows 3 changes 2 errors`, and a notice reads `Added 3 rows from the paste.`
- **Row checks.** Read `[role=gridcell][data-col-id="status"]` texts: `Ready`, `Not ready`, `Not ready`. `await tab.text('[aria-label="Validation errors"]')` lists `Row 2: email Invalid email address` and `Row 3: email jane.doe@acme.com already has an account`.
- **Send blocked.** `await tab.click('role/button[name="Send invites"]')`. Status still reads `3 rows 3 changes 2 errors` and no `Simulated` badge appears.
- **Fix a row.** In `tab.run`, click the email cell whose text is `bad-email`, then `page.keyboard.type('bo.lee@acme.com')` and `page.keyboard.press('Enter')`. Error count drops to `1 error`.
- **Delete a row.** In `tab.run`, find `xpath///tr[.//*[@data-col-id="email" and normalize-space()="jane.doe@acme.com"]]`, click its `[aria-label="Select row"]`, then `await tab.click('role/button[name="Delete"]')`. Status reads `2 rows 2 changes`. Both statuses read `Ready`.
- **Send.** `await tab.click('role/button[name="Send invites"]')` then `await tab.waitForText('Simulated')`. Status reads `2 rows Simulated — no invitations sent (2 valid)`.
- **Draft restore.** `await tab.reload()` and wait for `Bulk invite users`. Status reads `2 rows 2 changes` and the emails are `ana.silva@acme.com`, `bo.lee@acme.com`. A restored draft counts as unsent, so `Send invites` is enabled again.
- **Proof.** Save `after.aria.txt` and `after.png` after the send and again after the reload (`after-reload.*`).

## Gotchas

- A paste right after `Clear All` can be dropped. The closing dialog returns focus to the `Clear` button after your click on the grid. Wait about 500 ms after `Clear All`, and check `document.activeElement` is the grid root (a `DIV` with `tabindex=0`) before Ctrl+V.
- Without `overridePermissions` the clipboard write throws, and without `commands: ['Paste']` Ctrl+V does nothing in headless Chromium.
- `[role=row]` matches nothing for body rows. Rows are plain `tr`; scope row lookups with `//tr[...]`.
- The send is simulated. Nothing leaves the browser, so there is no server-side state to check.
