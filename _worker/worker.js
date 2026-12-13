// SparkCoin API for sparkcart.fyi (Cloudflare Worker + D1).
// Single file, no dependencies, so it can be pasted straight into the Cloudflare dashboard.
//
// Bindings / settings (Cloudflare dashboard → Worker → Settings):
//   DB               D1 database binding (run schema.sql on it once)
//   GOOGLE_CLIENT_ID  text: OAuth "Web application" client id from Google Cloud
//   YT_API_KEY        SECRET: YouTube Data API v3 key (restricted to that API only)
//   YT_CHANNEL_ID     text: UCOkSXnVJDc-URdE8vSELFOg
//   ALLOWED_ORIGINS   text: https://sparkcart.fyi,https://www.sparkcart.fyi
//   ADMIN_SUBS        text: Google account id(s) of the owner, comma separated (shown on the page after first sign-in)
//   Cron trigger      */15 * * * *
// Dev only (never set in production): GOOGLE_JWKS_URL, YT_API_BASE, DEV_INSECURE_COOKIE

const Q = 4; // quarters per coin
const RULES = {
  commentReward: 4,        // 1 coin per good comment
  dailyCommentCap: 3,      // max 3 rewarded comments per day (3 coins)
  linkBonus: 4,            // 1 coin welcome bonus, once per YouTube channel, ever
  boardCost: 36,           // 9 coins for a Community Board post
  requestCost: 60,         // 15 coins for a custom video request
  pinCost: 8,              // 2 coins to get a comment pinned on a SparkCart video
  founderBonus: 40,        // 10 free coins for the first 100 accounts (given when they link their channel)
  founderMaxId: 100,
  chatCost: 12,            // 3 coins per chat message (the first one is free)
  chatMax: 200,            // characters per chat message
  chatEverySec: 20,        // one message per 20 seconds per user
  chatHideAtReports: 3,    // auto-hide a message after 3 different users report it
  maxPendingBoard: 2,
  maxBoardPerWeek: 3,      // pictures one person can have on a week's board (waiting + approved)
  picMaxBytes: 180000,     // decoded image size limit (the page shrinks pictures to fit)
  maxBodyPic: 300000,      // request size limit for the picture upload only
  minNote: 10, maxNote: 200,
  maxPendingRequests: 1,
  minWords: 3,
  minChars: 10,
  codeTtlMs: 48 * 3600e3,
  sessionMs: 30 * 86400e3,
  maxBody: 4096,
};
const COOKIE = '__Host-sc';
const GOOGLE_ISS = ['accounts.google.com', 'https://accounts.google.com'];
const enc = new TextEncoder();

// Creates the tables on first run, so the database needs no manual setup.
const SCHEMA = [
 "CREATE TABLE IF NOT EXISTS users (\n  id            INTEGER PRIMARY KEY AUTOINCREMENT,\n  google_sub    TEXT NOT NULL UNIQUE,          \n  display_name  TEXT,                          \n  yt_channel    TEXT UNIQUE,                   \n  link_code     TEXT UNIQUE,\n  code_expires  INTEGER,\n  linked_at     INTEGER,\n  balance       INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),\n  earned        INTEGER NOT NULL DEFAULT 0,\n  is_admin      INTEGER NOT NULL DEFAULT 0,\n  banned        INTEGER NOT NULL DEFAULT 0,\n  created_at    INTEGER NOT NULL\n)",
 "CREATE TABLE IF NOT EXISTS sessions (\n  token_hash  TEXT PRIMARY KEY,                \n  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  expires_at  INTEGER NOT NULL\n)",
 "CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)",
 "CREATE TABLE IF NOT EXISTS ledger (\n  id          INTEGER PRIMARY KEY AUTOINCREMENT,\n  user_id     INTEGER NOT NULL,\n  delta       INTEGER NOT NULL,\n  reason      TEXT NOT NULL,                   \n  ref         TEXT NOT NULL,\n  day         TEXT NOT NULL,                   \n  created_at  INTEGER NOT NULL,\n  UNIQUE (reason, ref)\n)",
 "CREATE INDEX IF NOT EXISTS ledger_user_day ON ledger(user_id, reason, day)",
 "CREATE TABLE IF NOT EXISTS comments_seen (\n  id         TEXT PRIMARY KEY,\n  channel    TEXT,\n  video      TEXT,\n  published  INTEGER,\n  text_hash  TEXT,\n  credited   INTEGER NOT NULL DEFAULT 0\n)",
 "CREATE INDEX IF NOT EXISTS comments_channel_hash ON comments_seen(channel, text_hash)",
 "CREATE TABLE IF NOT EXISTS board_posts (\n  id          INTEGER PRIMARY KEY AUTOINCREMENT,\n  user_id     INTEGER NOT NULL,\n  text        TEXT NOT NULL,\n  cost        INTEGER NOT NULL,\n  status      TEXT NOT NULL DEFAULT 'pending', \n  created_at  INTEGER NOT NULL,\n  decided_at  INTEGER\n)",
 "CREATE INDEX IF NOT EXISTS board_status ON board_posts(status, decided_at)",
 "CREATE TABLE IF NOT EXISTS video_requests (\n  id          INTEGER PRIMARY KEY AUTOINCREMENT,\n  user_id     INTEGER NOT NULL,\n  text        TEXT NOT NULL,\n  cost        INTEGER NOT NULL,\n  status      TEXT NOT NULL DEFAULT 'pending', \n  created_at  INTEGER NOT NULL,\n  decided_at  INTEGER\n)",
 "CREATE INDEX IF NOT EXISTS req_status ON video_requests(status)",
 "CREATE TABLE IF NOT EXISTS rl (\n  k      TEXT PRIMARY KEY,\n  n      INTEGER NOT NULL,\n  reset  INTEGER NOT NULL\n)",
 "CREATE TABLE IF NOT EXISTS meta (\n  k  TEXT PRIMARY KEY,\n  v  TEXT\n)",
 "CREATE TABLE IF NOT EXISTS chat_messages (\n  id          INTEGER PRIMARY KEY AUTOINCREMENT,\n  user_id     INTEGER NOT NULL,\n  text        TEXT NOT NULL,\n  paid        INTEGER NOT NULL DEFAULT 0,\n  hidden      INTEGER NOT NULL DEFAULT 0,   \n  reports     INTEGER NOT NULL DEFAULT 0,\n  created_at  INTEGER NOT NULL\n)",
 "CREATE INDEX IF NOT EXISTS chat_visible ON chat_messages(hidden, id)",
 "CREATE TABLE IF NOT EXISTS chat_reports (\n  message_id  INTEGER NOT NULL,\n  user_id     INTEGER NOT NULL,\n  created_at  INTEGER NOT NULL,\n  PRIMARY KEY (message_id, user_id)\n)",
"CREATE TABLE IF NOT EXISTS board_pics (\n  id          INTEGER PRIMARY KEY AUTOINCREMENT,\n  user_id     INTEGER NOT NULL,\n  text        TEXT NOT NULL,\n  img         TEXT NOT NULL,\n  mime        TEXT NOT NULL,\n  x           REAL NOT NULL,\n  y           REAL NOT NULL,\n  w           REAL NOT NULL,\n  week        TEXT,\n  cost        INTEGER NOT NULL,\n  status      TEXT NOT NULL DEFAULT 'pending',\n  created_at  INTEGER NOT NULL,\n  decided_at  INTEGER\n)",
 "CREATE INDEX IF NOT EXISTS pics_week ON board_pics(status, week, decided_at)",
];
let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch(SCHEMA.map(q => env.DB.prepare(q)));
  schemaReady = true;
}


