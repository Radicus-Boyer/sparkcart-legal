# SparkCoin: go-live checklist

Folders starting with `_` are not published by GitHub Pages, so this folder stays private to the repo (no secrets are in it).

## 1. Google Cloud (Google sign-in + YouTube comments)
1. console.cloud.google.com → pick or create project "SparkCart".
2. APIs & Services → Library → enable **YouTube Data API v3**.
3. OAuth consent screen → External → app name SparkCart, support email contact@sparkcart.fyi, domain sparkcart.fyi, privacy https://sparkcart.fyi/privacy.html, terms https://sparkcart.fyi/terms.html. No extra scopes (sign-in only needs openid). Publish the app.
4. Credentials → Create OAuth client ID → Web application → Authorized JavaScript origins: `https://sparkcart.fyi`, `https://www.sparkcart.fyi`. No redirect URIs. Copy the **Client ID** (public, goes in sparkcoin.js and the Worker).
5. Credentials → Create API key → Restrict key → API restrictions: YouTube Data API v3 only. This is the **YT_API_KEY** secret. Never put it in the website.

## 2. Cloudflare (sparkcart.fyi is already there)
1. Workers & Pages → D1 → Create database `sparkcoin` → Console → paste `schema.sql` → Execute.
2. Workers & Pages → Create Worker `sparkcoin-api` → Edit code → paste `worker.js` → Deploy.
3. Worker → Settings → Bindings → D1 database: variable `DB` → `sparkcoin`.
4. Settings → Variables and Secrets:
   - `GOOGLE_CLIENT_ID` (text) = client id from step 1.4
   - `YT_CHANNEL_ID` (text) = `UCOkSXnVJDc-URdE8vSELFOg`
   - `ALLOWED_ORIGINS` (text) = `https://sparkcart.fyi,https://www.sparkcart.fyi`
   - `YT_API_KEY` (**Secret**) = key from step 1.5
   - `ADMIN_SUBS` (text) = filled in at step 4
   - Never set GOOGLE_JWKS_URL, YT_API_BASE or DEV_INSECURE_COOKIE in production (test-only).
5. Settings → Trigger events → Cron `*/15 * * * *`.
6. Settings → Domains & Routes → Custom domain `api.sparkcart.fyi`.
7. Security hardening for the zone:
   - SSL/TLS → Edge Certificates → Always Use HTTPS ON, Minimum TLS 1.2.
   - Security → Bots → Bot Fight Mode ON.
   - Security → WAF → Rate limiting rule: hostname = api.sparkcart.fyi, 100 requests / 1 min per IP → Block 10 min.
   - Turn on 2-step verification on Cloudflare, Google, GitHub and the domain registrar.

## 3. Website
Put the client id in `sparkcoin.js` (`clientId`), merge branch `sparkcoin` into `main`.

## 4. Make yourself admin
Sign in on sparkcart.fyi/sparkcoin.html, copy the "Account id" shown, set it as `ADMIN_SUBS` in the Worker, redeploy. The Admin panel appears.

## Rules (in worker.js → RULES)
0.25 coin per comment (3+ words, max 3 a day, no repeats), 1 coin welcome bonus per YouTube channel ever, board post 1 coin, video request 5 coins. Rejecting refunds. Member bonuses: Admin → Give coins.

## Tested locally (wrangler dev + fake Google/YouTube)
Forged/expired/wrong-app Google tokens, alg=none, CSRF (missing header, other sites), fake sessions, stolen link codes, copy-paste and short comments, daily cap, double scans, 6 parallel spends (only 1 charged, balance never negative), double refunds, admin access by normal users, bans, oversized input, account deletion, login rate limit. All passed.
