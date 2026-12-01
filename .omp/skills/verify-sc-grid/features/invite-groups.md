# Invite: groups dropdown

A person picks a row's groups from a dropdown instead of typing them. Double-click (or Enter on) a Groups cell and a menu lists the groups the inviter may assign, with the cell's current groups checked. Picks keep the menu open; closing it (Escape, or a click elsewhere) writes the picks joined with `; `, or nothing when they are unchanged. Paste, fill, Delete and agent writes still put any text in the cell, and the row check judges it. A role that administers groups (`Account Admin`, SC15-766) can't be in one: its row gets no menu, an empty cell reads a muted `—`, and a row of that role with groups is `Not ready`.

## Sub-features

- `groups-mouse` picks groups with clicks and closes with Escape.
- `groups-keyboard` opens with Enter, picks with arrows and Enter, closes with Escape.
- `groups-stray` keeps a group the list doesn't offer (pasted text): it is listed last, checked, and closing unchanged writes nothing.
- `groups-filter` the Groups header filter is a text box that matches text within the cell.
- `groups-admin` (SC15-766) an `Account Admin` row opens no menu; with groups it is `Not ready` with `Account Admin can't be in a group`, and its groups stay.

## How to get to it (user POV)

- Open `Invite Users` (`/invite-users`) and paste or add a row.
- Double-click the row's Groups cell, or select it and press Enter.

## Driving it with omp browser

Preconditions:

- Tab on `URL + '/invite-users'` with `[role=status]` reading `0 rows`.
- Paste one row with the paste recipe in `SKILL.md`: `Email\tFirst Name\tLast Name\tRole\tGroups\nana.silva@acme.com\tAna\tSilva\tViewer\t`. Status reads `1 rows 1 change`; the row's status reads `Ready`, its Groups cell is empty.
- Two helpers for the steps below. Row ids change on reload, so run `groupsCell()` again after one.

  ```js
  const groupsCell = () => tab.evaluate(() => {
    const c = document.querySelector('[role=gridcell][data-col-id="groups"]');
    return `[role=gridcell][data-row-id="${c.dataset.rowId}"][data-col-id="groups"]`;
  });
  // `*` checked, `<` highlighted.
  const menu = () => tab.evaluate(() => [...document.querySelectorAll('[role=option]')].map((o) =>
    o.textContent.trim() + (o.getAttribute('aria-selected') === 'true' ? '*' : '') + (o.hasAttribute('data-highlighted') ? '<' : '')));
  const sel = await groupsCell();
  ```

Steps:

- **Mouse.** `await tab.dblclick(sel)`, then `await tab.waitForSelector('[role=option]')`. The menu reads `Vietnam Suppliers, Bangladesh Suppliers, Apparel, Electronics`, none checked. `await tab.click('xpath///*[@role="option" and normalize-space()="Apparel"]')`, then the same for `Electronics`. The menu stays open and reads `Apparel*`, `Electronics*`. `await tab.press('Escape')`. `[role=option]` count is 0, the cell reads `Apparel; Electronics`, the status `Ready`, the chip `1 rows 1 change`.
- **Clear.** The Groups cell is still active and the grid root (`DIV` with `tabindex=0`) has focus. `await tab.press('Delete')`. The cell reads empty, the status `Ready`.
- **Keyboard.** `await tab.press('Enter')`. The menu opens with `Vietnam Suppliers<` highlighted and the search input (`INPUT`, `role=combobox`) focused. Press `ArrowDown` twice (`Apparel<`), `Enter` (`Apparel*`), `ArrowDown` (`Electronics<`), `Enter` (`Electronics*`); the menu stays open. `Escape` closes it. The cell reads `Apparel; Electronics`, the status `Ready`, and focus is back on the grid root.
- **Reload.** `await tab.reload()`. The chip reads `1 rows 1 change` and the cell `Apparel; Electronics`.
- **Filter.** `await tab.fill('[aria-label="Filter Groups"]', 'Elec')` shows the row; `'Bangl'` shows none. Fill `''` to reset.
- **Stray text.** Paste `Mars` over the Groups cell (click the cell, then Ctrl+V as in the paste recipe). The cell reads `Mars`, the status `Not ready`, the drawer `Row 1: groups Unknown group(s): Mars`. Hide the drawer (`[aria-label="Hide errors"]`), double-click the cell: the menu lists the four groups and then `Mars*`. `Escape` leaves `Mars` and the chip unchanged.
- **Account Admin (`groups-admin`).** Start from the baseline and paste `Email\tFirst Name\tLast Name\tRole\tGroups\nana.silva@acme.com\tAna\tSilva\tViewer\tApparel`: status `Ready`, groups `Apparel`. Double-click the Role cell, `await tab.click('xpath///*[@role="option" and normalize-space()="Account Admin"]')`. Pass: the status reads `Not ready`, the chip `1 rows 1 change 1 error`, the drawer (`[aria-label="Validation errors"]`) `Row 1: groups Account Admin can't be in a group`, and the Groups cell still `Apparel`. Hide the drawer, double-click the Groups cell: `[role=option]` and `[data-grid-editor]` counts stay 0. Reload: the same state. Click the Groups cell, `Delete`: the cell shows `—` (a `span.text-muted`), the status `Ready`, and a double-click still opens nothing. Save `sc15-766/after.aria.txt`, `after.png`, `after-reload.aria.txt` and `empty-dash.png`.
- **Proof.** Save `after.aria.txt` and `after.png` after the keyboard journey, and `after-reload.aria.txt` after the reload.

## Gotchas

- The error drawer sits over the right of the grid at the default 1365 px width and covers the Groups column. `tab.dblclick` then fails with `covered by <div…>`. Hide the drawer first (`[aria-label="Hide errors"]`; a toast's `Close` button is a different control). It opens again after a reload when the draft has errors.
- The menu renders in a portal at the end of `<body>`, not inside the cell. Query `[role=option]` on the document.
- Escape commits here; in the Role dropdown it cancels.
- Typing a letter on the active cell opens the menu with that letter as its search. The letter is selected in the search box, so the next key replaces it rather than extending it (the Role dropdown does the same).