// Non-secret settings. Dashboard variables with the same name override these.
// YT_API_KEY is a SECRET and is never written here.
const DEFAULTS = {
  GOOGLE_CLIENT_ID: '495330872945-chr7lkf11galgiluvmsugq637nltirf6.apps.googleusercontent.com',
  YT_CHANNEL_ID: 'UCOkSXnVJDc-URdE8vSELFOg',
  ALLOWED_ORIGINS: 'https://sparkcart.fyi,https://www.sparkcart.fyi',
  PRIVATE_MODE: '1',
  ADMIN_SUBS: '101499108652719750312',
};
const withDefaults = env => {
  const e = Object.create(env);
  for (const [k, v] of Object.entries(DEFAULTS)) if (env[k] === undefined || env[k] === '') e[k] = v;
  return e;
};

export default {
  async fetch(req, env, ctx) {
    env = withDefaults(env);
    try {
      return await route(req, env, ctx);
    } catch (e) {
      if (e instanceof HttpError) return json(req, env, { error: e.message }, e.status);
      console.log('error', e && e.stack || e);
      return json(req, env, { error: 'Something went wrong' }, 500);
    }
  },
  async scheduled(event, env, ctx) {
    env = withDefaults(env);
    ctx.waitUntil(Promise.all([scan(env), cleanup(env)]));
  },
};

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (s, m) => { throw new HttpError(s, m); };

// ---------------------------------------------------------------- routing

async function route(req, env, ctx) {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const m = req.method;

  if (m === 'OPTIONS') return preflight(req, env);
  await ensureSchema(env);

  if (m === 'POST') {
    // CSRF protection: only our own site may call write endpoints, and only with our custom header
    // (a custom header forces a CORS preflight, which other sites can't pass).
    if (!originAllowed(req, env)) fail(403, 'Origin not allowed');
    if (req.headers.get('X-SparkCart') !== '1') fail(403, 'Missing header');
  }

  const ip = req.headers.get('CF-Connecting-IP') || 'local';
  await limit(env, 'all:' + ip, 120, 60);

  if (m === 'GET' && path === '/health') return json(req, env, { ok: true });
  // PRIVATE_MODE=1: only admin accounts (ADMIN_SUBS) can sign in or see anything. For testing before launch.
  const priv = env.PRIVATE_MODE === '1';
  const pub = { '/leaderboard': () => leaderboard(env), '/board': () => board(env, url.searchParams.get('week')), '/rules': async () => publicRules() };
  if (m === 'GET' && path.startsWith('/board/img/')) return boardImage(req, env, Number(path.slice(11)), priv);
  if (m === 'GET' && pub[path]) {
    if (priv) {
      const u = await sessionUser(req, env);
      if (!u || !isAdmin(env, u)) fail(403, 'SparkCoin is private for now');
      return json(req, env, await pub[path]());
    }
    return json(req, env, await pub[path](), 200, path === '/rules' ? 300 : 30);
  }

  if (m === 'POST' && path === '/auth/google') {
    await limit(env, 'login:' + ip, 10, 60);
    return login(req, env);
  }

  const user = await sessionUser(req, env);
  if (m === 'POST' && path === '/auth/logout') return logout(req, env, user);
  if (!user) fail(401, 'Please sign in');
  if (user.banned) fail(403, 'This account is blocked');
  if (env.PRIVATE_MODE === '1' && !isAdmin(env, user)) fail(403, 'SparkCoin is private for now');

  if (m === 'GET' && path === '/me') return json(req, env, await me(env, user));
  if (m === 'POST' && path === '/link/code') { await limit(env, 'code:' + user.id, 5, 3600); return json(req, env, await newCode(env, user)); }
  if (m === 'POST' && path === '/board') { await limit(env, 'pic:' + user.id, 25, 3600); return json(req, env, await boardPost(req, env, user)); }
  if (m === 'POST' && path === '/pin') { await limit(env, 'spend:' + user.id, 30, 3600); return json(req, env, await spend(req, env, user, 'pin')); }
  if (m === 'POST' && path === '/request') { await limit(env, 'spend:' + user.id, 30, 3600); return json(req, env, await spend(req, env, user, 'request')); }
  if (m === 'POST' && path === '/me/delete') return deleteMe(req, env, user);
  if (m === 'GET' && path === '/chat') return json(req, env, await chatList(env, user, Number(url.searchParams.get('after') || 0)));
  if (m === 'POST' && path === '/chat') { await limit(env, 'chat:' + user.id, 1, RULES.chatEverySec); return json(req, env, await chatSend(req, env, user)); }
  if (m === 'POST' && path === '/chat/report') { await limit(env, 'report:' + user.id, 20, 3600); return json(req, env, await chatReport(req, env, user)); }

  if (path.startsWith('/admin/')) {
    if (!isAdmin(env, user)) fail(403, 'Admins only');
    if (m === 'GET' && path === '/admin/queue') return json(req, env, await adminQueue(env));
    if (m === 'POST' && path === '/admin/decide') return json(req, env, await adminDecide(req, env, user));
    if (m === 'POST' && path === '/admin/grant') return json(req, env, await adminGrant(req, env, user));
    if (m === 'POST' && path === '/admin/ban') return json(req, env, await adminBan(req, env));
    if (m === 'POST' && path === '/admin/scan') return json(req, env, await scan(env));
    if (m === 'GET' && path === '/admin/chat') return json(req, env, await adminChat(env));
    if (m === 'POST' && path === '/admin/chat') return json(req, env, await adminChatSet(req, env));
    if (m === 'GET' && path === '/admin/users') return json(req, env, await adminUsers(env, url.searchParams.get('q') || ''));
  }
  fail(404, 'Not found');
}

