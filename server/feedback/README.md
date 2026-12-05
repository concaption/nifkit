# nifkit-feedback

The `/api/feedback` endpoint behind the footer Feedback button. It posts each message to Slack. The full doc is `memory/features/feedback.md`.

The service runs on buildberg as `nifkit-feedback.service`, from `/opt/nifkit-feedback/server.mjs`, with `/opt/nifkit-feedback/.env` holding `SLACK_BOT_TOKEN`, `SLACK_CHANNEL` and `PORT=4096`. Caddy routes it with `reverse_proxy /api/feedback* 127.0.0.1:4096`.

To test locally without posting: `DRY_RUN=1 PORT=4977 node server/feedback/server.mjs`
