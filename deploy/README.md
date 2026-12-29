# Deploying Easy Quick Form to your own server

The live instance at **https://eqf.sahinur.dev** runs exactly this setup: Docker
Compose on one Linux server, a host nginx in front of it, and a timer that deploys
every commit on `main` once CI has passed on it.

```
push to main ──► GitHub Actions CI (lint, tests, build)
                         │ green
server timer (every 2 min) ──► git checkout ──► docker compose up --build ──► health check
                                                                  │ unhealthy
                                                                  └─► roll back to the previous commit
```

## What is in this folder

| File                                             | What it does                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------- |
| `docker-compose.prod.yml`                        | Production overrides: loopback-only ports, no public MongoDB, same-origin API   |
| `nginx.conf.example`                             | Host nginx site: `/api/` → server container, everything else → client container |
| `auto-deploy.sh`                                 | Deploys the newest commit whose CI passed, with health check and rollback       |
| `systemd/easy-quick-form-deploy.{service,timer}` | Runs `auto-deploy.sh` every 2 minutes                                           |

## One-time setup

Needs Docker with the Compose plugin, nginx, certbot, git, curl and python3.

```bash
# 1. Get the code
git clone https://github.com/SahinurDEV/easy-quick-form.git /opt/easy-quick-form
cd /opt/easy-quick-form

# 2. Secrets (root .env, never committed)
umask 077
cat > .env <<ENV
CLIENT_URL=https://forms.example.com
ACCESS_TOKEN_SECRET=$(openssl rand -hex 64)
REFRESH_TOKEN_SECRET=$(openssl rand -hex 64)
VITE_SECRET_KEY=$(openssl rand -hex 32)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
# Optional: SMTP for "new response" emails (leave empty to keep them off)
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
ENV

# 3. First start
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml up -d --build

# 4. nginx + HTTPS (point your domain's A record at the server first)
cp deploy/nginx.conf.example /etc/nginx/sites-available/easy-quick-form
sed -i 's/forms.example.com/<your domain>/' /etc/nginx/sites-available/easy-quick-form
ln -s /etc/nginx/sites-available/easy-quick-form /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
certbot --nginx -d <your domain> --redirect

# 5. Automatic deploys
install -m 755 deploy/auto-deploy.sh /usr/local/sbin/easy-quick-form-deploy
cp deploy/systemd/easy-quick-form-deploy.* /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now easy-quick-form-deploy.timer
```

Sign-in is Google-only: create an OAuth client in Google Cloud Console, add your
domain as an **Authorized JavaScript origin**, put the ID and secret in `.env`, and
run `FORCE=1 /usr/local/sbin/easy-quick-form-deploy` to rebuild the client with it.

Emails for new responses are optional. To offer them, fill in the `SMTP_*` values
(`SMTP_HOST` and `SMTP_FROM` are the two that switch the feature on; see
`server/.env.example` for all of them) and run the same `FORCE=1` command. Webhooks
need no configuration, but the server container must be able to make outgoing HTTP(S)
requests and DNS lookups.

File uploads work out of the box. Files that respondents attach are written to the
`easy-quick-form_uploads` Docker volume (mounted at `/data/uploads` in the server
container), so they survive rebuilds and redeploys. They are never served by nginx or
as static files: the form owner downloads them through the API after signing in. The
defaults are 5 MB per file and 1 GB in total; to change them add `UPLOAD_MAX_FILE_MB`
(1-25) and `UPLOAD_TOTAL_LIMIT_MB` to `.env` and run the `FORCE=1` command. The nginx
example allows request bodies up to 20 MB (`client_max_body_size`); raise it if you
set a larger file limit.

Spam protection of public forms needs nothing either: the hidden-field trap and the
limit of 100 submissions per 10 minutes per address are always on (the limit relies on
`TRUST_PROXY=1` and the `X-Forwarded-For` header of the nginx example to see the
visitor's address; change it with `SUBMIT_RATE_LIMIT`). To let form owners add a
Cloudflare Turnstile check, create a Turnstile widget for your domain in the Cloudflare
dashboard, put its two keys in `.env` as `TURNSTILE_SITE_KEY` and
`TURNSTILE_SECRET_KEY`, and run the `FORCE=1` command. The server container must be
able to reach `challenges.cloudflare.com`; when it cannot, forms with the check on
refuse submissions instead of letting them through.

Embedding forms in other sites needs nothing either. The client container's own nginx
(`client/nginx.conf`, part of the image) sends `X-Frame-Options: SAMEORIGIN` and
`Content-Security-Policy: frame-ancestors 'self'` for every page except the public form
pages (`/forms/<id>`), and the host nginx of the example passes those headers through
unchanged. So the next deploy is enough; there is nothing to edit in
`/etc/nginx/sites-available/easy-quick-form`. Two things to keep in mind if your host
nginx differs from the example:

- Do not add `X-Frame-Options` or a `frame-ancestors` policy for the whole site there
  (`add_header` in the `server` block or in `location /`): that would stop form pages
  from being embedded.
- If you serve the client's files with a web server of your own instead of the client
  container, copy the two `location` blocks of `client/nginx.conf`.

Check after a deploy:

```bash
curl -sI https://<your domain>/login | grep -iE 'x-frame-options|content-security-policy'   # both headers
curl -sI https://<your domain>/forms/abc | grep -iE 'x-frame-options|content-security-policy' # nothing
```

If you deploy a fork, also set `GITHUB_REPO=<owner>/<repo>` for the service (for
example with `systemctl edit easy-quick-form-deploy.service`).

## Day to day

```bash
journalctl -u easy-quick-form-deploy -n 50      # what the deploys did
systemctl list-timers easy-quick-form-deploy    # when the next check runs
FORCE=1 /usr/local/sbin/easy-quick-form-deploy  # rebuild now (e.g. after editing .env)
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml logs -f server
```

The installed script is a copy, so a change to `deploy/auto-deploy.sh` on `main`
only takes effect after you run the `install` line again. That keeps code merged to
`main` from changing what runs as root on the host without a maintainer looking.

A commit whose CI failed, or that did not come up healthy, is skipped until a newer
commit lands. MongoDB data lives in the `easy-quick-form_mongo-data` Docker volume and uploaded
files in `easy-quick-form_uploads`; back up both. `docker compose down -v` deletes
them.
