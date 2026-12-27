'use strict';

// X4 Group Broadcaster — standalone plugin for the X4-MD plugin manager.
// Only the configured bot owner can add groups or send broadcasts.
// Groups are saved only after the bot successfully joins via an invite link.

const TABLE = 'x4_broadcast_groups';
const SEND_DELAY_MS = 1200;
const MAX_MESSAGE_LENGTH = 4000;

async function ensureTable(db) {
  if (!db || typeof db.query !== 'function') {
    throw new Error('PostgreSQL is required for persistent broadcast-group storage.');
  }
  await db.query(`
    CREATE TABLE IF NOT EXISTS ${TABLE} (
      group_jid TEXT PRIMARY KEY,
      group_name TEXT NOT NULL DEFAULT '',
      added_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

function requireOwner(ctx) {
  if (!ctx.isOwner) throw new Error('Only the X4 bot owner can use this command.');
}

function extractInviteCode(input) {
  const value = String(input || '').trim();
  const match = value.match(/(?:https?:\/\/)?chat\.whatsapp\.com\/([A-Za-z0-9_-]{10,})/i);
  if (!match) throw new Error('Send a valid WhatsApp group invite link. Example: .addbroadcastgroup https://chat.whatsapp.com/INVITECODE');
  return match[1];
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function getGroups(db) {
  const result = await db.query(
    `SELECT group_jid, group_name, added_at FROM ${TABLE} ORDER BY added_at ASC`
  );
  return result.rows || [];
}

async function sendToSavedGroups(ctx, message, label) {
  const { db, sock, jid } = ctx;
  await ensureTable(db);
  const groups = await getGroups(db);
  if (!groups.length) {
    await sock.sendMessage(jid, { text: 'No broadcast groups saved. Add one with .addbroadcastgroup <WhatsApp invite link>.' });
    return;
  }

  let sent = 0;
  const failed = [];
  for (const group of groups) {
    try {
      await sock.sendMessage(group.group_jid, { text: message });
      sent++;
    } catch (error) {
      failed.push((group.group_name || group.group_jid) + ': ' + String(error.message || 'send failed').slice(0, 100));
    }
    if (sent + failed.length < groups.length) await sleep(SEND_DELAY_MS);
  }

  const lines = [
    '📢 *X4 GROUP BROADCAST — ' + label + '*',
    'Total saved groups: ' + groups.length,
    'Sent successfully: ' + sent,
    'Failed: ' + failed.length
  ];
  if (failed.length) lines.push('', '*Failed groups:*', ...failed.slice(0, 10));
  await sock.sendMessage(jid, { text: lines.join('\n') });
}

module.exports = {
  name: 'X4 Group Broadcaster',
  commands: {
    addbroadcastgroup: async ctx => {
      requireOwner(ctx);
      await ensureTable(ctx.db);
      const code = extractInviteCode((ctx.args || []).join(' '));

      // Join directly using the invite code. Reading invite metadata first can
      // fail on some WhatsApp group configurations and is not required to join.
      const groupJid = await ctx.sock.groupAcceptInvite(code);
      if (!groupJid || !String(groupJid).endsWith('@g.us')) {
        throw new Error('WhatsApp did not confirm that the bot joined the group. Nothing was saved.');
      }

      // Read the group name only after joining; this does not require admin rights.
      let groupName = 'WhatsApp Group';
      try {
        const metadata = await ctx.sock.groupMetadata(groupJid);
        if (metadata && metadata.subject) groupName = String(metadata.subject).slice(0, 200);
      } catch (_) {
        // The group can still be saved by JID if metadata is temporarily unavailable.
      }
      await ctx.db.query(
        `INSERT INTO ${TABLE} (group_jid, group_name) VALUES ($1, $2)
         ON CONFLICT (group_jid) DO UPDATE SET group_name = EXCLUDED.group_name`,
        [groupJid, groupName]
      );

      await ctx.sock.sendMessage(ctx.jid, {
        text: '✅ *Group added to X4 broadcast list*\nName: ' + groupName +
          '\nGroup ID: ' + groupJid +
          '\nThe bot has joined the group and saved it successfully.'
      });
    },

    removebroadcastgroup: async ctx => {
      requireOwner(ctx);
      await ensureTable(ctx.db);
      const index = Number((ctx.args || [])[0]);
      if (!Number.isInteger(index) || index < 1) {
        throw new Error('Usage: .removebroadcastgroup <group number>\nView numbers with .broadcastgroups.');
      }
      const groups = await getGroups(ctx.db);
      const selected = groups[index - 1];
      if (!selected) throw new Error('That group number does not exist. Use .broadcastgroups to view the list.');
      await ctx.db.query(`DELETE FROM ${TABLE} WHERE group_jid = $1`, [selected.group_jid]);
      await ctx.sock.sendMessage(ctx.jid, {
        text: '🗑️ Removed from the broadcast list:\n' + (selected.group_name || selected.group_jid)
      });
    },

    broadcastgroups: async ctx => {
      requireOwner(ctx);
      await ensureTable(ctx.db);
      const groups = await getGroups(ctx.db);
      const lines = groups.map((group, index) =>
        (index + 1) + '. ' + (group.group_name || 'Unnamed group') + '\n   ' + group.group_jid
      );
      await ctx.sock.sendMessage(ctx.jid, {
        text: '*📋 X4 SAVED BROADCAST GROUPS*\n\n' +
          (lines.join('\n') || 'No groups saved yet.') +
          '\n\nTotal: ' + groups.length
      });
    },

    broadcast: async ctx => {
      requireOwner(ctx);
      const message = (ctx.args || []).join(' ').trim();
      if (!message) throw new Error('Usage: .broadcast Your announcement message');
      if (message.length > MAX_MESSAGE_LENGTH) {
        throw new Error('Message is too long. Maximum length: ' + MAX_MESSAGE_LENGTH + ' characters.');
      }
      await sendToSavedGroups(ctx, message, 'SENT');
    },

    broadcasttest: async ctx => {
      requireOwner(ctx);
      const custom = (ctx.args || []).join(' ').trim();
      const message = custom || '🧪 X4 broadcast test message. This is only a test from X4.';
      if (message.length > MAX_MESSAGE_LENGTH) {
        throw new Error('Message is too long. Maximum length: ' + MAX_MESSAGE_LENGTH + ' characters.');
      }
      await sendToSavedGroups(ctx, message, 'TEST');
    }
  }
};