// ---------------------------------------------------------------- http helpers

function allowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || 'https://sparkcart.fyi').split(',').map(s => s.trim()).filter(Boolean);
}
function originAllowed(req, env) {
  const o = req.headers.get('Origin');
  return !!o && allowedOrigins(env).includes(o);
}
function baseHeaders(req, env, maxAge = 0) {
  const h = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store',
    'Vary': 'Origin',
  };
  if (originAllowed(req, env)) {
    h['Access-Control-Allow-Origin'] = req.headers.get('Origin');
    h['Access-Control-Allow-Credentials'] = 'true';
  }
  if (!env.DEV_INSECURE_COOKIE) h['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  return h;
}
function json(req, env, body, status = 200, maxAge = 0, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...baseHeaders(req, env, maxAge), ...extra } });
}
function preflight(req, env) {
  if (!originAllowed(req, env)) return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers: {
    ...baseHeaders(req, env),
    'Access-Control-Allow-Methods': 'GET, POST',
    'Access-Control-Allow-Headers': 'Content-Type, X-SparkCart',
    'Access-Control-Max-Age': '600',
  } });
}
async function body(req, max = RULES.maxBody) {
  const len = Number(req.headers.get('Content-Length') || 0);
  if (len > max) fail(413, 'Too big');
  const t = await req.text();
  if (t.length > max) fail(413, 'Too big');
  try { const o = JSON.parse(t || '{}'); if (o && typeof o === 'object' && !Array.isArray(o)) return o; } catch {}
  fail(400, 'Bad request');
}
function cookieHeader(env, value, maxAgeSec) {
  const secure = env.DEV_INSECURE_COOKIE ? '' : '; Secure';
  const name = env.DEV_INSECURE_COOKIE ? 'sc' : COOKIE;
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}
function readCookie(req, env) {
  const name = env.DEV_INSECURE_COOKIE ? 'sc' : COOKIE;
  const c = req.headers.get('Cookie') || '';
  for (const part of c.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

// ---------------------------------------------------------------- crypto helpers

function b64urlToBytes(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const b64urlJson = s => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));
async function sha256(s) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function randomHex(n) {
  const b = new Uint8Array(n); crypto.getRandomValues(b);
  return [...b].map(x => x.toString(16).padStart(2, '0')).join('');
}

let jwksCache = { at: 0, keys: [] };
async function googleKeys(env, force) {
  if (!force && Date.now() - jwksCache.at < 3600e3 && jwksCache.keys.length) return jwksCache.keys;
  const r = await fetch(env.GOOGLE_JWKS_URL || 'https://www.googleapis.com/oauth2/v3/certs');
  if (!r.ok) fail(503, 'Google keys unavailable');
  const j = await r.json();
  jwksCache = { at: Date.now(), keys: j.keys || [] };
  return jwksCache.keys;
}

// Verifies a Google Sign-In ID token completely on our server: signature, issuer, audience, expiry.
async function verifyGoogleToken(env, token) {
  if (typeof token !== 'string' || token.length > 4096) fail(400, 'Bad token');
  const parts = token.split('.');
  if (parts.length !== 3) fail(400, 'Bad token');
  let header, claims;
  try { header = b64urlJson(parts[0]); claims = b64urlJson(parts[1]); } catch { fail(400, 'Bad token'); }
  if (header.alg !== 'RS256' || !header.kid) fail(401, 'Bad token');
  let keys = await googleKeys(env);
  let jwk = keys.find(k => k.kid === header.kid);
  if (!jwk) { keys = await googleKeys(env, true); jwk = keys.find(k => k.kid === header.kid); }
  if (!jwk) fail(401, 'Unknown key');
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(parts[2]), enc.encode(parts[0] + '.' + parts[1]));
  if (!ok) fail(401, 'Bad signature');
  const now = Math.floor(Date.now() / 1000);
  if (!GOOGLE_ISS.includes(claims.iss)) fail(401, 'Bad issuer');
  if (!env.GOOGLE_CLIENT_ID || claims.aud !== env.GOOGLE_CLIENT_ID) fail(401, 'Bad audience');
  if (typeof claims.exp !== 'number' || claims.exp < now - 60) fail(401, 'Expired, sign in again');
  if (typeof claims.iat === 'number' && claims.iat > now + 300) fail(401, 'Bad token time');
  if (typeof claims.sub !== 'string' || !/^\d{1,40}$/.test(claims.sub)) fail(401, 'Bad subject');
  return claims;
}

// ---------------------------------------------------------------- rate limit

async function limit(env, key, max, windowSec) {
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(
    `INSERT INTO rl (k, n, reset) VALUES (?1, 1, ?2)
     ON CONFLICT(k) DO UPDATE SET
       n = CASE WHEN rl.reset <= ?3 THEN 1 ELSE rl.n + 1 END,
       reset = CASE WHEN rl.reset <= ?3 THEN ?2 ELSE rl.reset END
     RETURNING n`).bind(key, now + windowSec, now).first();
  if (row && row.n > max) fail(429, 'Slow down a bit and try again soon');
}

// ---------------------------------------------------------------- auth

async function login(req, env) {
  const b = await body(req);
  const claims = await verifyGoogleToken(env, b.credential);
  if (env.PRIVATE_MODE === '1' && !isAdmin(env, { google_sub: claims.sub, is_admin: 0 }))
    fail(403, 'SparkCoin is private for now. Your account id: ' + claims.sub);
  const now = Date.now();
  await env.DB.prepare('INSERT OR IGNORE INTO users (google_sub, created_at) VALUES (?, ?)').bind(claims.sub, now).run();
  const user = await env.DB.prepare('SELECT * FROM users WHERE google_sub = ?').bind(claims.sub).first();
  if (user.banned) fail(403, 'This account is blocked');
  const token = randomHex(32);
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256(token), user.id, now + RULES.sessionMs).run();
  return json(req, env, await me(env, user), 200, 0, { 'Set-Cookie': cookieHeader(env, token, RULES.sessionMs / 1000) });
}

