# Math Quest

Arabic-first Grade 7 mathematics practice with accounts, saved progress, multiplayer, and an installable web app (PWA).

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

## Checks

```sh
bun run typecheck
bun test
```

## Curriculum

The current catalog follows the normal Israeli Grade 7 teaching sequence described in [`CURRICULUM_PROGRESS.md`](CURRICULUM_PROGRESS.md).
