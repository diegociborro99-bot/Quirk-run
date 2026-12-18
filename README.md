# QUIRK RUN

An original retro maze game in an arcade cabinet, starring Quirkies characters. **Unofficial fan game, not
affiliated with Quirkies.** Coded by Degos.

Plain HTML, canvas and JavaScript: no build step and no dependencies. The game is in `public/`; `server.js`
is a tiny static server for it.

## Play it locally

```bash
npm start
```

Then open http://localhost:8080/ (set `PORT` to use another port).

## Tests

```bash
npm test
```

Runs the server checks and the game's logic, ticket, sound and sprite checks with Node alone.

The end-to-end tests drive the real page in headless Chromium, so they need Playwright:

```bash
npm install --no-save playwright && npx playwright install chromium
```

```bash
npm start &
```

```bash
npm run test:e2e
```

`GAME_URL` points them at another address (default `http://localhost:8080/`).

## Deploy on Railway

1. On [railway.com](https://railway.com): **New Project → Deploy from GitHub repo**, and pick this repo.
2. Railway detects Node and runs `npm start`. No variables are needed: the server listens on the `PORT`
   Railway gives it (8080 if there is none).
3. In the service's **Settings → Networking**, click **Generate Domain** for a public URL. If it asks for a
   port, use the one in the deploy log line `QUIRK RUN live on http://localhost:<port>/`.
4. Optional, in **Settings → Deploy**: healthcheck path `/`, and restart on failure.

Every push to the default branch redeploys.

There is no `railway.json`: Railway's Config as Code is deprecated and new services can't use it.

## Layout

```
public/        the game: index.html, game.js, core.js, ticket.js, audio.js, assets/
server.js      static server (serves public/ on $PORT)
test/          Node checks (npm test) and Playwright end-to-end tests (npm run test:e2e)
docs/          the game's design notes (in Spanish)
```

The art sources and the script that builds the sprite atlases in `public/assets/` live in the Doodles Hub
repository (`scripts/quirk-run/`).