async function sessionUser(req, env) {
  const token = readCookie(req, env);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  return env.DB.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`)
    .bind(await sha256(token), Date.now()).first();
}

async function logout(req, env, user) {
  const token = readCookie(req, env);
  if (token && /^[0-9a-f]{64}$/.test(token)) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  return json(req, env, { ok: true }, 200, 0, { 'Set-Cookie': cookieHeader(env, '', 0) });
}

function isAdmin(env, user) {
  if (user.is_admin) return true;
  return (env.ADMIN_SUBS || '').split(',').map(s => s.trim()).filter(Boolean).includes(user.google_sub);
}

// ---------------------------------------------------------------- reads

const today = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
const coins = q => q / Q;
const numOf = id => String(id).padStart(4, '0');
const nameOf = u => (u.display_name || 'Player') + ' #' + numOf(u.id);

function publicRules() {
  return {
    commentReward: coins(RULES.commentReward), dailyCommentCap: RULES.dailyCommentCap, linkBonus: coins(RULES.linkBonus),
    boardCost: coins(RULES.boardCost), requestCost: coins(RULES.requestCost), pinCost: coins(RULES.pinCost),
    founderBonus: coins(RULES.founderBonus), founderMaxId: RULES.founderMaxId, minWords: RULES.minWords,
    maxBoardPerWeek: RULES.maxBoardPerWeek, minNote: RULES.minNote, maxNote: RULES.maxNote, week: weekKey(),
    chatCost: coins(RULES.chatCost), chatMax: RULES.chatMax, chatEverySec: RULES.chatEverySec,
  };
}

async function me(env, user) {
  const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
  const todayCount = (await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM ledger WHERE user_id = ? AND reason = 'comment' AND day = ?").bind(u.id, today()).first()).n;
  const posts = (await env.DB.prepare('SELECT id, text, status, created_at FROM board_pics WHERE user_id = ? ORDER BY id DESC LIMIT 10').bind(u.id).all()).results;
  const requests = (await env.DB.prepare('SELECT id, text, status, created_at FROM video_requests WHERE user_id = ? ORDER BY id DESC LIMIT 10').bind(u.id).all()).results;
  const history = (await env.DB.prepare('SELECT delta, reason, created_at FROM ledger WHERE user_id = ? ORDER BY id DESC LIMIT 15').bind(u.id).all()).results
    .map(h => ({ ...h, delta: coins(h.delta) }));
  const codeLive = u.link_code && u.code_expires > Date.now();
  const chatFreeUsed = !!(await env.DB.prepare("SELECT 1 FROM ledger WHERE reason = 'chatfree' AND ref = ?").bind('chatfree:' + u.id).first());
  return {
    userId: u.id, num: numOf(u.id), chatFreeUsed,
    name: nameOf(u), linked: !!u.yt_channel, balance: coins(u.balance), earned: coins(u.earned),
    todayCount, dailyCap: RULES.dailyCommentCap,
    code: !u.yt_channel && codeLive ? u.link_code : null, codeExpires: codeLive ? u.code_expires : null,
    isAdmin: isAdmin(env, u), accountId: isAdmin(env, u) || !env.ADMIN_SUBS ? u.google_sub : undefined,
    posts, requests, history, rules: publicRules(),
  };
}

async function leaderboard(env) {
  // Anonymous: only member numbers and coin totals, never names.
  const r = await env.DB.prepare(
    'SELECT id, balance, earned, yt_channel IS NOT NULL AS linked FROM users WHERE banned = 0 ORDER BY balance DESC, earned DESC, id ASC LIMIT 200').all();
  const t = await env.DB.prepare(
    'SELECT COUNT(*) AS members, SUM(yt_channel IS NOT NULL) AS linked, SUM(balance) AS held, SUM(earned) AS earned FROM users WHERE banned = 0').first();
  return {
    members: t.members, linked: t.linked || 0, coinsHeld: coins(t.held || 0), coinsEarned: coins(t.earned || 0),
    top: r.results.map((u, i) => ({ rank: i + 1, num: numOf(u.id), balance: coins(u.balance), earned: coins(u.earned), linked: !!u.linked })),
  };
}

// The board resets every Monday 12:00 AM Toronto time. A week is named by its Monday date (YYYY-MM-DD).
function weekKey(t = Date.now()) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' }).formatToParts(new Date(t));
  const g = k => p.find(x => x.type === k).value;
  const dow = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(g('weekday'));
  return new Date(Date.UTC(+g('year'), +g('month') - 1, +g('day') - dow)).toISOString().slice(0, 10);
}

async function board(env, week) {
  const now = weekKey();
  const weeks = (await env.DB.prepare(
    "SELECT DISTINCT week FROM board_pics WHERE status = 'approved' AND week IS NOT NULL ORDER BY week DESC LIMIT 60").all()).results.map(r => r.week);
  if (!weeks.includes(now)) weeks.unshift(now);
  const wk = typeof week === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(week) && weeks.includes(week) ? week : now;
  const r = await env.DB.prepare(
    `SELECT b.id, b.text, b.x, b.y, b.w, b.decided_at, u.display_name, u.id AS uid FROM board_pics b JOIN users u ON u.id = b.user_id
     WHERE b.status = 'approved' AND b.week = ? AND u.banned = 0 ORDER BY b.decided_at ASC, b.id ASC LIMIT 200`).bind(wk).all();
  return { week: wk, current: now, weeks,
    pics: r.results.map(p => ({ id: p.id, note: p.text, x: p.x, y: p.y, w: p.w, at: p.decided_at, name: nameOf({ id: p.uid, display_name: p.display_name }) })) };
}

async function boardImage(req, env, id, priv) {
  if (!Number.isInteger(id) || id < 1) fail(404, 'Not found');
  const row = await env.DB.prepare('SELECT user_id, img, mime, status FROM board_pics WHERE id = ?').bind(id).first();
  if (!row) fail(404, 'Not found');
  let user = null;
  if (priv || row.status !== 'approved') {
    user = await sessionUser(req, env);
    if (!user || user.banned) fail(403, 'Not allowed');
    if (!isAdmin(env, user) && (priv || user.id !== row.user_id)) fail(403, 'Not allowed');
  }
  const bin = atob(row.img); const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, { headers: {
    ...baseHeaders(req, env, row.status === 'approved' && !priv ? 300 : 0),
    'Content-Type': row.mime,
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cross-Origin-Resource-Policy': 'cross-site',
  } });
}

// ---------------------------------------------------------------- linking

const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
async function newCode(env, user) {
  if (user.yt_channel) fail(400, 'Your YouTube channel is already linked');
  for (let i = 0; i < 5; i++) {
    const b = new Uint8Array(6); crypto.getRandomValues(b);
    const code = 'SPARK-' + [...b].map(x => CODE_ABC[x % CODE_ABC.length]).join('');
    const r = await env.DB.prepare('UPDATE users SET link_code = ?, code_expires = ? WHERE id = ? AND yt_channel IS NULL')
      .bind(code, Date.now() + RULES.codeTtlMs, user.id).run().catch(() => null);
    if (r && r.meta.changes === 1) return { code, codeExpires: Date.now() + RULES.codeTtlMs };
  }
  fail(500, 'Try again');
}

// ---------------------------------------------------------------- spending

const LINKY = /(https?:|www\.|\b[a-z0-9-]+\.(com|net|org|gg|io|xyz|ru|ly|me|co|tv|app|link|fyi|site|shop|store)\b|discord|t\.me|@[a-z0-9_]{3,})/i;
function cleanText(t, min, max) {
  if (typeof t !== 'string') fail(400, 'Write something first');
  t = t.normalize('NFKC').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (t.length < min) fail(400, `Write at least ${min} characters`);
  if (t.length > max) fail(400, `Keep it under ${max} characters`);
  if (LINKY.test(t)) fail(400, 'No links, @handles or websites please');
  return t;
}

async function spend(req, env, user, kind) {
  const b = await body(req);
  const isBoard = false;
  const isPin = kind === 'pin';
  const text = (isPin ? '[PIN] ' : '') + cleanText(b.text, 10, 300);
  const cost = isPin ? RULES.pinCost : RULES.requestCost;
  const table = 'video_requests';
  if (!user.yt_channel && !isAdmin(env, user)) fail(400, 'Link your YouTube channel first');
  const pending = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?1 AND status = 'pending' AND (text LIKE '[PIN] %') = ?2`).bind(user.id, isPin ? 1 : 0).first()).n;
  if (pending >= (isBoard ? RULES.maxPendingBoard : RULES.maxPendingRequests)) fail(400, 'You already have one waiting for approval');
  const now = Date.now();
  const ref = kind + ':' + user.id + ':' + now + ':' + randomHex(4);
  // One transaction: take the coins only if the balance covers it, then record the item and the ledger line
  // only if the coins were actually taken (changes() = 1). Two clicks at once can never overspend.
  const res = await env.DB.batch([
    env.DB.prepare('UPDATE users SET balance = balance - ?1 WHERE id = ?2 AND balance >= ?1 AND banned = 0').bind(cost, user.id),
    env.DB.prepare(`INSERT INTO ${table} (user_id, text, cost, status, created_at) SELECT ?1, ?2, ?3, 'pending', ?4 WHERE changes() = 1`)
      .bind(user.id, text, cost, now),
    env.DB.prepare('INSERT INTO ledger (user_id, delta, reason, ref, day, created_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE changes() = 1')
      .bind(user.id, -cost, kind, ref, today(now), now),
  ]);
  if (res[0].meta.changes !== 1) fail(402, `You need ${coins(cost)} SparkCoin for that`);
  return { ok: true, message: isPin ? 'Sent! We will pin it once approved.' : 'Request sent! We will review it soon.', me: await me(env, user) };
}

