# X4 Group Broadcaster

A private web dashboard for composing and sending announcements to the WhatsApp groups saved by the X4 bot.

## Features

- Password-protected dashboard with an HTTP-only, 12-hour session cookie.
- Select individual saved groups or all saved groups.
- Compose text and add a website or tournament link.
- Upload one JPEG, PNG, or WebP image (maximum 8 MB).
- Sequential delivery with a per-group success/failure report.
- Confirmation before sending.
- The dashboard does not store the WhatsApp session or WhatsApp credentials.

## Architecture

The dashboard is a separate Node web service. It calls a small authenticated API in the main X4 bot. The bot sends messages using its already-connected WhatsApp session and reads the saved group list from the existing `x4_broadcast_groups` PostgreSQL table.

The dashboard and bot communicate over HTTPS using a shared secret. The secret is used only by the dashboard backend and bot backend; it is never sent to browser JavaScript.

## Deploy the dashboard on Render

Create a Node web service from this repository:

- Build command: `npm install`
- Start command: `npm start`
- Runtime: Node 20 or newer
- Region: preferably the same region as the main X4 bot

Set these environment variables on the dashboard service:

| Variable | Value |
| --- | --- |
| `DASHBOARD_PASSWORD` | A strong private password of at least 12 characters |
| `BOT_BROADCAST_URL` | The base HTTPS URL of the main X4 bot Render service, without a trailing slash |
| `BOT_BROADCAST_SECRET` | A random secret of at least 32 characters |

Set this environment variable on the main X4 bot Render service:

| Variable | Value |
| --- | --- |
| `BROADCASTER_API_SECRET` | Exactly the same value as dashboard `BOT_BROADCAST_SECRET` |

Keep every existing environment variable unchanged. Adding the new bot variable triggers a bot deploy. The dashboard is not usable until all three dashboard variables and the bot secret are configured.

## Main X4 bot integration

The main bot repository contains:

- `src/broadcast-api.js` — authenticated group-list and send endpoints.
- `src/index.js` — registers the API and accepts a bounded JSON image payload.

The private endpoints are:

- `GET /api/broadcast/groups`
- `POST /api/broadcast/send`

They require the `x-broadcast-secret` header. Never call them directly from browser JavaScript.

## Manage groups

Continue using the X4 bot commands:

- `.addbroadcastgroup <WhatsApp invite link>`
- `.broadcastgroups`
- `.removebroadcastgroup <group number>`

The dashboard lists only groups already saved by the plugin. Install the group-management plugin in the X4 bot if it is not installed yet.

## Safety and limitations

- Use only in groups where you have permission to post announcements.
- The bot must remain a member of each selected group.
- Broadcasts are sent one group at a time with a short delay; large sends take time.
- The dashboard confirms before sending and reports individual failures.
- This uses the X4 bot's Baileys WhatsApp Web connection, not the official WhatsApp Cloud API. It does not bypass WhatsApp policies, rate limits, or account restrictions.
- Keep the dashboard password and shared API secret private. Rotate the shared secret if it is exposed.
