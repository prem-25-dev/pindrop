# Deploying Pinpoint on Coolify

Two services, both built from this repository with Docker:

| Service | Dockerfile | Port | What it is |
|---|---|---|---|
| `web` | `deploy/web.Dockerfile` | 3000 | The Next.js site (standalone server) |
| `realtime` | `deploy/realtime.Dockerfile` | 4000 | Party Rooms (Socket.IO), health check at `/health` |

Both images run `npm run data` during the build. That generates the flags and the country and map data from `packages/data/raw`, so nothing has to be uploaded by hand.

## Recommended setup: two subdomains

1. **Create a resource:** in Coolify, add a new resource of type **Docker Compose**. Point it at the GitHub repository `prem-25-dev/pindrop`, branch `main`, compose file `docker-compose.yml`.
2. **Set the environment variables** on the resource:
   - `SITE_URL=https://pinpoint.example.com` (your main domain)
   - `REALTIME_URL=https://pinpoint-party.example.com` (the party server's domain)
3. **Set the domains:**
   - service `web`: `https://pinpoint.example.com`, port 3000
   - service `realtime`: `https://pinpoint-party.example.com`, port 4000

   In Coolify, write the port after the domain so the proxy knows which container port to use: `https://pinpoint.example.com:3000` and `https://pinpoint-party.example.com:4000`. Visitors still use the plain address.

   Coolify's proxy (Traefik) issues the HTTPS certificates. WebSockets work through it without extra settings.

   **Behind Cloudflare:** its free certificate only covers one level of subdomain, so use names like `pinpoint-party.example.com`, not `party.pinpoint.example.com`. Set Cloudflare's SSL mode to **Full (strict)**.
4. **Point DNS:** add A records for both names at the server.
5. **Deploy.**

`ORIGINS` on the realtime service is filled from `SITE_URL`. Only your site can open party connections.

**If the build log says "Railpack" or "Nixpacks",** the resource is using Coolify's automatic build, not this compose file. Change the resource's **Build Pack** to **Docker Compose** (or create a new Docker Compose resource as above). The automatic build can still run the site: `npm run build` makes the data and the site, and `npm start` serves it. But it only runs the website, not the party server, and accounts are lost on every redeploy unless a volume is mounted for `DATA_DIR`.

### Alternative: one domain

Route `https://pinpoint.example.com/socket.io` to `realtime:4000` with a path rule in Coolify, and leave `REALTIME_URL` empty. The browser then connects to the same origin.

## Accounts and sign-in

Accounts are stored in a SQLite file in the `web` service's `/data` volume (`pinpoint-data` in the compose file). Back that volume up with Coolify's scheduled backups.

| Variable | What it is |
|---|---|
| `AUTH_SECRET` | Signs the login cookie. Set 32+ random characters (`openssl rand -hex 32`). If it is missing, one is created in `/data` on first start. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional. Google sign-in switches on when both are set. |

To set up Google sign-in:

1. **Create the OAuth client:** go to console.cloud.google.com, open APIs & Services, then Credentials. Choose **Create credentials**, then **OAuth client ID**, then **Web application**.
2. **Add the redirect URI:** `https://pinpoint.example.com/api/auth/google/callback`. For local development, also add `http://localhost:3000/api/auth/google/callback`.
3. **Copy the credentials:** put the client ID and secret into the two variables above, then restart the `web` service.

Email and password sign-in works without any setup.

**Reusing an existing Google OAuth client** (for example one another site already uses) works too: add this site's origin and redirect URI to that client. The Google sign-in screen then shows that project's app name and logo.

## Gemini: Ask Pip and bot chat

| Variable | Set on | What it is |
|---|---|---|
| `GEMINI_API_KEY` | `web` and `realtime` | From aistudio.google.com. Turns on Ask Pip (the country chat in Explore and on country pages) and lets party bots chat with Gemini. Without it, Ask Pip is hidden and bots use canned lines. Paste the value without quotes. |
| `GEMINI_MODEL` | both, optional | A model id. Default `gemini-flash-latest`, which follows Google's newest Flash model; falls back to `gemini-flash-lite-latest` if that id is not found. |
| `GEMINI_DAILY_LIMIT` | both, optional | Gemini calls allowed per day, for each service. Default 2000. |
| `ASK_PER_HOUR` | `web`, optional | Ask Pip questions per player (or per IP for guests) per hour. Default 30. |
| `BOT_AI_PER_HOUR` | `realtime`, optional | Gemini bot lines per party room per hour. Default 60. |

The key is only read on the servers; browsers never see it. Pip and the bots only talk about countries, flags, maps and the game. Each message is checked first, and Gemini must mark every reply as on topic or not. Off-topic replies are swapped for a fixed line.

Bot answers come from the game rules, not from Gemini, so games never wait on it.

## Good to know

- **Party rooms live in memory.** Restarting or redeploying the realtime service ends the rooms in progress. Players can create a new room straight away. One instance comfortably handles a few hundred rooms.
- **`NEXT_PUBLIC_*` values are build-time.** After changing `SITE_URL` or `REALTIME_URL`, rebuild the `web` service, not just restart it.
- **Health checks:** both images declare one. `web` checks `/robots.txt`, `realtime` checks `/health`.
- **Updating the country data:** run `npm run fetch -w @pinpoint/data` locally (needs network), commit `packages/data/raw`, then redeploy.
- **Not deployed yet:** Umami analytics. The community features will move accounts to Postgres later; the SQL used now moves over as it is.

## Running the containers locally

```sh
docker compose up --build
# site: http://localhost:3000 · party server: http://localhost:4000/health
```

For local development without Docker, `npm run dev` starts both the site (port 3000) and the party server (port 4000).