// Looks at the first bytes to confirm a real image (the page re-encodes pictures, but never trust the page).
function sniffImage(b) {
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}
const clampNum = (v, lo, hi) => { v = Number(v); if (!Number.isFinite(v)) fail(400, 'Bad placement'); return Math.round(Math.min(hi, Math.max(lo, v)) * 10) / 10; };

async function boardPost(req, env, user) {
  const b = await body(req, RULES.maxBodyPic);
  const note = cleanText(b.note, RULES.minNote, RULES.maxNote);
  const x = clampNum(b.x, -20, 100), y = clampNum(b.y, -20, 100), w = clampNum(b.w, 8, 70);
  const m = typeof b.image === 'string' && b.image.match(/^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+\/]+={0,2})$/);
  if (!m) fail(400, 'Choose a picture first');
  let bytes;
  try { const bin = atob(m[1]); bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); } catch { fail(400, 'Bad picture'); }
  if (bytes.length < 200) fail(400, 'Bad picture');
  if (bytes.length > RULES.picMaxBytes) fail(413, 'Picture is too big');
  const mime = sniffImage(bytes);
  if (!mime) fail(400, 'Only JPG, PNG or WebP pictures');
  if (!user.yt_channel && !isAdmin(env, user)) fail(400, 'Link your YouTube channel first');
  const wk = weekKey();
  const pending = (await env.DB.prepare("SELECT COUNT(*) AS n FROM board_pics WHERE user_id = ? AND status = 'pending'").bind(user.id).first()).n;
  if (pending >= RULES.maxPendingBoard) fail(400, 'You already have pictures waiting for approval');
  const startOfWeek = Date.parse(wk + 'T00:00:00Z') + 5 * 3600e3;
  const thisWeek = (await env.DB.prepare("SELECT COUNT(*) AS n FROM board_pics WHERE user_id = ? AND status IN ('pending','approved') AND (week = ? OR (week IS NULL AND created_at >= ?))").bind(user.id, wk, startOfWeek).first()).n;
  if (thisWeek >= RULES.maxBoardPerWeek) fail(400, `Up to ${RULES.maxBoardPerWeek} pictures per person each week`);
  const now = Date.now(), cost = RULES.boardCost;
  const ref = 'board:' + user.id + ':' + now + ':' + randomHex(4);
  const res = await env.DB.batch([
    env.DB.prepare('UPDATE users SET balance = balance - ?1 WHERE id = ?2 AND balance >= ?1 AND banned = 0').bind(cost, user.id),
    env.DB.prepare("INSERT INTO board_pics (user_id, text, img, mime, x, y, w, cost, status, created_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'pending', ?9 WHERE changes() = 1")
      .bind(user.id, note, m[1], mime, x, y, w, cost, now),
    env.DB.prepare('INSERT INTO ledger (user_id, delta, reason, ref, day, created_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE changes() = 1')
      .bind(user.id, -cost, 'board', ref, today(now), now),
  ]);
  if (res[0].meta.changes !== 1) fail(402, `You need ${coins(cost)} SparkCoin for that`);
  return { ok: true, message: 'Sent! Your picture goes on this week’s board once we approve it.', me: await me(env, user) };
}

async function deleteMe(req, env, user) {
  const b = await body(req);
  if (b.confirm !== 'DELETE') fail(400, 'Type DELETE to confirm');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM board_pics WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM video_requests WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM chat_messages WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM chat_reports WHERE user_id = ?').bind(user.id),
    // keep link-bonus lines (no personal data, only the channel id) so a deleted account can't farm the bonus again
    env.DB.prepare("DELETE FROM ledger WHERE user_id = ? AND reason NOT IN ('link')").bind(user.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
  ]);
  return json(req, env, { ok: true }, 200, 0, { 'Set-Cookie': cookieHeader(env, '', 0) });
}


// ---------------------------------------------------------------- chat

