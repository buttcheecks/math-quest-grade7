# Math Quest

Arabic-first Grade 7 mathematics practice with an installable web app (PWA).

The free GitHub Pages build is a solo-practice edition: progress is stored locally in each browser. Shared accounts, cloud-synced progress, friends, leaderboards, and multiplayer require the separate hosted backend described below.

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

## Checks

```sh
bun run typecheck
bun test
```

## Curriculum

The current catalog follows the normal Israeli Grade 7 teaching sequence described in [`CURRICULUM_PROGRESS.md`](CURRICULUM_PROGRESS.md).
