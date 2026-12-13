// SparkCoin page. Everything users write is shown with textContent, never as HTML.
(() => {
  'use strict';
  const CFG = {
    api: 'https://api.sparkcart.fyi',
    // Google Cloud → APIs & Services → Credentials → OAuth client (Web application).
    // Public value, safe to publish. Empty = the page shows "launching soon".
    clientId: '495330872945-chr7lkf11galgiluvmsugq637nltirf6.apps.googleusercontent.com',
  };

  const $ = id => document.getElementById(id);
  function el(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'class') e.className = v;
      else if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) e.append(kid instanceof Node ? kid : String(kid));
    return e;
  }
  const fmt = n => (Math.round(n * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const plural = (n, w) => fmt(n) + ' ' + w + (n === 1 ? '' : 's');
  const when = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  async function api(path, body) {
    const opt = { credentials: 'include', headers: {} };
    if (body !== undefined) {
      opt.method = 'POST';
      opt.headers['Content-Type'] = 'application/json';
      opt.headers['X-SparkCart'] = '1';
      opt.body = JSON.stringify(body);
    }
    let r;
    try { r = await fetch(CFG.api + path, opt); } catch { throw new Error('Can’t reach SparkCoin right now. Try again in a minute.'); }
    let j = {};
    try { j = await r.json(); } catch {}
    if (!r.ok) { const e = new Error(j.error || 'Something went wrong'); e.status = r.status; throw e; }
    return j;
  }

  let me = null;

  // ------------------------------------------------------------ public lists
  async function loadPublic() {
    try {
      const [b, l] = await Promise.all([api('/board'), api('/leaderboard')]);
      const board = $('board'); board.replaceChildren();
      if (!b.posts.length) board.append(el('li', { class: 'muted' }, 'No posts yet. Be the first!'));
      for (const p of b.posts) board.append(el('li', {}, el('b', {}, p.name + ' · ' + when(p.at)), p.text));
      const lead = $('leader'); lead.replaceChildren();
      if (!l.top.length) lead.append(el('li', { class: 'muted' }, 'Nobody yet. Comment on a video to get on here!'));
      for (const u of l.top) lead.append(el('li', {}, el('span', {}, u.rank + '. ' + u.name), el('span', {}, plural(u.earned, 'coin'))));
    } catch (e) {
      $('board').replaceChildren(el('li', { class: 'muted' }, e.message));
      $('leader').replaceChildren(el('li', { class: 'muted' }, e.message));
    }
  }

  function applyRules(r) {
    if (!r) return;
    const set = (cls, txt) => document.querySelectorAll('.' + cls).forEach(n => { n.textContent = txt; });
    set('r-link', plural(r.linkBonus, 'SparkCoin')); set('r-comment', fmt(r.commentReward));
    set('r-cap', r.dailyCommentCap); set('r-words', r.minWords);
    set('r-board', fmt(r.boardCost)); set('r-request', fmt(r.requestCost));
    set('r-board-p', plural(r.boardCost, 'coin')); set('r-request-p', plural(r.requestCost, 'coin'));
  }

  // ------------------------------------------------------------ account box
  function renderSignedOut(msg) {
    me = null;
    const box = $('account'); box.replaceChildren(el('h2', {}, 'Your account'));
    box.append(el('p', {}, 'Sign in to see your coins and link your YouTube channel.'));
    const slot = el('div', { id: 'gbtn' }); box.append(slot);
    if (msg) box.append(el('p', { class: 'msg err' }, msg));
    $('spend-band').hidden = true; $('admin').hidden = true;
    if (window.google && google.accounts && google.accounts.id) {
      google.accounts.id.renderButton(slot, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with' });
    }
  }

  function renderMe(m) {
    me = m; applyRules(m.rules);
    const box = $('account'); box.replaceChildren(el('h2', {}, 'Hi, ' + m.name));
    box.append(el('p', { class: 'balance' }, fmt(m.balance), ' ', el('small', {}, 'SparkCoin')));
    box.append(el('p', { class: 'muted small' }, plural(m.earned, 'coin') + ' earned all time'));

    if (!m.linked) {
      box.append(el('h3', {}, 'Link your YouTube channel'));
      if (m.code) {
        const out = el('output', {}, m.code);
        const copy = el('button', { class: 'btn ghost small', type: 'button', on: { click: async () => {
          try { await navigator.clipboard.writeText(m.code); copy.textContent = 'Copied!'; } catch { copy.textContent = 'Select and copy it'; }
        } } }, 'Copy');
        box.append(el('p', {}, 'Post this code as a comment on any SparkCart YouTube video:'),
          el('div', { class: 'code' }, out, copy),
          el('p', { class: 'muted small' }, 'Your channel links within about 15 minutes. The code works for 48 hours and only once. If someone else copies it, it still links to whoever posted it first, so post it yourself before sharing it anywhere.'));
      } else {
        box.append(el('p', {}, 'Get a code, then post it as a comment on any SparkCart video.'),
          el('button', { class: 'btn spark', type: 'button', on: { click: getCode } }, 'Get my code'));
      }
    } else {
      box.append(el('p', {}, 'Today: ' + m.todayCount + ' of ' + m.dailyCap + ' comments counted.'));
    }

    if (m.history && m.history.length) {
      const labels = { comment: 'Comment', link: 'Welcome bonus', board: 'Board post', request: 'Video request', refund: 'Refund', grant: 'Bonus from SparkCart' };
      box.append(el('details', {}, el('summary', {}, 'Coin history'),
        el('ul', { class: 'hist' }, m.history.map(h => el('li', {}, (h.delta > 0 ? '+' : '') + fmt(h.delta) + ' · ' + (labels[h.reason] || h.reason) + ' · ' + when(h.created_at))))));
    }
    const mine = [...(m.posts || []).map(p => ['Board', p]), ...(m.requests || []).map(p => ['Request', p])];
    if (mine.length) {
      box.append(el('details', {}, el('summary', {}, 'My posts and requests'),
        el('ul', { class: 'hist' }, mine.map(([k, p]) => el('li', {}, k + ' (' + p.status + '): ' + p.text)))));
    }
    if (m.isAdmin && m.accountId) box.append(el('p', { class: 'muted small' }, 'Admin account id: ' + m.accountId));
    else if (m.accountId) box.append(el('p', { class: 'muted small' }, 'Account id: ' + m.accountId));

    box.append(el('div', { class: 'row-btns' },
      el('button', { class: 'btn ghost small', type: 'button', on: { click: signOut } }, 'Sign out'),
      el('button', { class: 'btn ghost small', type: 'button', on: { click: deleteAccount } }, 'Delete my account')));

    $('spend-band').hidden = !m.linked;
    $('admin').hidden = !m.isAdmin;
    if (m.isAdmin) loadAdmin();
  }

  async function refreshMe() {
    try { renderMe(await api('/me')); }
    catch (e) { if (e.status === 401 || e.status === 403) renderSignedOut(e.status === 403 ? e.message : ''); else renderSignedOut(e.message); }
  }

  async function onGoogle(resp) {
    try { renderMe(await api('/auth/google', { credential: resp.credential })); loadPublic(); }
    catch (e) { renderSignedOut(e.message); }
  }
  async function getCode() {
    try { await api('/link/code', {}); await refreshMe(); } catch (e) { alertIn($('account'), e.message); }
  }
  async function signOut() {
    try { await api('/auth/logout', {}); } catch {}
    if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
    renderSignedOut();
  }
  async function deleteAccount() {
    const t = window.prompt('This deletes your SparkCoin account, coins and posts forever. Type DELETE to confirm.');
    if (t !== 'DELETE') return;
    try { await api('/me/delete', { confirm: 'DELETE' }); renderSignedOut('Your account was deleted.'); loadPublic(); }
    catch (e) { alertIn($('account'), e.message); }
  }
  function alertIn(box, msg) {
    let p = box.querySelector('.msg.err'); if (!p) { p = el('p', { class: 'msg err', role: 'status' }); box.append(p); }
    p.textContent = msg;
  }

  // ------------------------------------------------------------ spending
  function wireSpend(formId, textId, path) {
    const f = $(formId);
    f.addEventListener('submit', async ev => {
      ev.preventDefault();
      const msg = f.querySelector('.msg'); const btn = f.querySelector('button');
      btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Sending…';
      try {
        const r = await api(path, { text: $(textId).value });
        msg.textContent = r.message; $(textId).value = ''; renderMe(r.me);
      } catch (e) { msg.className = 'msg err'; msg.textContent = e.message; }
      btn.disabled = false;
    });
  }

  // ------------------------------------------------------------ admin
  async function loadAdmin() {
    try { renderQueue(await api('/admin/queue')); } catch (e) { $('admin-msg').textContent = e.message; }
  }
  function renderQueue(q) {
    const s = q.stats;
    $('admin-stats').textContent = s.users + ' accounts, ' + s.linked + ' linked, ' + fmt(s.coinsOut) + ' coins out.' +
      (q.lastScan ? ' Last scan ' + new Date(q.lastScan.at).toLocaleTimeString() + ': ' + (q.lastScan.seen || 0) + ' comments, ' + (q.lastScan.credited || 0) + ' paid, ' + (q.lastScan.linked || 0) + ' linked' + (q.lastScan.error ? ' (' + q.lastScan.error + ')' : '') + '.' : '');
    for (const [kind, list, target] of [['board', q.board, 'q-board'], ['request', q.requests, 'q-request']]) {
      const ul = $(target); ul.replaceChildren();
      if (!list.length) ul.append(el('li', { class: 'muted' }, 'Nothing waiting.'));
      for (const it of list) {
        const act = a => el('button', { class: 'btn small' + (a === 'approve' || a === 'done' ? '' : ' ghost'), type: 'button', on: { click: () => decide(kind, it.id, a) } },
          { approve: 'Approve', reject: 'Reject + refund', remove: 'Take down', done: 'Mark made' }[a]);
        const btns = it.status === 'pending' ? ['approve', 'reject'] : kind === 'board' ? ['remove'] : ['done'];
        ul.append(el('li', {}, el('div', { class: 'meta' }, it.name + ' (#' + it.userId + ') · ' + it.status + ' · ' + when(it.at)), it.text,
          el('div', { class: 'row-btns' }, btns.map(act))));
      }
    }
  }
  async function decide(kind, id, action) {
    try { renderQueue((await api('/admin/decide', { kind, id, action })).queue); loadPublic(); } catch (e) { $('admin-msg').textContent = e.message; }
  }
  function wireAdmin() {
    $('admin-refresh').addEventListener('click', loadAdmin);
    $('admin-scan').addEventListener('click', async () => {
      $('admin-msg').textContent = 'Scanning…';
      try { const r = await api('/admin/scan', {}); $('admin-msg').textContent = 'Scan done: ' + JSON.stringify(r); loadAdmin(); loadPublic(); }
      catch (e) { $('admin-msg').textContent = e.message; }
    });
    $('grant-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      try { await api('/admin/grant', { userId: Number($('g-user').value), coins: Number($('g-coins').value), note: $('g-note').value }); $('admin-msg').textContent = 'Coins given.'; loadPublic(); }
      catch (e) { $('admin-msg').textContent = e.message; }
    });
    $('find-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      try {
        const r = await api('/admin/users?q=' + encodeURIComponent($('f-q').value));
        const ul = $('users'); ul.replaceChildren();
        for (const u of r.users) ul.append(el('li', {}, el('div', { class: 'meta' }, '#' + u.id + (u.linked ? '' : ' (not linked)') + (u.banned ? ' · BLOCKED' : '')),
          u.name + ' · ' + fmt(u.balance) + ' coins · ' + fmt(u.earned) + ' earned',
          el('div', { class: 'row-btns' }, el('button', { class: 'btn ghost small', type: 'button', on: { click: async () => {
            try { await api('/admin/ban', { userId: u.id, banned: !u.banned }); $('find-form').requestSubmit(); } catch (e) { $('admin-msg').textContent = e.message; }
          } } }, u.banned ? 'Unblock' : 'Block'))));
      } catch (e) { $('admin-msg').textContent = e.message; }
    });
  }

  // ------------------------------------------------------------ start
  function start() {
    wireSpend('board-form', 'board-text', '/board');
    wireSpend('request-form', 'request-text', '/request');
    wireAdmin();
    api('/rules').then(applyRules).catch(() => {});
    loadPublic();
    if (!CFG.clientId) {
      $('account').replaceChildren(el('h2', {}, 'Your account'), el('p', {}, 'SparkCoin sign-in is launching soon. Check back shortly!'));
      return;
    }
    const s = el('script', { src: 'https://accounts.google.com/gsi/client', async: true });
    s.onload = () => {
      google.accounts.id.initialize({ client_id: CFG.clientId, callback: onGoogle, ux_mode: 'popup', auto_select: false, use_fedcm_for_prompt: true, itp_support: true });
      refreshMe();
    };
    s.onerror = () => renderSignedOut('Google sign-in could not load. Turn off blockers for this page and refresh.');
    document.head.append(s);
  }
  start();
})();