// Blocks swearing, slurs, sexual words, personal info (emails, phone numbers, addresses, ages) and links.
const BAD_WORDS = /\b(f+[\W_]*[u*@#v]?[\W_]*c+[\W_]*k+\w*|fk+|fck\w*|sh+[\W_]*[i1!*]+[\W_]*t+\w*|b+[\W_]*[i1!*]+[\W_]*t+[\W_]*c+[\W_]*h+\w*|c+[\W_]*[u*]+[\W_]*n+[\W_]*t+\w*|d+[\W_]*[i1!*]+[\W_]*c+[\W_]*k+\w*|p+u+s+s+y+|a+s+s+h+o+l+e+\w*|bastard|wh+o+r+e+|slut\w*|n+[\W_]*[i1!*]+[\W_]*g+[\W_]*g+\w*|f+[\W_]*[a@4]+[\W_]*g+\w*|retard\w*|tranny|kys|kill\s*your\s*self|sex\w*|porn\w*|nude\w*|nudes|horny|rape\w*|naked)\b/i;
const PERSONAL = /([\w.+-]+@[\w-]+\.\w+|\b(\+?\d[\s.-]?){9,}\b|\b\d{1,5}\s+\w+\s+(street|st|avenue|ave|road|rd|drive|dr|lane|ln|blvd|court|crt)\b|\b(i'?m|im|i am)\s*\d{1,2}\s*(yo|y\/o|years?|yrs?)\b|\bage\s*:?\s*\d{1,2}\b|\b(snap(chat)?|insta(gram)?|ig|discord|whatsapp|telegram|kik)\s*[:@]|\b(add|dm|text|call)\s+me\b|\bmy\s+(address|number|school)\b)/i;
function chatFilter(t) {
  const flat = t.normalize('NFKC').replace(/[0@]/g, 'o').replace(/[1!|]/g, 'i').replace(/3/g, 'e').replace(/[4]/g, 'a').replace(/[5$]/g, 's').replace(/[*_.\-]/g, '');
  if (BAD_WORDS.test(t) || BAD_WORDS.test(flat)) fail(400, 'Keep it friendly. That message has a word we don\'t allow.');
  if (PERSONAL.test(t)) fail(400, 'For your safety, no emails, phone numbers, addresses, ages or social media handles.');
  if (/(.)\1{6,}/.test(t)) fail(400, 'Too many repeated letters');
  const letters = t.replace(/[^\p{L}]/gu, '');
  if (letters.length > 12 && letters === letters.toUpperCase()) fail(400, 'Please don\'t shout (all caps)');
}

async function chatList(env, user, after) {
  const rows = (await env.DB.prepare(
    `SELECT c.id, c.text, c.created_at, c.user_id, u.display_name FROM chat_messages c JOIN users u ON u.id = c.user_id
     WHERE c.hidden = 0 AND u.banned = 0 AND c.id > ? ORDER BY c.id DESC LIMIT 60`).bind(Number.isFinite(after) ? after : 0).all()).results.reverse();
  return { messages: rows.map(r => ({ id: r.id, text: r.text, at: r.created_at, name: nameOf({ id: r.user_id, display_name: r.display_name }), mine: r.user_id === user.id })) };
}

async function chatSend(req, env, user) {
  const b = await body(req);
  const text = cleanText(b.text, 1, RULES.chatMax);
  chatFilter(text);
  if (!user.yt_channel && !isAdmin(env, user)) fail(400, 'Link your YouTube channel first');
  const now = Date.now();
  // 1) Free first message: the ledger line 'chatfree:<user>' can only ever be inserted once.
  const free = await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO ledger (user_id, delta, reason, ref, day, created_at) VALUES (?1, 0, 'chatfree', ?2, ?3, ?4)")
      .bind(user.id, 'chatfree:' + user.id, today(now), now),
    env.DB.prepare('INSERT INTO chat_messages (user_id, text, paid, created_at) SELECT ?1, ?2, 0, ?3 WHERE changes() = 1').bind(user.id, text, now),
  ]);
  if (free[0].meta.changes === 1) return { ok: true, free: true, message: 'Sent! That was your free message. The next ones cost ' + coins(RULES.chatCost) + ' coins.', me: await me(env, user) };
  // 2) Paid message: take the coins only if the balance covers it.
  const ref = 'chat:' + user.id + ':' + now + ':' + randomHex(4);
  const paid = await env.DB.batch([
    env.DB.prepare('UPDATE users SET balance = balance - ?1 WHERE id = ?2 AND balance >= ?1 AND banned = 0').bind(RULES.chatCost, user.id),
    env.DB.prepare('INSERT INTO chat_messages (user_id, text, paid, created_at) SELECT ?1, ?2, ?3, ?4 WHERE changes() = 1').bind(user.id, text, RULES.chatCost, now),
    env.DB.prepare("INSERT INTO ledger (user_id, delta, reason, ref, day, created_at) SELECT ?1, ?2, 'chat', ?3, ?4, ?5 WHERE changes() = 1")
      .bind(user.id, -RULES.chatCost, ref, today(now), now),
  ]);
  if (paid[0].meta.changes !== 1) fail(402, `A chat message costs ${coins(RULES.chatCost)} SparkCoin`);
  return { ok: true, free: false, message: 'Sent!', me: await me(env, user) };
}

async function chatReport(req, env, user) {
  const b = await body(req);
  const id = Number(b.id);
  if (!Number.isInteger(id) || id < 1) fail(400, 'Bad message');
  const res = await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO chat_reports (message_id, user_id, created_at) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM chat_messages WHERE id = ?1 AND user_id <> ?2)')
      .bind(id, user.id, Date.now()),
    env.DB.prepare('UPDATE chat_messages SET reports = reports + 1, hidden = CASE WHEN reports + 1 >= ?2 THEN 2 ELSE hidden END WHERE id = ?1 AND changes() = 1')
      .bind(id, RULES.chatHideAtReports),
  ]);
  return { ok: true, counted: res[0].meta.changes === 1 };
}

async function adminChat(env) {
  const rows = (await env.DB.prepare(
    `SELECT c.id, c.text, c.created_at, c.hidden, c.reports, c.user_id, u.display_name FROM chat_messages c JOIN users u ON u.id = c.user_id
     ORDER BY (c.hidden = 2) DESC, c.reports DESC, c.id DESC LIMIT 80`).all()).results;
  return { messages: rows.map(r => ({ id: r.id, text: r.text, at: r.created_at, hidden: r.hidden, reports: r.reports, userId: r.user_id, name: nameOf({ id: r.user_id, display_name: r.display_name }) })) };
}

async function adminChatSet(req, env) {
  const b = await body(req);
  const id = Number(b.id);
  if (!Number.isInteger(id)) fail(400, 'Bad message');
  await env.DB.prepare('UPDATE chat_messages SET hidden = ? WHERE id = ?').bind(b.hidden ? 1 : 0, id).run();
  return adminChat(env);
}

