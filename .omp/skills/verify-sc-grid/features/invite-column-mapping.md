# Invite: column mapping

When a pasted or imported table has a header the template recognizes but other columns it cannot match, the table is held outside the draft. A panel shows each of the person's columns with a sample value and a `Template column` choice. Nothing enters the draft until the person applies the mapping.

## Sub-features

- `hold` keeps a partly matching table out of the draft and shows the mapping panel.
- `apply` maps the columns and adds the rows to the draft.
- `discard` drops the held table.

## How to get to it (user POV)

- Paste (or import) a table whose header line has at least one known header (`Email`, `Work email`, `Given name`, `Surname`, `Role`, `Groups` and their aliases) next to unknown ones.
- A header line that matches nothing is not held. It is read by position as data.

## Driving it with omp browser

Preconditions:

- Tab on `URL + '/invite-users'` with `0 rows` and `Auto-match headers` checked (the default).

- **Hold.** Paste `Work email\tGiven\tFamily\tAccess\nmia.wong@acme.com\tMia\tWong\tViewer` with the paste recipe. Status stays `0 rows`. The notice reads `The paste needs a column mapping before it enters the draft.` The panel reads `4 columns × 1 row`. `[aria-label="Template column for Work email"]` has `Email` selected. The other three show `Ignore`.
- **Map.** `await tab.select('[aria-label="Template column for Given"]', 'firstName')`, then `Family` → `lastName` and `Access` → `role`. Option values are `email`, `firstName`, `lastName`, `role`, `groups` and the empty string for `Ignore`.
- **Apply.** `await tab.click('role/button[name="Apply mapping"]')`. Status reads `1 rows 1 change`. The row reads `Ready`, `mia.wong@acme.com`, `Mia`, `Wong`, `Viewer`. No `[aria-label^="Template column for"]` remains.
- **Discard.** Paste the same TSV again into a cleared draft, then `await tab.click('role/button[name="Discard"]')`. The panel closes and status stays `0 rows`.
- **Proof.** `held.aria.txt` with the panel open, then `after.aria.txt` and `after.png` after apply.

## Gotchas

- Unchecking `Auto-match headers` holds every pasted table with a header, even a fully matching one.
- The held table is not saved. A reload drops it, by design.
