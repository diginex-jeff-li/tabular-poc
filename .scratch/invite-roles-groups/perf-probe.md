# Perf probe for invite roles and groups

The measurement behind the spec's M1–M5. Run it on a production build, never the dev server, and alternate trunk and branch runs when comparing. Apply the **benchmark-checklist** skill before reporting a number.

## Serve a production build

Before ticket 01 (static build):

```bash
pnpm build
setsid bash -c 'echo $$ > /tmp/perf-preview.pid; exec ./node_modules/.bin/vp preview --host 127.0.0.1 --port 4791 --strictPort' </dev/null >/tmp/perf-preview.log 2>&1 &
```

From ticket 01 on (Nitro build), use a fresh data directory so the seed is the only data:

```bash
pnpm build
rm -rf /tmp/perf-data && mkdir /tmp/perf-data
setsid bash -c 'echo $$ > /tmp/perf-preview.pid; cd /tmp/perf-data && PORT=4791 exec node "$OLDPWD/.output/server/index.mjs"' </dev/null >/tmp/perf-preview.log 2>&1 &
```

Stop it with `kill -- -$(cat /tmp/perf-preview.pid)`.

## M1 and M2 (eval, JavaScript)

```js
const URL = 'http://127.0.0.1:4791';
const tab = await browser.open({ name: 'perf-probe', url: URL + '/invite-users', app: 'chromium' });
await tab.waitForText('Bulk invite users', { timeout: 15000 });
await tab.run(async ({ page }) => {
  await page.browserContext().overridePermissions(new URL(page.url()).origin,
    ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']);
});
// Roles and groups every seeded vocabulary accepts for the default profile.
const roles = ['Account Admin', 'Assessment Manager', 'Responder', 'Viewer'];
const groups = ['Vietnam Suppliers', 'Bangladesh Suppliers', 'Apparel', 'Electronics'];
const N = 2000;
// Fresh addresses every run, so a lookup cache from an earlier run can't answer for this one.
// The last row is an existing account. The timer stops only once the chip shows its error,
// which on trunk is the synchronous check and from ticket 04 on is the server lookup's answer
// reaching the grid.
const tsvFor = (tag) => 'Email\tFirst Name\tLast Name\tRole\tGroups\n' + Array.from({ length: N }, (_, i) =>
  i === N - 1
    ? 'jane.doe@acme.com\tJane\tDoe\tViewer\t'
    : `${tag}.user${i}@acme.com\tFirst${i}\tLast${i}\t${roles[i % 4]}\t${i % 4 === 0 ? '' : groups[i % 4]}`).join('\n');
const load = [], paste = [];
for (let run = 0; run < 5; run++) {
  const TSV = tsvFor(`r${run}-${Date.now()}`);
  await tab.evaluate(() => localStorage.removeItem('sc.invite-users.draft'));
  await tab.goto(URL + '/invite-users');
  await tab.waitForText('0 rows', { timeout: 15000 });
  load.push(Math.round(await tab.evaluate(() => performance.now())));
  paste.push(await tab.run(async ({ page }, tsv, n) => {
    await page.evaluate((t) => navigator.clipboard.writeText(t), tsv);
    await page.click('[role=grid]');
    await page.evaluate((n) => {
      window.__done = new Promise((res) => {
        const t0 = performance.now();
        const el = document.querySelector('[role=status]');
        new MutationObserver((_, o) => {
          const t = el.textContent;
          if (t.includes(`${n} rows`) && t.includes('1 error')) { o.disconnect(); res(performance.now() - t0); }
        }).observe(el, { subtree: true, childList: true, characterData: true });
      });
    }, n);
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyV', { commands: ['Paste'] });
    await page.keyboard.up('Control');
    return Math.round(await page.evaluate(() => window.__done));
  }, { args: [TSV, N] }));
  // Did the work happen: every rendered row was checked, and the existing account was caught.
  const statuses = await tab.evaluate(() =>
    [...new Set([...document.querySelectorAll('[role=gridcell][data-col-id="status"]')].map((e) => e.textContent))]);
  const chip = (await tab.text('[role=status]')).replace(/\s+/g, ' ');
  print(`run ${run + 1}: M1 ${load.at(-1)} ms, M2 ${paste.at(-1)} ms, chip "${chip}", statuses ${JSON.stringify(statuses)}`);
}
const med = (a) => [...a].sort((x, y) => x - y)[2];
print(`M1 median ${med(load)} ms (${Math.min(...load)}–${Math.max(...load)}); M2 median ${med(paste)} ms (${Math.min(...paste)}–${Math.max(...paste)})`);
await tab.evaluate(() => localStorage.removeItem('sc.invite-users.draft'));
await browser.close({ name: 'perf-probe' });
```

The trunk baseline in the spec was measured with this exact code. A run counts only if its chip reads `2000 rows` and `1 error`. The existing-account row is the last of 2,000 and is outside the rendered window, so the rendered statuses show only `Ready`; the chip is the proof.

## M3 profile switch (from ticket 06)

After the M2 paste of 2,000 rows, time the switch from `admin@acme.com` to `vn.lead@acme.com` until the status chip's error count settles. Use the same `MutationObserver` pattern on `[role=status]`, started just before choosing the profile in the switcher, resolving when the chip shows an error count (rows with Account Admin, Bangladesh Suppliers or Electronics become not ready). Check that the error count matches the rows outside the new scope.

## M4 and M5 (bash)

```bash
# M4: 50 sequential requests, p50 in ms
for i in $(seq 50); do curl -s -o /dev/null -w '%{time_total}\n' -H 'x-profile-id: admin@acme.com' http://127.0.0.1:4791/api/me/invite-options; done \
  | sort -n | awk '{a[NR]=$1} END {printf "M4 p50 %.1f ms (n=%d)\n", a[int(NR/2)+1]*1000, NR}'
```

M5: build a body of 100 valid rows with fresh emails per run (a stored invitation makes the next run's emails fail), post it 10 times, report the p50, and check every response is `200` with `stored: 100`.
