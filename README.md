# Math Quest

Arabic-first Grade 7 mathematics practice with an installable web app (PWA).

The full app's practice progress (stars, unlocked levels, and points) is saved locally in each browser. Accounts, friends, and live matches still use the hosted backend; practice scores do not sync to accounts or shared leaderboards.

## Run locally

Requirements: Bun 1.4 or later.

```sh
bun install
bun run build
bun run start
```

Open `http://localhost:3000`. Data is stored in `data/mathquest.db`.

## Deploy online

See [`DEPLOYMENT.md`](DEPLOYMENT.md) for Docker/Railway deployment, HTTPS, persistent storage, and student-privacy precautions. A public installable PWA needs a public HTTPS domain and an always-on server.

The free static edition is built into `docs/` for GitHub Pages, with no paid hosting or database.

For a free full-app preview, `render.yaml` describes a Render web service. Free instances sleep after 15 minutes idle and their server files/database are erased when they sleep, restart, or redeploy. Browser-local practice progress survives those events, but accounts, friends, and other server data may not. This is a hobby preview, not reliable hosting for real student accounts.

Deploy the full-app preview from the public repository with [Render](https://render.com/deploy?repo=https://github.com/buttcheecks/math-quest-grade7). A Render account owner must review the free-service limits before deploying.

## Checks

```sh
bun run typecheck
bun test
```

## Curriculum

The current catalog follows the normal Israeli Grade 7 teaching sequence described in [`CURRICULUM_PROGRESS.md`](CURRICULUM_PROGRESS.md).
