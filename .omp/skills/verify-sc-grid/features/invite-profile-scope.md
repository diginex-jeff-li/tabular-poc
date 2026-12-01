# Invite: signed in as (profile scope)

The "Signed in as" select above the invite grid stands in for login. It lists the three seeded profiles, and what a person may assign follows the one picked: the Role and Groups dropdowns, the `get_invite_form` agent tool and the row checks. Switching never changes a row. A role or group the new profile may not assign makes its row `Not ready` with `You can't assign <name>`, and switching back makes it `Ready` again. A profile with no group choice (`ops@acme.com`) has no Groups column at all, so any row with groups is `Not ready`. The pick survives a reload (localStorage `sc.invite-users.profile`); an id the server does not know falls back to `admin@acme.com`.

## Sub-features

- `scope-recheck` switching re-checks every row and changes none.
- `scope-choices` the Role and Groups dropdowns and `get_invite_form` offer only what the profile may assign.
- `scope-reload` the pick survives a reload.
- `scope-no-groups` as `ops@acme.com` the Groups column, its "Columns" menu entry and any Groups filter are gone; a paste without headers still keeps its fifth cell as groups.

| Profile | Roles | Groups |
|---|---|---|
| `admin@acme.com` (default) | all five | all four |
| `vn.lead@acme.com` | Assessment Manager, Responder, Viewer | Apparel, Vietnam Suppliers |
| `ops@acme.com` | Responder, Viewer | none, no Groups column |

## How to get to it (user POV)

- Open `Invite Users` (`/invite-users`). The select reads `Signed in as admin@acme.com · …` at the top right, above the notices.
- Pick another profile in it.

## Driving it with omp browser

Preconditions:

- Tab on `URL + '/invite-users'` with `[role=status]` reading `0 rows`, and `[data-testid=profile-switcher]` reading `admin@acme.com`.
- A helper that reads each rendered row, and `"(none)"` for a column that is not shown:

  ```js
  const state = () => tab.evaluate(() => {
    const get = (id, col) => document.querySelector(`[role=gridcell][data-row-id="${id}"][data-col-id="${col}"]`)?.textContent ?? '(none)';
    return {
      chip: document.querySelector('[role=status]').textContent.replace(/\s+/g, ' '),
      switcher: document.querySelector('[data-testid=profile-switcher]').value,
      headers: [...document.querySelectorAll('[data-header-id]')].map((h) => h.dataset.headerId),
      rows: [...document.querySelectorAll('[role=gridcell][data-col-id="email"]')].map((c) => c.dataset.rowId)
        .map((id) => ({ email: get(id, 'email'), groups: get(id, 'groups'), status: get(id, 'status') })),
    };
  });
  ```

Steps:

- **Paste as admin.** Paste with the recipe in `SKILL.md`: `Email\tFirst Name\tLast Name\tRole\tGroups\nana.silva@acme.com\tAna\tSilva\tResponder\tElectronics\nbo.lee@acme.com\tBo\tLee\tViewer\tApparel`. Both rows read `Ready`, the chip `2 rows 2 changes`.
- **Switch to vn.lead.** `await tab.select('[data-testid=profile-switcher]', 'vn.lead@acme.com')`. The ana row reads `Not ready` and its Groups cell still `Electronics`; the bo row reads `Ready`; the chip gains `1 error`. `await tab.evaluate(() => window.scInvite.call('validate'))` has one error, `You can't assign Electronics`.
- **Agent form.** `await tab.evaluate(async () => { const f = await window.scInvite.call('get_invite_form'); return [f.roles, f.groups]; })` returns `Assessment Manager, Responder, Viewer` and `Apparel, Vietnam Suppliers`.
- **Dropdowns.** Close the error drawer (`aside[aria-label="Validation errors"] [aria-label="Hide errors"]`). Double-click bo's Role cell: `[role=option]` reads `Assessment Manager, Responder, Viewer`. Escape. Double-click bo's Groups cell: `Apparel, Vietnam Suppliers`. Escape.
- **Reload.** `await tab.reload()`. The switcher still reads `vn.lead@acme.com`, `localStorage['sc.invite-users.profile']` is `vn.lead@acme.com`, and the statuses are as before.
- **No group choice.** Switch to `admin@acme.com`, `await tab.fill('[aria-label="Filter Groups"]', 'Elec')` (one row shows), then switch to `ops@acme.com`. `state().headers` has no `groups`; the "Columns" menu (`role/button[name="Columns"]`, then `[role=menuitemcheckbox]`) reads `Status, Email, First Name, Last Name, Role`; both rows show and read `Not ready` (`You can't assign Electronics`, `You can't assign Apparel`). `get_invite_form` returns roles `Responder, Viewer` and groups `[]`. Switch back to admin: Groups returns, its filter is empty, both rows show and read `Ready`.
- **Paste without headers as ops.** `Clear` → `Clear All`, switch to `ops@acme.com`, paste `x.lee@acme.com\tXi\tLee\tViewer\tApparel`. `window.scInvite.call('read_rows')` gives the row `groups: "Apparel"`, `Not ready`. Switch to admin: its Groups cell reads `Apparel`, its status `Ready`.
- **Proof.** Save `after-switch.aria.txt` and `.png` after the dropdowns, `after-reload.aria.txt`, and `ops.aria.txt` and `.png` as ops. Leave the switcher on `admin@acme.com` and the draft at `0 rows`.

## Gotchas

- The pick lives in the origin's localStorage. On a fresh run's origin it starts as `admin@acme.com`; on the deployed origin it may be whatever the last person picked.
- A paste lands over the selected cell when a cell is selected. To append rows, paste into an empty grid or with nothing selected.
- The error drawer covers the Role and Groups columns at the default 1365 px width; close it before double-clicking those cells. The drawer may list a groups error as ops even though the column is not shown.
- Whether an email is taken does not depend on who asks, so a switch asks the server nothing about emails; only the roles and groups are fetched again.
