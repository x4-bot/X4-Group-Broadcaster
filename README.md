# X4 Group Broadcaster

A standalone, owner-controlled plugin for the X4-MD WhatsApp bot. It keeps its group list in a dedicated PostgreSQL table and does not modify the bot's existing source files or settings.

## Requirements

- X4-MD with its existing CommonJS plugin manager
- A connected WhatsApp session
- PostgreSQL configured for the bot (the plugin manager supplies `ctx.db`)
- The bot owner's number configured correctly in the bot's `OWNER_NUMBER` setting

## Install

1. Open the raw plugin file:
   https://raw.githubusercontent.com/x4-bot/X4-Group-Broadcaster/main/x4-group-broadcaster.js
2. Send this command to your X4 bot as the configured owner:

   `.install https://raw.githubusercontent.com/x4-bot/X4-Group-Broadcaster/main/x4-group-broadcaster.js`

3. Check that it loaded with `.plugin list`.

The repository is private. The bot's runtime must be able to fetch the raw file. If GitHub denies unauthenticated access to the private file, use the plugin manager's supported public Gist installation route with an approved distribution copy, or deploy the plugin source through a trusted HTTPS endpoint accessible to the bot. Do not make this repository public just to install it.

## Commands

| Command | Purpose |
| --- | --- |
| `.addbroadcastgroup <WhatsApp invite link>` | Validate the invite and ask the bot to join; save the group only after joining succeeds |
| `.broadcastgroups` | List saved groups and their numbers |
| `.removebroadcastgroup <number>` | Remove one saved group from the broadcast list |
| `.broadcast <message>` | Send a text announcement to saved groups |
| `.broadcasttest [message]` | Send a test message to saved groups |

All commands are restricted to the configured bot owner.

## How it works

- Only WhatsApp group invite links are accepted.
- The bot checks the invite and joins the group before saving its group JID.
- Saved groups are stored in the separate `x4_broadcast_groups` PostgreSQL table.
- Messages are sent sequentially with a short delay between groups.
- Removing a group from this list does not make the bot leave that WhatsApp group.

## Important

- Use this only in groups where you have permission to post announcements. Respect each group's rules and member expectations.
- The bot must remain a member of each saved group.
- WhatsApp may restrict accounts using unofficial WhatsApp Web automation. This plugin does not bypass WhatsApp limits or restrictions.
- This plugin does not use the official WhatsApp Cloud API; Cloud API group messaging has separate limitations.
- The plugin is standalone. It does not edit or replace files in the main X4 bot repository.