// ---------------------------------------------------------------- admin

async function adminQueue(env) {
  const q = async table => (await env.DB.prepare(
    `SELECT t.id, t.text, t.cost, t.status, t.created_at, u.id AS uid, u.display_name, u.balance
     FROM ${table} t JOIN users u ON u.id = t.user_id WHERE t.status IN ('pending','approved') ORDER BY t.status DESC, t.id ASC LIMIT 100`).all()).results
    .map(r => ({ id: r.id, text: r.text, cost: coins(r.cost), status: r.status, at: r.created_at, userId: r.uid, name: nameOf({ id: r.uid, display_name: r.display_name }) }));
  const stats = await env.DB.prepare(
    'SELECT COUNT(*) AS users, SUM(yt_channel IS NOT NULL) AS linked, SUM(balance) AS coins FROM users').first();
  const lastScan = await env.DB.prepare("SELECT v FROM meta WHERE k = 'last_scan_report'").first();
  return { board: await q('board_pics'), requests: await q('video_requests'),
    stats: { users: stats.users, linked: stats.linked || 0, coinsOut: coins(stats.coins || 0) },
    lastScan: lastScan ? JSON.parse(lastScan.v) : null };
}

async function adminDecide(req, env, admin) {
  const b = await body(req);
  const table = b.kind === 'board' ? 'board_pics' : b.kind === 'request' ? 'video_requests' : fail(400, 'Bad kind');
  const id = Number(b.id);
  if (!Number.isInteger(id) || id < 1) fail(400, 'Bad id');
  const action = b.action;
  const now = Date.now();
  if (action === 'approve') {
    const r = b.kind === 'board'
      ? await env.DB.prepare("UPDATE board_pics SET status = 'approved', decided_at = ?, week = ? WHERE id = ? AND status = 'pending'").bind(now, weekKey(now), id).run()
      : await env.DB.prepare(`UPDATE ${table} SET status = 'approved', decided_at = ? WHERE id = ? AND status = 'pending'`).bind(now, id).run();
    if (r.meta.changes !== 1) fail(409, 'Already decided');
  } else if (action === 'done' && b.kind === 'request') {
    const r = await env.DB.prepare(`UPDATE video_requests SET status = 'done', decided_at = ? WHERE id = ? AND status = 'approved'`).bind(now, id).run();
    if (r.meta.changes !== 1) fail(409, 'Not approved yet');
  } else if (action === 'reject' || action === 'remove') {
    // reject (pending) refunds the coins; remove (already approved board post) takes it down without a refund
    const from = action === 'reject' ? 'pending' : 'approved';
    const row = await env.DB.prepare(`SELECT user_id, cost FROM ${table} WHERE id = ? AND status = ?`).bind(id, from).first();
    if (!row) fail(409, 'Already decided');
    const stmts = [env.DB.prepare(`UPDATE ${table} SET status = 'rejected', decided_at = ?1 WHERE id = ?2 AND status = ?3`).bind(now, id, from)];
    if (action === 'reject') {
      stmts.push(
        env.DB.prepare('INSERT INTO ledger (user_id, delta, reason, ref, day, created_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE changes() = 1')
          .bind(row.user_id, row.cost, 'refund', b.kind + ':' + id, today(now), now),
        env.DB.prepare('UPDATE users SET balance = balance + ?1 WHERE id = ?2 AND changes() = 1').bind(row.cost, row.user_id));
    }
    const res = await env.DB.batch(stmts);
    if (res[0].meta.changes !== 1) fail(409, 'Already decided');
  } else fail(400, 'Bad action');
  return { ok: true, queue: await adminQueue(env) };
}

async function adminGrant(req, env, admin) {
  const b = await body(req);
  const userId = Number(b.userId);
  const amount = Math.round(Number(b.coins) * Q);
  if (!Number.isInteger(userId) || !Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 100 * Q) fail(400, 'Grant between -100 and 100 coins');
  const note = String(b.note || 'grant').slice(0, 60).replace(/[^\w .:-]/g, '');
  const now = Date.now();
  const res = await env.DB.batch([
    env.DB.prepare('UPDATE users SET balance = balance + ?1, earned = earned + MAX(?1, 0) WHERE id = ?2 AND balance + ?1 >= 0').bind(amount, userId),
    env.DB.prepare('INSERT INTO ledger (user_id, delta, reason, ref, day, created_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE changes() = 1')
      .bind(userId, amount, 'grant', `grant:${admin.id}:${now}:${note}`, today(now), now),
  ]);
  if (res[0].meta.changes !== 1) fail(400, 'User not found or balance would go below zero');
  return { ok: true };
}

async function adminBan(req, env) {
  const b = await body(req);
  const userId = Number(b.userId);
  if (!Number.isInteger(userId)) fail(400, 'Bad user');
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET banned = ? WHERE id = ? AND is_admin = 0').bind(b.banned ? 1 : 0, userId),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND ?2 = 1').bind(userId, b.banned ? 1 : 0),
  ]);
  return { ok: true };
}

async function adminUsers(env, q) {
  q = String(q).slice(0, 40);
  const r = await env.DB.prepare(
    `SELECT id, display_name, balance, earned, banned, yt_channel IS NOT NULL AS linked FROM users
     WHERE (?1 = '' OR display_name LIKE '%' || ?1 || '%' OR CAST(id AS TEXT) = ?1) ORDER BY earned DESC LIMIT 50`).bind(q).all();
  return { users: r.results.map(u => ({ id: u.id, name: nameOf(u), balance: coins(u.balance), earned: coins(u.earned), banned: !!u.banned, linked: !!u.linked })) };
}

// ---------------------------------------------------------------- YouTube comment scanner

