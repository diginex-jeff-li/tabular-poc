---
name: verify-sc-grid
description: Drive the sc-grid web app (bulk invite grid at /invite-users, compliance library grid at /) in a real headless Chromium and capture proof. Use to prove a UI change works, reproduce a grid bug, or smoke-test a deploy.
---

# Verify sc-grid

sc-grid is a Vue SPA with two grid pages on one TanStack `DataGrid`. A user touches it only through the browser. Every run gets its own dev server on a free port, so its origin (and the invite draft in that origin's localStorage) starts empty.

Feature recipes live in [`features/README.md`](features/README.md). Read it before driving.

## Launch

From the repo root:

```bash
.omp/skills/verify-sc-grid/scripts/control.sh launch
```

It prints three lines. Keep all three for the rest of the run.

```
RUN_ID=20261201-122933-3841690
URL=http://127.0.0.1:38573
EVIDENCE=/abs/path/to/repo/reports/verify-sc-grid/20261201-122933-3841690
```

Launch returns only once doctor passes. The server runs `vp dev` on the working tree, so uncommitted edits are what you drive, the app and the API (`/api/*`) alike. Its log is `/tmp/verify-sc-grid/<RUN_ID>/dev.log`. The API's SQLite database lives in `/tmp/verify-sc-grid/<RUN_ID>/data/` (launch sets `SC_GRID_DATA_DIR`, which reaches Nitro's dev worker), freshly seeded, never the repo's `.data/`.

Then open one omp-managed tab in an eval JS cell and keep using that cell's session. Name the tab after the run: omp's Chromium is shared, and a second run opening the same name would take over this tab.

```js
const RUN_ID = '20261201-122933-3841690'; // from launch
const URL = 'http://127.0.0.1:38573'; // from launch
const EVIDENCE = '/abs/.../reports/verify-sc-grid/<RUN_ID>'; // from launch
const TAB = `verify-sc-grid-${RUN_ID}`;
const tab = await browser.open({ name: TAB, url: URL + '/invite-users', app: 'chromium' });
await tab.waitForText('Bulk invite users', { timeout: 15000 });
```

Ready means the page is usable. The toolbar status (`[role=status]`) reads `0 rows` on `/invite-users` and `10 rows` on `/`. Any other count at the start means the origin is not fresh. Stop and relaunch.

## Doctor

```bash
.omp/skills/verify-sc-grid/scripts/control.sh doctor <RUN_ID>
```

It passes when the server process is alive, the port belongs to that process, `/` serves the app shell, `/src/main.ts` transforms and `GET /api/health` answers `"ok":true`. It changes no app state, though the first health call creates and seeds the run's database. It prints the commit and `+dirty` for uncommitted changes. Run it first whenever anything looks off.

## Drive

Use eval's `browser` namespace on the tab above. These conventions hold on every page.

- **Stable handles.** Toolbar buttons by name: `role/button[name="Add Row"]`, `"Send invites"` (invite) or `"Save"` (compliance), `"Delete"`, `"Export"`, `"Clear"`, then `"Clear All"` in its dialog. Status chips: `[role=status]`. Cells: `[role=gridcell][data-row-id="<id>"][data-col-id="<column>"]`. Row checkbox: `[aria-label="Select row"]` inside the row's `tr`. Error drawer: `[aria-label="Validation errors"]`. Column filters: `[aria-label="Filter <Title>"]`.
- **Read the grid** with `tab.evaluate(() => [...document.querySelectorAll('[role=gridcell][data-col-id="email"]')].map(e => e.textContent))`. Only rendered rows exist in the DOM (the grid virtualizes).
- **Edit a cell** like a spreadsheet. Click the cell, type, press Enter. Typing replaces the value.
- **Paste** with a real Ctrl+V. Headless Chromium needs clipboard permission first:

  ```js
  await tab.run(async ({ page }, tsv) => {
    await page.browserContext().overridePermissions(new URL(page.url()).origin,
      ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']);
    await page.evaluate((t) => navigator.clipboard.writeText(t), tsv);
    await page.click('[role=grid]');
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyV', { commands: ['Paste'] });
    await page.keyboard.up('Control');
  }, { args: ['Email\tFirst Name\tLast Name\tRole\tGroups\nana.silva@acme.com\tAna\tSilva\tViewer\tApparel'] });
  ```

- **Downloads** go through `tab.waitForDownload()`, started in the same `tab.run` as the click: `const d = tab.waitForDownload(); await tab.click('role/button[name="Download template"]'); return await d;`. It returns `{ path, suggestedFilename, bytes }`.
- **Uploads** go to the hidden input: `await tab.uploadFile('[data-testid="invite-import"]', path)`.

## Evidence

Write every artifact under `$EVIDENCE/<feature-id>/`. A proof has:

- the user action (the command you ran, the TSV you pasted, the file you uploaded), written to `$EVIDENCE/<feature-id>/steps.md`;
- the resulting state: `await write(EVIDENCE + '/<feature-id>/after.aria.txt', String(await tab.ariaSnapshot()))` and a screenshot via `await tab.run(async ({ page }, p) => { await page.screenshot({ path: p }); }, { args: [EVIDENCE + '/<feature-id>/after.png'] })`;
- a second, independent view of any stored change: a reload for the invite draft, a route change and return for the compliance library, a re-import of a downloaded file.

Drive the real user path. `window.scInvite` is a real entry point only for the agent-tools feature. Using it to set up rows for another feature verifies nothing about that feature's UI.

"Send invites" posts the rows to the run's API, which checks them again and stores them as pending invitations, all or none. No email is sent. The proof is the badge `Stored N invitations — no email sent` plus the row statuses and the `Invitation` rows in the run's database, never an email.

## Cleanup

```js
await browser.close({ name: TAB });
```

```bash
.omp/skills/verify-sc-grid/scripts/control.sh stop <RUN_ID>
```

`stop` kills only the process group this run launched and deletes `/tmp/verify-sc-grid/<RUN_ID>/`, the run's database with it. Evidence in `reports/verify-sc-grid/<RUN_ID>/` stays (`reports/` is gitignored). Downloads land in omp's temp download folder; copy any you cite into `$EVIDENCE` before cleanup.

## Isolation

Runs never share state. Each launch takes a new free port, which is a new browser origin with empty localStorage, its own database under its run state, and its own tab name `verify-sc-grid-<RUN_ID>`. The compliance library is in memory per page load. Two runs can drive side by side. Drive only an instance and tab your own `launch` printed.

## Deployed instance

`https://sc-grid.dev.dgnx.org` serves the last deployed build: the Nitro server from `/opt/sc-grid/app` in a Node container, with its SQLite database on the `sc-grid-data` volume (AGENTS.md, Deploy). Doctor for it is `curl -fsS https://sc-grid.dev.dgnx.org/api/health` (all migration ids listed). To smoke-test a deploy, check that every file in the local `.output/public/` matches the live site byte for byte, then drive the same recipes against that URL. Its database persists across runs: an email sent there stays a pending invitation, so use fresh emails each run. The invite draft lives in the browser's localStorage for that origin and persists across runs in omp's shared Chromium. Start by confirming `0 rows`, or clear the draft through the page's `Clear` button.

## Maintenance

When a feature changes or a recipe fails on a working app, update `features/` with the **maintain-verification-skill** skill.
