# Compliance library: edit and save

The compliance library page lists ten seeded compliance issues in the same grid. A person edits cells, the toolbar counts changes, and `Save` writes them to the page's in-memory backend. Saved values survive moving between pages and reset on a full reload.

## Sub-features

- `edit-cell` changes a value in place and counts it as a change.
- `save` writes the changes and reports `Saved N`.
- `persist-nav` keeps saved values across a route change.

## How to get to it (user POV)

- Open `Compliance Library` in the top navigation (`/`).

## Driving it with omp browser

Preconditions:

- Tab on `URL + '/'` with `[role=status]` reading `10 rows`.
- A row whose Issue reads `Illegal wastewater discharge`.

- **Edit.** In `tab.run`, click `xpath///*[@role="gridcell" and @data-col-id="issue" and normalize-space()="Illegal wastewater discharge"]`, `page.keyboard.type('Illegal wastewater discharge (verified)')`, `page.keyboard.press('Enter')`. Status reads `10 rows 1 change`.
- **Save.** `await tab.click('role/button[name="Save"]')`. Status reads `10 rows Saved 1`.
- **Persist across navigation.** `await tab.click('role/link[name="Invite Users"]')`, wait for `Bulk invite users`, then `await tab.click('role/link[name="Compliance Library"]')`. The Issue cell reads `Illegal wastewater discharge (verified)`.
- **Proof.** `after.aria.txt` and `after.png` after returning to the page.

## Gotchas

- The backend is in memory. A full reload re-seeds the ten rows, so a reload is not a second view of a saved value. Use route navigation.
- Column ids: `categoryCode`, `complianceCategory`, `topic`, `riskLevel`, `issue`, `closureTiming`, `evidenceExpectation`, `bestPractice`. Columns past `issue` sit off screen at 1365 px wide.
