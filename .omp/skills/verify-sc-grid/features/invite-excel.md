# Invite: Excel template, export and import

A person downloads an Excel template, or exports the current draft as `.xlsx`, fills it in Excel, and imports it back. Imported rows go through the same checks as pasted ones, and a notice names the file and the error count.

## Sub-features

- `template` downloads `invite-users-template.xlsx` with the template's columns.
- `export` downloads the current draft as `invite-users.xlsx`.
- `import` reads a `.xlsx` into the draft and reports `Added N rows from <file>; M errors to fix.`

## How to get to it (user POV)

- On `/invite-users`, the toolbar buttons `Download template`, `Download as Excel` and `Import .xlsx`.

## Driving it with omp browser

Preconditions:

- Tab on `URL + '/invite-users'` with rows already in the draft (run `paste-rows` from [invite-paste-send](./invite-paste-send.md) with three valid rows, or the agent `add_rows` call only if this run is not proving paste).

- **Template.** `await tab.run(async ({ tab }) => { const d = tab.waitForDownload(); await tab.click('role/button[name="Download template"]'); return await d; })`. Returns `suggestedFilename: "invite-users-template.xlsx"` and a non-zero `bytes`.
- **Export.** Same call with `Download as Excel`. Returns `suggestedFilename: "invite-users.xlsx"`. Copy `path` into `$EVIDENCE/invite-excel/`.
- **Clear.** `Clear`, then `Clear All`. Status reads `0 rows`.
- **Import.** `await tab.uploadFile('[data-testid="invite-import"]', '<exported path>')`. Status reads `N rows N changes`, the email cells match the exported draft, and the notice reads `Added N rows from invite-users.xlsx; 0 errors to fix.`
- **Proof.** The exported file in `$EVIDENCE/invite-excel/`, plus `after.aria.txt` and `after.png` after the import.

## Gotchas

- `Import .xlsx` opens a native file dialog that headless Chromium cannot answer. Upload to `[data-testid="invite-import"]` directly.
- Downloads land in an omp temp folder that is not kept. Copy any file you cite into `$EVIDENCE`.
- An imported file whose headers don't match goes to the column mapping panel instead of the draft. See [invite-column-mapping](./invite-column-mapping.md).