async function scan(env) {
  if (!env.YT_API_KEY || !env.YT_CHANNEL_ID) return { skipped: 'YouTube not configured' };
  const base = env.YT_API_BASE || 'https://www.googleapis.com/youtube/v3';
  const now = Date.now();
  const lastRow = await env.DB.prepare("SELECT v FROM meta WHERE k = 'last_scan_ts'").first();
  const since = (lastRow ? Number(lastRow.v) : now - 2 * 3600e3) - 15 * 60e3; // 15 min overlap; dupes are ignored
  const report = { at: now, seen: 0, linked: 0, credited: 0, skipped: 0, pages: 0 };
  let pageToken = '', newest = lastRow ? Number(lastRow.v) : now - 2 * 3600e3, done = false;
  const found = [];
  while (!done && report.pages < 10) {
    const u = new URL(base + '/commentThreads');
    u.searchParams.set('part', 'snippet');
    u.searchParams.set('allThreadsRelatedToChannelId', env.YT_CHANNEL_ID);
    u.searchParams.set('maxResults', '100');
    u.searchParams.set('order', 'time');
    u.searchParams.set('textFormat', 'plainText');
    u.searchParams.set('key', env.YT_API_KEY);
    if (pageToken) u.searchParams.set('pageToken', pageToken);
    const r = await fetch(u.toString());
    if (!r.ok) { report.error = 'YouTube API ' + r.status; break; }
    const j = await r.json();
    report.pages++;
    for (const item of j.items || []) {
      const top = item.snippet && item.snippet.topLevelComment;
      if (!top || !top.snippet) continue;
      const s = top.snippet;
      const published = Date.parse(s.publishedAt);
      if (!(published > since)) { done = true; break; }
      found.push({
        id: String(top.id), channel: s.authorChannelId && s.authorChannelId.value, name: s.authorDisplayName,
        text: String(s.textOriginal || s.textDisplay || ''), video: s.videoId || item.snippet.videoId, published,
      });
    }
    pageToken = j.nextPageToken;
    if (!pageToken) break;
  }
  // Oldest first, always. The first person to post a link code is its real owner, so a copycat who pastes
  // someone else's code later can never steal the link, and comments made after linking get counted.
  found.sort((a, b) => a.published - b.published || (a.id < b.id ? -1 : 1));
  for (const c of found) {
    newest = Math.max(newest, c.published);
    report.seen++;
    const result = await handleComment(env, c);
    report[result] = (report[result] || 0) + 1;
  }
  await env.DB.batch([
    env.DB.prepare("INSERT INTO meta (k, v) VALUES ('last_scan_ts', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(String(newest)),
    env.DB.prepare("INSERT INTO meta (k, v) VALUES ('last_scan_report', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(JSON.stringify(report)),
  ]);
  return report;
}

function cleanName(n) {
  n = String(n || '').normalize('NFKC').replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 40);
  return n || null;
}

async function handleComment(env, c) {
  if (!c.channel || !c.id || c.channel === env.YT_CHANNEL_ID) return 'skipped';
  const norm = c.text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const hash = await sha256(norm);
  const ins = await env.DB.prepare('INSERT OR IGNORE INTO comments_seen (id, channel, video, published, text_hash) VALUES (?, ?, ?, ?, ?)')
    .bind(c.id, c.channel, c.video || null, c.published, hash).run();
  if (ins.meta.changes !== 1) return 'skipped'; // already handled
  const day = today(c.published);
  const now = Date.now();

  // 1) Link code comment: connects this YouTube channel to the site account that owns the code.
  const code = (c.text.toUpperCase().match(/SPARK-[A-Z0-9]{6}/) || [])[0];
  if (code) {
    const owner = await env.DB.prepare('SELECT id FROM users WHERE link_code = ?1 AND code_expires > ?2 AND code_expires - ?3 <= ?2 + 120000 AND yt_channel IS NULL AND banned = 0')
      .bind(code, c.published, RULES.codeTtlMs).first();
    const taken = await env.DB.prepare('SELECT id FROM users WHERE yt_channel = ?').bind(c.channel).first();
    if (!owner || taken) return 'skipped';
    const res = await env.DB.batch([
      env.DB.prepare('UPDATE users SET yt_channel = ?1, display_name = ?2, link_code = NULL, code_expires = NULL, linked_at = ?3 WHERE id = ?4 AND yt_channel IS NULL')
        .bind(c.channel, cleanName(c.name), c.published, owner.id),
      env.DB.prepare('INSERT OR IGNORE INTO ledger (user_id, delta, reason, ref, day, created_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE changes() = 1')
        .bind(owner.id, RULES.linkBonus, 'link', c.channel, day, now),
      env.DB.prepare('UPDATE users SET balance = balance + ?1, earned = earned + ?1 WHERE id = ?2 AND changes() = 1').bind(RULES.linkBonus, owner.id),
      env.DB.prepare('INSERT OR IGNORE INTO ledger (user_id, delta, reason, ref, day, created_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE changes() = 1 AND ?1 <= ?7')
        .bind(owner.id, RULES.founderBonus, 'founder', 'founder:' + owner.id, day, now, env.FOUNDER_MAX_ID !== undefined ? Number(env.FOUNDER_MAX_ID) : RULES.founderMaxId),
      env.DB.prepare('UPDATE users SET balance = balance + ?1, earned = earned + ?1 WHERE id = ?2 AND changes() = 1').bind(RULES.founderBonus, owner.id),
    ]);
    return res[0].meta.changes === 1 ? 'linked' : 'skipped';
  }

  // 2) Normal comment from a linked channel: 0.25 coin if it passes the anti-spam rules.
  const user = await env.DB.prepare('SELECT id, linked_at, banned FROM users WHERE yt_channel = ?').bind(c.channel).first();
  if (!user || user.banned || c.published < user.linked_at) return 'skipped';
  if (cleanName(c.name)) await env.DB.prepare('UPDATE users SET display_name = ? WHERE id = ?').bind(cleanName(c.name), user.id).run();
  const words = norm.split(' ').filter(w => /[\p{L}\p{N}]{2,}/u.test(w));
  if (words.length < RULES.minWords || norm.replace(/[^\p{L}\p{N}]/gu, '').length < RULES.minChars) return 'skipped';
  if (new Set(words).size < Math.min(3, words.length)) return 'skipped'; // "lol lol lol"
  const dupe = await env.DB.prepare('SELECT 1 FROM comments_seen WHERE channel = ? AND text_hash = ? AND credited = 1 LIMIT 1').bind(c.channel, hash).first();
  if (dupe) return 'skipped';
  const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM ledger WHERE user_id = ? AND reason = 'comment' AND day = ?").bind(user.id, day).first()).n;
  if (n >= RULES.dailyCommentCap) return 'skipped';
  const res = await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO ledger (user_id, delta, reason, ref, day, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(user.id, RULES.commentReward, 'comment', c.id, day, now),
    env.DB.prepare('UPDATE users SET balance = balance + ?1, earned = earned + ?1 WHERE id = ?2 AND changes() = 1').bind(RULES.commentReward, user.id),
    env.DB.prepare('UPDATE comments_seen SET credited = 1 WHERE id = ?1 AND changes() = 1').bind(c.id),
  ]);
  return res[0].meta.changes === 1 ? 'credited' : 'skipped';
}

async function cleanup(env) {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM rl WHERE reset < ?').bind(Math.floor(now / 1000) - 3600),
    env.DB.prepare('DELETE FROM comments_seen WHERE published < ? AND credited = 0').bind(now - 30 * 86400e3),
  ]);
}
