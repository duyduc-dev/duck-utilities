# Deploying DuckUtils

Push to `main` → GitHub Actions builds the images that changed → pushes them to GHCR → updates the server over SSH.

| Public address | Goes to | Host port (127.0.0.1) |
|---|---|---|
| https://duckai.asia | frontend (nginx) | 3100 |
| https://api.duckai.asia | backend (Spring) | 8180 |
| https://fcc.duckai.asia | free-claude-code | 8182 |

The agent publishes no port, and the database only on the server's loopback (5434, for the tunnel below). Inside the compose network the services use names:
`be → agent:8002`, `agent → be:8080`, `agent → fcc:8082`, `be/agent → db:5432`.
The ports above avoid the ones the other project on the server uses (3000, 8080, 5432).

## One-time setup

1. **DNS** (zone `duckai.asia`): an `A` record for each of the three names (`duckai.asia`, `api`, `fcc`) → the new server's IP, proxied is fine. Set SSL/TLS mode to **Full (strict)**, or the proxy loops with Caddy's redirect to HTTPS.
   The old `duckutils*.wcvmjs.com` names stay in their own zone: point their `A` records at the same IP and Caddy redirects them (308, path kept) to the new names.
2. **Server** (as root, on a blank Ubuntu 24.04): copy `deploy/setup-server.sh` over and run
   `DEPLOY_PUBKEY="<CI public key>" GOOGLE_CLIENT_ID=<id> bash setup-server.sh`. It installs Docker, adds 2 GB of swap and opens
   ports 80/443 in ufw; creates the `deploy` user (docker group, `DEPLOY_PUBKEY` allowed to log in); creates
   `/opt/duckutils/.env` with generated secrets; starts a Caddy container in `/opt/proxy`; and, once DNS resolves, adds the three
   sites to its Caddyfile (backup, validate, reload). Run it again after DNS is in place.
3. **GitHub** (repo settings):
   - Secrets: `SSH_HOST`, `SSH_PORT` (24700), `SSH_USER` (`deploy`), `SSH_PRIVATE_KEY` (a key whose public half is in `/home/deploy/.ssh/authorized_keys`).
   - Variable `VITE_GOOGLE_CLIENT_ID` (public). `VITE_API_URL` defaults to `https://api.duckai.asia/api`.
   - Environment `production` (the deploy job uses it; add required reviewers if you want a gate).
4. **Google Cloud Console**: add `https://duckai.asia` to the OAuth client's Authorized JavaScript origins.
5. **free-claude-code login and provider keys** (once): copy your local `~/.fcc` (the `.env` with provider keys and `auth/openai.json`) into the `duckutils_fcc_home` volume, then restart it:
   ```
   scp -P 24700 -r ~/.fcc/.env ~/.fcc/auth <you>@<server>:/tmp/fcc/
   docker run --rm -v duckutils_fcc_home:/h -v /tmp/fcc:/src alpine sh -c 'cp -r /src/. /h/ && chown -R 10001:10001 /h'
   rm -rf /tmp/fcc; cd /opt/duckutils && docker compose restart fcc
   ```
   The proxy is protected by `FCC_PROXY_TOKEN` (in `/opt/duckutils/.env`); the agent already sends it.

## free-claude-code admin page

Open https://fcc.duckai.asia/admin and sign in as `admin` with `FCC_ADMIN_PASSWORD` from
`/opt/duckutils/.env` (the first deploy generates it). That page controls the provider keys: do not share the password.

Users pick a model in the app. Which real model is behind each choice is set on that page, under Model Config:

| In the app | On the admin page |
|---|---|
| Duck (default) | Sonnet Override |
| Duck Max | Fable Override |
| Duck Pro | Opus Override |
| Duck Mini | Haiku Override |

Duck Max, Duck Pro and Duck Mini are listed only while their override is set; Duck is always listed and uses the
Default Model when Sonnet Override is None. PDF translation uses the same model as Duck.

## Day to day

- Deploy: merge to `main`. Run it by hand from the Actions tab (`all` rebuilds every image).
- Logs: `cd /opt/duckutils && docker compose logs -f be agent fcc`
- Roll back: set the image tag to a previous commit SHA in `docker-compose.yml` on the server (`...-be:<sha>`) and `docker compose up -d be`.
- The agent's database migrations run on every deploy (`agent-migrate`); the backend's run on its own startup (Flyway).

## Memory

The server has about 1.9 GB of RAM and 2 GB of swap, shared with another project. The limits in the compose file
(be 700m, agent 640m, fcc 320m, db 256m, fe 64m) are ceilings, not what is used at rest. If the host swaps heavily, move the
agent or the database to another machine, or add RAM.

## Connect to the database from your machine

The database is never exposed to the internet. Open an SSH tunnel and point your DB client at it:

```
ssh -N -L 5434:127.0.0.1:5434 -i ~/.ssh/duckutils_deploy -p 24700 deploy@103.75.186.156
```

Client: host `127.0.0.1`, port `5434`, database `duckutils`, user `duckutils`, password = `DB_PASSWORD` in `/opt/duckutils/.env` on the server.
Schemas: `workspace` (the backend: users, conversations, messages, attachments) and `agent_workspace` (the agent's checkpoints).
Prefer a read-only role for browsing; edits by hand can break the app.
