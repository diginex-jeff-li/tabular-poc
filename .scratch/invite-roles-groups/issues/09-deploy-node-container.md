# 09 Deploy the Node build to sc-grid.dev.dgnx.org

Status: resolved
Type: task
Spec: `../spec.md` (decision 12)
Blocked by: 08
Branches from: 08

## Why

The site is static files behind nginx today. With an API and a database it needs a Node process and a persistent data directory.

## Change

- **Preflight first, before any change to `/opt/sc-grid` or Traefik.** Copy the build to a staging folder and start it in the planned image on loopback, with a throwaway volume and no Traefik labels:

  ```bash
  pnpm build && rsync -a --delete .output/ /tmp/sc-grid-preflight/app/
  sudo docker run -d --name sc-grid-preflight -p 127.0.0.1:3091:3000 -e PORT=3000 -w /data \
    -v /tmp/sc-grid-preflight/app:/app:ro -v sc-grid-preflight-data:/data \
    node:26-alpine node /app/server/index.mjs
  curl -fsS http://127.0.0.1:3091/api/health
  curl -fsS -H 'x-profile-id: vn.lead@acme.com' http://127.0.0.1:3091/api/me/invite-options
  sudo docker restart sc-grid-preflight && sleep 2 && curl -fsS http://127.0.0.1:3091/api/health
  sudo docker rm -f sc-grid-preflight && sudo docker volume rm sc-grid-preflight-data && rm -rf /tmp/sc-grid-preflight
  ```

  It proves the Effect bundle and `node:sqlite` start on Alpine, the migrations seed an empty volume, and a restart reuses that volume (both migration ids reported, no error). Stop at any failure: the live nginx container is untouched.
- `/opt/sc-grid/docker-compose.yml`: replace `nginx:1.29-alpine` with `node:26-alpine` running `node /app/server/index.mjs` from the copied `.output/`, working directory `/data` on a named volume (`sc-grid-data`), `PORT=3000`, the same Traefik labels with `loadbalancer.server.port=3000`, a health check on `/api/health`.
- Redeploy becomes: `pnpm build`, `rsync -a --delete .output/ /opt/sc-grid/app/`, then the operator runs `sudo docker compose up -d --force-recreate` (sudo asks for a password).
- `verify-sc-grid` Deployed section: doctor for the deployed site is `curl https://sc-grid.dev.dgnx.org/api/health`; the byte comparison uses `.output/public/` instead of `dist/`.
- `AGENTS.md`: the redeploy commands.

## Done when

- [x] Depends on: 08 merged.
- [x] Files: `/opt/sc-grid/**` on the VM, `.omp/skills/verify-sc-grid/SKILL.md`, `AGENTS.md`.
- [x] Change: the container and the redeploy steps.
- [x] Result: `https://sc-grid.dev.dgnx.org/api/health` returns `ok: true`, and the page loads its vocabulary from the deployed API.
- [ ] Preflight — **operator-reported, not verified here.** The operator ran `/tmp/sc-grid-deploy/preflight.sh` before `deploy.sh` and reported both done; the preflight output (`PREFLIGHT OK`) was not pasted. Observed afterwards: no `sc-grid-preflight` container or volume left, and `deploy.sh` (which only ends `DEPLOY OK` once health lists migrations 1–3) succeeded. Health now lists three migration ids (`schema`, `seed`, `invitation_groups`), not two as first written. The image was `node:26.12.1-alpine`, not `node:26-alpine` (already on the VM, same version as the host).
- [x] Unit: none beyond `pnpm validate` (no code change).
- [x] Live: run the [invite-paste-send](../../../.omp/skills/verify-sc-grid/features/invite-paste-send.md) and profile-scope recipes against the deployed URL, then restart the container and check an invitation stored before the restart still blocks a repeat send. Pass: recipe texts match; the repeat shows the pending-invitation message after the restart.
- [x] Perf: M1 and M4 against the deployed URL, for the record. Fails if M4 is above 100 ms p50 (network included).
- [x] Operator: approves and runs the `sudo docker compose` restart; the rollback is the previous compose file kept as `docker-compose.static.yml`.

## Result

Deployed build: commit `160c621`, staged in `/tmp/sc-grid-deploy/app`, copied to `/opt/sc-grid/app` by the operator's `deploy.sh` (2026-12-01). The scripts in `/tmp/sc-grid-deploy/` assert each response body (`jq -e`): health must list migrations 1–3, so nginx's HTML fallback cannot pass for the new server.

- **Server:** container `sc-grid`, `node:26.12.1-alpine`, healthy; `/api/health` lists `schema`, `seed`, `invitation_groups`; unknown `/api` paths answer a JSON 404. `/opt/sc-grid` holds `app/`, `docker-compose.yml` and `docker-compose.static.yml` (rollback; the old `site/` and `nginx.conf` stay for it). Data volume `sc-grid_sc-grid-data`.
- **Files:** all 8 files of `.output/public/` byte-identical on the live site.
- **Profile scope (live):** as admin both rows `Ready`; as vn.lead the Electronics row `Not ready`, `You can't assign Electronics`; `get_invite_form` returns `Assessment Manager, Responder, Viewer` and `Apparel, Vietnam Suppliers`; as ops the Groups column is gone.
- **Send (live, as vn.lead):** two rows (`dmx4faz13.c@acme.com`, `dmx4faz13.d@acme.com`) → `0 rows Stored 2 invitations — no email sent`; reload → `0 rows`, still vn.lead; repeat paste → both `Not ready` with `… already has a pending invitation`.
- **Restart:** operator ran `sudo docker restart sc-grid` (StartedAt `2026-12-01T08:37:20Z`, after the sends). After it: both emails look up as `pending`, and a repeat send of `dmx4faz13.d@acme.com` answers 422 `… already has a pending invitation`. (An earlier restart at 08:23:14 predated the sends and was not counted.)
- **Perf (live, network included):** M1 median 108 ms (92–134, 5 runs; limit 250). M4 p50 30.5 ms (23–45, 50 requests, all 200; limit 100).
- **Left on the live site:** the two test invitations above, pending.
