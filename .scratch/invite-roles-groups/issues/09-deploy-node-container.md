# 09 Deploy the Node build to sc-grid.dev.dgnx.org

Status: ready-for-human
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

- [ ] Depends on: 08 merged.
- [ ] Files: `/opt/sc-grid/**` on the VM, `.omp/skills/verify-sc-grid/SKILL.md`, `AGENTS.md`.
- [ ] Change: the container and the redeploy steps.
- [ ] Result: `https://sc-grid.dev.dgnx.org/api/health` returns `ok: true`, and the page loads its vocabulary from the deployed API.
- [ ] Preflight: every `curl` in the preflight block succeeds, `health` lists both migration ids before and after the restart, `invite-options` matches ticket 03's expected body, and the preflight container and volume are removed. Recorded in this ticket before the compose file changes.
- [ ] Unit: none beyond `pnpm validate` (no code change).
- [ ] Live: run the [invite-paste-send](../../../.omp/skills/verify-sc-grid/features/invite-paste-send.md) and profile-scope recipes against the deployed URL, then restart the container and check an invitation stored before the restart still blocks a repeat send. Pass: recipe texts match; the repeat shows the pending-invitation message after the restart.
- [ ] Perf: M1 and M4 against the deployed URL, for the record. Fails if M4 is above 100 ms p50 (network included).
- [ ] Operator: approves and runs the `sudo docker compose` restart; the rollback is the previous compose file kept as `docker-compose.static.yml`.
