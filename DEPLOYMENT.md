# Public website and installable app

Math Quest already includes a PWA manifest, install icons, and a service worker. A public HTTPS address is required for people on other devices to visit and install it. The Termux server at `localhost` is only available on the device running it.

## Recommended first host: Railway

Railway is a practical first host for this app because it can build the included Dockerfile, provide a public HTTPS domain, and mount persistent storage for SQLite. The app also uses WebSockets for multiplayer. Keep it as **one service/replica**: SQLite and its volume are not configured for multiple app instances.

Railway charges depend on the current plan and resource use. Check the current pricing and volume limits before enabling billing; this setup is not guaranteed to be free.

### Deploy steps

1. Put this project in a private GitHub repository. Do not upload `data/`, `.env` files, passwords, or real student records.
2. Create a Railway project from that repository and deploy using the included `Dockerfile` and `railway.toml`.
3. Add a Railway volume mounted at `/data`. Set `MATHQUEST_DB=/data/mathquest.db`.
4. Set `MATHQUEST_TRUST_PROXY=1` only on Railway, behind its trusted HTTPS proxy. This lets the server use the proxy-provided client IP for rate limits and HTTPS cookie handling.
5. Generate a public domain in Railway Networking. Wait for HTTPS to become active.
6. Check `https://YOUR-DOMAIN/api/health`, open the home page, create a test account, confirm login and persistence after a redeploy, and test multiplayer/WebSockets.
7. On a phone or tablet, open the HTTPS site in its browser and choose **Install app** or **Add to Home Screen**. On desktop, use the browser's install control/menu when available. iOS Safari generally uses **Share → Add to Home Screen**.

The SQLite database lives on the mounted volume, not in the container image. Back up that volume regularly and test restoring a backup. A volume-backed single instance may have brief downtime during redeploys.

## Before inviting students

The app is designed for Grade 7 learners. Do not invite real students until the owner has reviewed applicable student privacy rules, published a privacy notice, verified account deletion and backup handling, and decided who can see usernames/profiles/leaderboards. Test publicly with invented accounts first. Do not collect sensitive personal information.

## Local container check

With Docker installed:

```sh
docker build -t math-quest .
docker run --rm -p 3000:3000 -v math-quest-data:/data math-quest
```

Then open `http://localhost:3000`. Local HTTP is fine for this local test; public PWA installation needs HTTPS.

## Hand-off to someone with a VPS and domain

Send them the clean `math-quest-source.tar.gz` bundle. They need a Linux server with Docker Compose, a domain pointed at that server, and inbound ports 80/443 open. In the extracted project directory:

```sh
printf 'DOMAIN=math.example.com\n' > .env
docker compose up -d --build
```

Caddy obtains/renews HTTPS automatically; SQLite data is kept in a named Docker volume. Give them the actual domain instead of `math.example.com`. The server must remain online, and backups of the `mathquest-data` volume are still needed. Do not send the live `data/mathquest.db`; the hand-off archive excludes it.
