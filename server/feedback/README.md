# nifkit-feedback

The `/api/feedback` endpoint behind the footer Feedback button. It posts each message to a Slack channel. Plain Node, no dependencies.

Environment: `SLACK_BOT_TOKEN`, `SLACK_CHANNEL`, `PORT`, and optionally `TURNSTILE_SECRET` (Cloudflare Turnstile; pair it with `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in the site build). With the secret set, requests without a valid Turnstile token get 403 `{"error":"turnstile"}`. It listens on 127.0.0.1 only, so run it behind your web server and route `/api/feedback*` to it.

Test locally without posting: `DRY_RUN=1 PORT=4977 node server/feedback/server.mjs`

Test the Turnstile check with Cloudflare's test secrets (`1x0000000000000000000000000000000AA` always passes, `2x0000000000000000000000000000000AA` always fails) and the dummy token `XXXX.DUMMY.TOKEN.XXXX`:

```bash
DRY_RUN=1 PORT=4977 TURNSTILE_SECRET=1x0000000000000000000000000000000AA node server/feedback/server.mjs
```

The client IP is the first `X-Forwarded-For` entry. Behind a CDN, configure your web server to trust only the CDN's IP ranges when setting that header. If you add a Content Security Policy, allow `https://challenges.cloudflare.com` in `script-src` and `frame-src`.

## Storage and the visit counter

Messages are saved in SQLite (`nifkit.db` in `DATA_DIR`, or systemd's `StateDirectory=`) before they go to Slack. The same service counts tool visits: `POST /api/feedback/use` with `{ "slug", "locale" }` adds one and returns `{ "total" }`, and `GET /api/feedback/use?tool=<slug>` only reads. A visit is stored as tool, language, day and a number, never who it was. Set `SITE_DIR` to the published site so only real tools are counted. Needs Node 22.13 or newer.
