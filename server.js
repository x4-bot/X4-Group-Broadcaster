'use strict';

const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const PASSWORD = process.env.DASHBOARD_PASSWORD || '';
const BOT_URL = String(process.env.BOT_BROADCAST_URL || '').replace(/\/+$/, '');
const BOT_SECRET = process.env.BOT_BROADCAST_SECRET || '';
const COOKIE_NAME = 'x4_broadcaster_session';
const SESSION_MS = 12 * 60 * 60 * 1000;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      return callback(new Error('Choose a JPEG, PNG, or WebP image.'));
    }
    callback(null, true);
  }
});

if (PASSWORD.length < 12) {
  console.warn('[X4 Broadcaster] DASHBOARD_PASSWORD must be at least 12 characters.');
}
try {
  if (new URL(BOT_URL).protocol !== 'https:') throw new Error('HTTPS required');
} catch {
  console.warn('[X4 Broadcaster] Set BOT_BROADCAST_URL to the HTTPS base URL of your X4 bot.');
}
if (BOT_SECRET.length < 32) {
  console.warn('[X4 Broadcaster] BOT_BROADCAST_SECRET must be at least 32 characters.');
}

app.use(express.json({ limit: '32kb' }));

function sign(value) {
  return crypto.createHmac('sha256', PASSWORD).update(value).digest('hex');
}

function makeSession() {
  const timestamp = String(Date.now());
  return timestamp + '.' + sign(timestamp);
}

function validSession(req) {
  if (PASSWORD.length < 12) return false;
  const cookie = String(req.headers.cookie || '').split(';').map(x => x.trim())
    .find(x => x.startsWith(COOKIE_NAME + '='));
  if (!cookie) return false;
  const token = decodeURIComponent(cookie.slice(COOKIE_NAME.length + 1));
  const [timestamp, signature] = token.split('.');
  if (!timestamp || !signature || !/^\d+$/.test(timestamp)) return false;
  const age = Date.now() - Number(timestamp);
  if (age < 0 || age > SESSION_MS) return false;
  const expected = Buffer.from(sign(timestamp));
  const supplied = Buffer.from(signature);
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
}

function requireLogin(req, res, next) {
  if (!validSession(req)) return res.status(401).json({ error: 'Please log in again.' });
  next();
}

async function botRequest(route, options = {}) {
  if (!BOT_URL || !BOT_SECRET || BOT_SECRET.length < 32 || new URL(BOT_URL).protocol !== 'https:') throw new Error('The broadcaster backend is not securely configured yet.');
  const response = await fetch(BOT_URL + route, {
    ...options,
    headers: {
      ...(options.headers || {}),
      'x-broadcast-secret': BOT_SECRET
    },
    signal: AbortSignal.timeout(options.timeout || 15000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'The X4 bot returned HTTP ' + response.status + '.');
  return data;
}

app.post('/api/login', (req, res) => {
  const supplied = Buffer.from(String(req.body?.password || ''));
  const expected = Buffer.from(PASSWORD);
  const matches = PASSWORD.length >= 12 && supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
  if (!matches) return res.status(401).json({ error: 'Incorrect password.' });
  res.setHeader('Set-Cookie', COOKIE_NAME + '=' + encodeURIComponent(makeSession()) +
    '; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=' + Math.floor(SESSION_MS / 1000));
  res.json({ ok: true });
});

app.post('/api/logout', requireLogin, (_req, res) => {
  res.setHeader('Set-Cookie', COOKIE_NAME + '=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/groups', requireLogin, async (_req, res) => {
  try {
    res.json(await botRequest('/api/broadcast/groups'));
  } catch (error) {
    res.status(502).json({ error: error.message });
  }
});

app.post('/api/send', requireLogin, upload.single('image'), async (req, res) => {
  try {
    const text = String(req.body.text || '').trim();
    const link = String(req.body.link || '').trim();
    let finalText = text;
    if (link) {
      let parsed;
      try { parsed = new URL(link); } catch { return res.status(400).json({ error: 'Enter a valid website link.' }); }
      if (!['https:', 'http:'].includes(parsed.protocol)) {
        return res.status(400).json({ error: 'Only HTTP and HTTPS links are supported.' });
      }
      finalText = [text, link].filter(Boolean).join('\n');
    }
    if (finalText.length > 4000) return res.status(400).json({ error: 'Text and link must fit within 4,000 characters.' });
    if (!finalText && !req.file) return res.status(400).json({ error: 'Add a message or upload an image.' });

    let groups;
    try { groups = JSON.parse(req.body.groups || '[]'); } catch { groups = null; }
    if (!Array.isArray(groups) || !groups.length || groups.length > 100 ||
        groups.some(id => typeof id !== 'string' || !id.endsWith('@g.us'))) {
      return res.status(400).json({ error: 'Select between 1 and 100 saved groups.' });
    }

    const payload = { text: finalText, groups };
    if (req.file) {
      payload.image = {
        mimeType: req.file.mimetype,
        data: req.file.buffer.toString('base64')
      };
    }
    const result = await botRequest('/api/broadcast/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      timeout: 180000
    });
    res.json(result);
  } catch (error) {
    res.status(502).json({ error: error.message || 'Could not send the broadcast.' });
  }
});

app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.use((error, _req, res, _next) => {
  const message = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE'
    ? 'Image must be 8 MB or smaller.'
    : (error.message || 'Request failed.');
  res.status(400).json({ error: message });
});

app.listen(PORT, () => console.log('[X4 Broadcaster] dashboard listening on port ' + PORT));
