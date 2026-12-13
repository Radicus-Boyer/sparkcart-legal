// SparkCoin page. Everything users write is shown with textContent, never as HTML.
(() => {
  'use strict';
  const CFG = {
    api: 'https://api.sparkcart.fyi',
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
  // Static artwork only (never user text), so building it from a string is safe.
  function svg(markup) { const t = document.createElement('template'); t.innerHTML = markup.trim(); return t.content.firstChild; }
  const fmt = n => (Math.round(n * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const plural = (n, w) => fmt(n) + ' ' + w + (n === 1 ? '' : 's');
  const when = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const clock = t => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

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
    if (!r.ok) { const e = new Error(r.status === 429 ? (j.error || 'Slow down a bit and try again soon') : (j.error || 'Something went wrong')); e.status = r.status; throw e; }
    return j;
  }

  let me = null;
  let rules = { boardCost: 9, requestCost: 20, chatCost: 3, linkBonus: 1, commentReward: 0.25, dailyCommentCap: 3, minWords: 3 };

  // ------------------------------------------------------------ catalog
  const ART = {
    board: `<svg viewBox="0 0 120 120"><rect x="14" y="22" width="92" height="66" rx="10" fill="#ffd23f" stroke="#12152b" stroke-width="5"/><rect x="26" y="34" width="44" height="8" rx="4" fill="#12152b"/><rect x="26" y="50" width="68" height="8" rx="4" fill="#12152b" opacity=".55"/><rect x="26" y="66" width="56" height="8" rx="4" fill="#12152b" opacity=".55"/><path d="M48 88v18M72 88v18" stroke="#12152b" stroke-width="6" stroke-linecap="round"/><circle cx="96" cy="26" r="13" fill="#25d5f0" stroke="#12152b" stroke-width="4"/></svg>`,
    video: `<svg viewBox="0 0 120 120"><rect x="12" y="24" width="96" height="64" rx="14" fill="#ff4f6d" stroke="#12152b" stroke-width="5"/><path d="M50 42l26 14-26 14z" fill="#fff" stroke="#12152b" stroke-width="4" stroke-linejoin="round"/><path d="M92 92l6 14 6-14 14-6-14-6-6-14-6 14-14 6z" fill="#ffd23f" stroke="#12152b" stroke-width="4" stroke-linejoin="round"/></svg>`,
    chat: `<svg viewBox="0 0 120 120"><path d="M18 26h64a10 10 0 0 1 10 10v34a10 10 0 0 1-10 10H46L28 96V80H18A10 10 0 0 1 8 70V36a10 10 0 0 1 10-10z" fill="#25d5f0" stroke="#12152b" stroke-width="5" stroke-linejoin="round"/><path d="M60 46h44a8 8 0 0 1 8 8v26a8 8 0 0 1-8 8h-6v12L86 88H60a8 8 0 0 1-8-8V54a8 8 0 0 1 8-8z" fill="#ffd23f" stroke="#12152b" stroke-width="5" stroke-linejoin="round"/><circle cx="70" cy="67" r="4" fill="#12152b"/><circle cx="82" cy="67" r="4" fill="#12152b"/><circle cx="94" cy="67" r="4" fill="#12152b"/></svg>`,
    soon: `<svg viewBox="0 0 120 120"><rect x="22" y="44" width="76" height="58" rx="10" fill="#9aa1c0" stroke="#12152b" stroke-width="5"/><rect x="16" y="30" width="88" height="20" rx="6" fill="#cfd4e6" stroke="#12152b" stroke-width="5"/><path d="M60 30v72" stroke="#12152b" stroke-width="5"/><path d="M60 30c-8-18-30-14-22 0M60 30c8-18 30-14 22 0" fill="none" stroke="#12152b" stroke-width="5" stroke-linecap="round"/></svg>`,
  };
  const ITEMS = [
    {
      id: 'board', chip: 'Community', title: 'Community Board spot', cost: () => rules.boardCost,
      short: 'Put your own message on the SparkCart Community Board for everyone to see.',
      what: 'A message from you, shown on the Board tab of sparkcart.fyi next to your YouTube channel name. Use it for a shout-out, a Geometry Dash record, a fun fact or a hello to the community.',
      how: ['Write your message in the box (up to 140 characters).', 'Press Redeem. The coins come off your balance right away.', 'We check it, usually within a day.', 'Once it’s approved, it appears on the Board tab.'],
      after: ['Your YouTube channel name is shown with it.', 'The newest posts show at the top.', 'You can see its status any time in the Account tab.', 'If we say no, you get every coin back.'],
      rules: 'No links, @handles, personal info, swearing or mean messages.',
      form: { kind: 'board', path: '/board', label: 'Your message', min: 3, max: 140, ph: 'GD forever! Jumper was my first Harder level.' },
    },
    {
      id: 'video', chip: 'Videos', title: 'Custom video request', cost: () => rules.requestCost, yellow: true,
      short: 'Pick the topic of a real SparkCart Short, made and posted on the channel.',
      what: 'You choose what we make a video about. If we accept your idea, we research it, make a Short about it and post it on the SparkCart channel.',
      how: ['Describe your idea in the box (up to 300 characters). Be specific: a game, a level, a meme or a question.', 'Press Redeem. The coins come off your balance right away.', 'We review requests within a few days.', 'If we accept it, its status changes to “approved”, then “made” once the video is out.'],
      after: ['Watch the channel for your video. Its status is in the Account tab.', 'We may change the title or angle so the video works well.', 'Accepting a request doesn’t promise a date.', 'If we can’t make it, you get every coin back.'],
      rules: 'Gaming topics only: Geometry Dash, Roblox, other games and gaming memes. Nothing scary, gross, mean or about real private people.',
      form: { kind: 'request', path: '/request', label: 'Your video idea', min: 10, max: 300, ph: 'The story behind the Geometry Dash level Bloodbath' },
    },
    {
      id: 'chat', chip: 'Chat', title: 'Chat message', cost: () => rules.chatCost,
      short: 'Talk with other SparkCart fans in the SparkCoin chat. Your first message is free.',
      what: 'A message in the live SparkCoin chat, shown with your YouTube channel name to everyone signed in.',
      how: ['Open the Chat tab.', 'Type your message (up to 200 characters) and press Send.', 'Your first message ever is free. After that, each message costs ' + 'the price shown here.'],
      after: ['Your message shows right away.', 'You can send one message every 20 seconds.', 'Messages that 3 people report are hidden until we check them.'],
      rules: 'Be kind. No swearing, links or personal info (emails, phone numbers, addresses, ages, social handles).',
      go: '#chat',
    },
    { id: 'soon', chip: 'Soon', title: 'More rewards coming soon', soon: true },
  ];

  function tile(it) {
    const cost = it.soon ? null : it.cost();
    const kids = [
      el('span', { class: 'art', 'aria-hidden': 'true' }, svg(ART[it.id])),
      el('span', { class: 'chip' + (it.yellow ? ' y' : '') }, it.chip),
      el('h3', {}, it.title),
    ];
    if (!it.soon) {
      kids.push(el('span', { class: 'price' }, el('span', { class: 'coin-sm', 'aria-hidden': 'true' }), fmt(cost) + ' SparkCoin',
        it.id === 'chat' ? el('small', {}, 'first one free') : null));
      if (me) {
        const short = cost - me.balance;
        const freeChat = it.id === 'chat' && !me.chatFreeUsed;
        kids.push(el('span', { class: 'afford' + (short > 0 && !freeChat ? ' no' : '') },
          freeChat ? 'Your first message is free' : short > 0 ? 'Need ' + fmt(short) + ' more' : 'You can get this'));
      }
    } else kids.push(el('span', { class: 'price' }, el('small', {}, 'Got an idea for a reward? Request it as a video idea!')));
    if (it.soon) return el('div', { class: 'tile soon bg-soon' }, kids);
    return el('a', { class: 'tile bg-' + it.id, href: '#item/' + it.id, 'aria-label': it.title + ', ' + fmt(cost) + ' SparkCoin' }, kids);
  }
  function renderShop() { $('shop-grid').replaceChildren(...ITEMS.map(tile)); }

  function renderItem(id) {
    const it = ITEMS.find(i => i.id === id && !i.soon);
    const box = $('item');
    if (!it) { location.hash = '#shop'; return; }
    const cost = it.cost();
    const freeChat = it.id === 'chat' && me && !me.chatFreeUsed;
    const hero = el('div', { class: 'item-hero bg-' + it.id },
      el('div', { class: 'art', 'aria-hidden': 'true' }, svg(ART[it.id])),
      el('div', {},
        el('span', { class: 'chip' + (it.yellow ? ' y' : '') }, it.chip),
        el('h1', {}, it.title),
        el('p', {}, it.short),
        el('span', { class: 'price' }, el('span', { class: 'coin-sm', 'aria-hidden': 'true' }), fmt(cost) + ' SparkCoin',
          it.id === 'chat' ? el('small', {}, 'your first message is free') : null)));

    const info = el('div', { class: 'card' },
      el('h2', {}, 'What it is'), el('p', {}, it.what),
      el('h2', {}, 'How to redeem it'), el('ol', { class: 'steps' }, it.how.map(s => el('li', {}, s))),
      el('h2', {}, 'After you redeem'), el('ul', { class: 'steps' }, it.after.map(s => el('li', {}, s))),
      el('h2', {}, 'Rules'), el('p', {}, it.rules));

    const red = el('div', { class: 'card redeem' }, el('h2', {}, 'Redeem'));
    if (!me) {
      red.append(el('p', {}, 'Sign in with Google to redeem.'), signInSlot());
    } else {
      const pay = freeChat ? 0 : cost;
      red.append(
        el('div', { class: 'bal-row' }, el('span', {}, 'Your balance'), el('span', {}, fmt(me.balance))),
        el('div', { class: 'bal-row' }, el('span', {}, 'Cost'), el('span', {}, freeChat ? 'Free' : '−' + fmt(cost))),
        el('div', { class: 'bal-row total' }, el('span', {}, 'After'), el('span', {}, me.balance >= pay ? fmt(me.balance - pay) : 'Not enough yet')));
      const can = me.balance >= pay && (me.linked || me.isAdmin);
      if (!me.linked && !me.isAdmin) red.append(el('p', { class: 'msg err' }, 'Link your YouTube channel first (Earn tab).'));
      else if (!can) red.append(el('p', { class: 'msg err' }, 'You need ' + fmt(pay - me.balance) + ' more SparkCoin. Comment on videos to earn more!'));
      if (it.go) {
        red.append(el('a', { class: 'btn spark', href: it.go }, 'Open the chat'));
      } else {
        const f = it.form;
        const ta = el('textarea', { id: 'redeem-text', maxlength: f.max, rows: 4, placeholder: f.ph, required: true });
        const count = el('span', { class: 'muted small' }, '0 / ' + f.max);
        ta.addEventListener('input', () => { count.textContent = ta.value.length + ' / ' + f.max; });
        const msg = el('p', { class: 'msg', role: 'status' });
        const btn = el('button', { class: 'btn spark', type: 'submit', disabled: !can }, 'Redeem for ' + fmt(cost));
        const form = el('form', { on: { submit: async ev => {
          ev.preventDefault();
          if (ta.value.trim().length < f.min) { msg.className = 'msg err'; msg.textContent = 'Write at least ' + f.min + ' characters.'; return; }
          if (!confirm('Spend ' + fmt(cost) + ' SparkCoin on this ' + it.title.toLowerCase() + '?')) return;
          btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Redeeming…';
          try {
            const r = await api(f.path, { text: ta.value });
            setMe(r.me); renderItem(id);
            const ok = el('p', { class: 'msg ok', role: 'status' }, r.message + ' See it in the Account tab.');
            $('item').querySelector('.redeem').append(ok);
          } catch (e) { msg.className = 'msg err'; msg.textContent = e.message; btn.disabled = false; }
        } } }, el('label', { for: 'redeem-text' }, f.label), ta, count, el('div', { class: 'row-btns' }, btn), msg);
        red.append(form);
      }
    }
    box.replaceChildren(el('a', { class: 'back', href: '#shop' }, '← Back to the shop'), hero, el('div', { class: 'item-body' }, info, red));
  }

  // ------------------------------------------------------------ views / routing
  const VIEWS = ['shop', 'item', 'earn', 'board', 'chat', 'account', 'admin'];
  let chatTimer = null;
  function route() {
    const h = (location.hash || '#shop').slice(1);
    const [v, arg] = h.split('/');
    const view = VIEWS.includes(v) ? v : 'shop';
    for (const name of VIEWS) $('v-' + name).hidden = name !== view;
    document.querySelectorAll('.sc-tabs a').forEach(a => a.toggleAttribute('aria-current', a.dataset.tab === (view === 'item' ? 'shop' : view)));
    document.querySelectorAll('.sc-tabs a[aria-current]').forEach(a => a.setAttribute('aria-current', 'page'));
    if (view === 'shop') renderShop();
    if (view === 'item') renderItem(arg);
    if (view === 'board') loadPublic();
    if (view === 'admin') { if (me && me.isAdmin) loadAdmin(); else location.hash = '#shop'; }
    clearInterval(chatTimer); chatTimer = null;
    if (view === 'chat') { loadChat(true); chatTimer = setInterval(() => { if (!document.hidden) loadChat(false); }, 8000); }
    window.scrollTo(0, 0);
  }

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
    rules = { ...rules, ...r };
    const set = (cls, txt) => document.querySelectorAll('.' + cls).forEach(n => { n.textContent = txt; });
    set('r-link', fmt(r.linkBonus)); set('r-comment', fmt(r.commentReward));
    set('r-cap', r.dailyCommentCap); set('r-words', r.minWords); set('r-chat', fmt(r.chatCost));
  }

  // ------------------------------------------------------------ account
  let gReady = false;
  function signInSlot() {
    const slot = el('div', { class: 'gslot' });
    if (gReady) google.accounts.id.renderButton(slot, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with' });
    else slot.append(el('p', { class: 'muted small' }, 'Loading Google sign-in…'));
    return slot;
  }

  function setMe(m) {
    me = m; applyRules(m.rules);
    $('bal-n').textContent = fmt(m.balance);
    $('bal').setAttribute('aria-label', 'Your balance: ' + fmt(m.balance) + ' SparkCoin');
    $('tab-admin').hidden = !m.isAdmin;
    renderAccount(); renderLink();
    const h = (location.hash || '#shop').slice(1);
    if (h === 'shop' || h === '') renderShop();
  }

  function renderSignedOut(msg) {
    me = null;
    $('bal-n').textContent = 'Sign in';
    $('tab-admin').hidden = true;
    const box = $('account'); box.replaceChildren(el('h1', { class: 'h2-like' }, 'Your account'), el('p', {}, 'Sign in to see your coins and redeem rewards.'), signInSlot());
    if (msg) box.append(el('p', { class: 'msg err' }, msg));
    $('mine').replaceChildren(el('h2', {}, 'Your rewards'), el('p', { class: 'muted' }, 'Sign in to see your rewards.'));
    $('link-box').replaceChildren(el('h2', {}, 'Link your YouTube'), el('p', {}, 'Sign in first, then link your channel with one comment.'), signInSlot());
    route();
  }

  function renderAccount() {
    const m = me;
    const box = $('account');
    box.replaceChildren(el('h1', { class: 'h2-like' }, 'Hi, ' + m.name),
      el('p', { class: 'balance' }, fmt(m.balance), ' ', el('small', {}, 'SparkCoin')),
      el('p', { class: 'muted small' }, plural(m.earned, 'coin') + ' earned all time · today ' + m.todayCount + ' of ' + m.dailyCap + ' comments counted'));
    if (m.history && m.history.length) {
      const labels = { comment: 'Comment', link: 'Welcome bonus', board: 'Board post', request: 'Video request', refund: 'Refund', grant: 'Bonus from SparkCart', chat: 'Chat message', chatfree: 'Free chat message' };
      box.append(el('details', { open: true }, el('summary', {}, 'Coin history'),
        el('ul', { class: 'hist' }, m.history.map(h => el('li', {}, (h.delta > 0 ? '+' : '') + fmt(h.delta) + ' · ' + (labels[h.reason] || h.reason) + ' · ' + when(h.created_at))))));
    }
    if (m.isAdmin) box.append(el('p', { class: 'muted small' }, 'Admin · your user # is ' + m.userId + ' (use it to give yourself test coins in the Admin tab)'));
    box.append(el('div', { class: 'row-btns' },
      el('button', { class: 'btn ghost small', type: 'button', on: { click: signOut } }, 'Sign out'),
      el('button', { class: 'btn ghost small', type: 'button', on: { click: deleteAccount } }, 'Delete my account')));

    const status = { pending: 'waiting for review', approved: 'approved', rejected: 'not accepted (refunded)', done: 'made!' };
    const mine = [...(m.posts || []).map(p => ['Board post', p]), ...(m.requests || []).map(p => ['Video request', p])];
    $('mine').replaceChildren(el('h2', {}, 'Your rewards'), mine.length
      ? el('ul', { class: 'queue' }, mine.map(([k, p]) => el('li', {}, el('div', { class: 'meta' }, k + ' · ' + (status[p.status] || p.status) + ' · ' + when(p.created_at)), p.text)))
      : el('p', { class: 'muted' }, 'Nothing yet. Visit the shop to redeem a reward.'), el('p', {}, el('a', { class: 'btn', href: '#shop' }, 'Go to the shop')));
  }

  function renderLink() {
    const m = me; const box = $('link-box');
    box.replaceChildren(el('h2', {}, 'Link your YouTube'));
    if (m.linked) { box.append(el('p', {}, 'Linked as ' + m.name + '. Every real comment on a SparkCart video now earns coins.')); return; }
    if (m.code) {
      const copy = el('button', { class: 'btn ghost small', type: 'button', on: { click: async () => {
        try { await navigator.clipboard.writeText(m.code); copy.textContent = 'Copied!'; } catch { copy.textContent = 'Select and copy it'; }
      } } }, 'Copy');
      box.append(el('p', {}, 'Post this code as a comment on any SparkCart YouTube video:'),
        el('div', { class: 'code' }, el('output', {}, m.code), copy),
        el('p', { class: 'muted small' }, 'Your channel links within about 15 minutes. The code works for 48 hours and only once. Post it yourself before sharing it anywhere: the first person to post it gets the link.'));
    } else {
      box.append(el('p', {}, 'Get a code, then post it as a comment on any SparkCart video. You get ' + plural(rules.linkBonus, 'SparkCoin') + ' as a welcome bonus.'),
        el('button', { class: 'btn spark', type: 'button', on: { click: getCode } }, 'Get my code'));
    }
    if (m.isAdmin) box.append(el('p', { class: 'muted small' }, 'You’re the admin: comments from the SparkCart channel itself don’t earn or link, so you can redeem without linking for testing.'));
  }

  async function refreshMe() {
    try { setMe(await api('/me')); route(); }
    catch (e) { renderSignedOut(e.status === 401 ? '' : e.message); }
  }
  async function onGoogle(resp) {
    try { setMe(await api('/auth/google', { credential: resp.credential })); route(); }
    catch (e) { renderSignedOut(e.message); }
  }
  async function getCode() {
    try { await api('/link/code', {}); setMe(await api('/me')); } catch (e) { alert(e.message); }
  }
  async function signOut() {
    try { await api('/auth/logout', {}); } catch {}
    if (gReady) google.accounts.id.disableAutoSelect();
    renderSignedOut();
  }
  async function deleteAccount() {
    const t = window.prompt('This deletes your SparkCoin account, coins, posts and chat messages forever. Type DELETE to confirm.');
    if (t !== 'DELETE') return;
    try { await api('/me/delete', { confirm: 'DELETE' }); renderSignedOut('Your account was deleted.'); }
    catch (e) { alert(e.message); }
  }

  // ------------------------------------------------------------ chat
  let lastChat = 0;
  async function loadChat(reset) {
    const list = $('chat-list');
    if (!me) { list.replaceChildren(el('li', { class: 'muted' }, 'Sign in to see the chat.')); return; }
    try {
      if (reset) { lastChat = 0; list.replaceChildren(); }
      const r = await api('/chat?after=' + lastChat);
      if (reset && !r.messages.length) list.append(el('li', { class: 'muted' }, 'No messages yet. Say hi!'));
      const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
      for (const m of r.messages) {
        const empty = list.querySelector('li.muted'); if (empty) empty.remove();
        const li = el('li', { class: m.mine ? 'mine' : '' },
          el('div', { class: 'who' }, el('span', {}, m.name), el('span', {}, clock(m.at)),
            m.mine ? null : el('button', { class: 'rep', type: 'button', title: 'Report this message', on: { click: () => report(m.id, li) } }, 'report')),
          el('div', {}, m.text));
        list.append(li);
        lastChat = Math.max(lastChat, m.id);
      }
      if (reset || nearBottom) list.scrollTop = list.scrollHeight;
    } catch (e) { if (reset) list.replaceChildren(el('li', { class: 'muted' }, e.message)); }
    const cost = $('chat-cost');
    if (me) cost.textContent = me.chatFreeUsed ? 'Each message costs ' + fmt(rules.chatCost) + ' SparkCoin. You have ' + fmt(me.balance) + '.' : 'Your first message is free! After that, each message costs ' + fmt(rules.chatCost) + ' SparkCoin.';
  }
  async function report(id, li) {
    if (!confirm('Report this message as mean, unsafe or spam?')) return;
    try { await api('/chat/report', { id }); li.classList.add('reported'); } catch (e) { alert(e.message); }
  }
  function wireChat() {
    $('chat-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const msg = $('chat-msg'); const input = $('chat-text');
      if (!me) { msg.className = 'msg err'; msg.textContent = 'Sign in first (Account tab).'; return; }
      if (me.chatFreeUsed && !confirm('Send this message for ' + fmt(rules.chatCost) + ' SparkCoin?')) return;
      $('chat-send').disabled = true; msg.className = 'msg'; msg.textContent = 'Sending…';
      try {
        const r = await api('/chat', { text: input.value });
        input.value = ''; msg.className = 'msg'; msg.textContent = r.message; setMe(r.me); await loadChat(false);
        $('chat-list').scrollTop = $('chat-list').scrollHeight;
      } catch (e) { msg.className = 'msg err'; msg.textContent = e.message; }
      $('chat-send').disabled = false;
    });
  }

  // ------------------------------------------------------------ admin
  async function loadAdmin() {
    try { renderQueue(await api('/admin/queue')); renderChatMod(await api('/admin/chat')); } catch (e) { $('admin-msg').textContent = e.message; }
  }
  function renderQueue(q) {
    const s = q.stats;
    $('admin-stats').textContent = s.users + ' accounts, ' + s.linked + ' linked, ' + fmt(s.coinsOut) + ' coins out.' +
      (q.lastScan ? ' Last scan ' + new Date(q.lastScan.at).toLocaleTimeString() + ': ' + (q.lastScan.seen || 0) + ' comments, ' + (q.lastScan.credited || 0) + ' paid, ' + (q.lastScan.linked || 0) + ' linked' + (q.lastScan.error ? ' (' + q.lastScan.error + ')' : '') + '.' : ' No scan yet.');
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
  function renderChatMod(c) {
    const ul = $('q-chat'); ul.replaceChildren();
    if (!c.messages.length) ul.append(el('li', { class: 'muted' }, 'No chat messages yet.'));
    for (const m of c.messages.slice(0, 40)) {
      const state = m.hidden === 2 ? 'hidden by reports' : m.hidden ? 'hidden by you' : 'visible';
      ul.append(el('li', { class: m.hidden === 2 || m.reports ? 'flag' : '' },
        el('div', { class: 'meta' }, m.name + ' (#' + m.userId + ') · ' + when(m.at) + ' ' + clock(m.at) + ' · ' + state + (m.reports ? ' · ' + m.reports + ' reports' : '')), m.text,
        el('div', { class: 'row-btns' },
          el('button', { class: 'btn small ghost', type: 'button', on: { click: async () => { try { renderChatMod(await api('/admin/chat', { id: m.id, hidden: !m.hidden })); } catch (e) { $('admin-msg').textContent = e.message; } } } }, m.hidden ? 'Show again' : 'Hide'),
          el('button', { class: 'btn small ghost', type: 'button', on: { click: async () => { if (!confirm('Block user #' + m.userId + '? They can’t sign in or post.')) return; try { await api('/admin/ban', { userId: m.userId, banned: true }); loadAdmin(); } catch (e) { $('admin-msg').textContent = e.message; } } } }, 'Block user'))));
    }
  }
  async function decide(kind, id, action) {
    try { renderQueue((await api('/admin/decide', { kind, id, action })).queue); } catch (e) { $('admin-msg').textContent = e.message; }
  }
  function wireAdmin() {
    $('admin-refresh').addEventListener('click', loadAdmin);
    $('admin-scan').addEventListener('click', async () => {
      $('admin-msg').textContent = 'Scanning…';
      try { const r = await api('/admin/scan', {}); $('admin-msg').textContent = 'Scan done: ' + (r.skipped || ((r.seen || 0) + ' comments, ' + (r.credited || 0) + ' paid, ' + (r.linked || 0) + ' linked' + (r.error ? ', ' + r.error : ''))); loadAdmin(); }
      catch (e) { $('admin-msg').textContent = e.message; }
    });
    $('grant-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      try { await api('/admin/grant', { userId: Number($('g-user').value), coins: Number($('g-coins').value), note: $('g-note').value }); $('admin-msg').textContent = 'Coins given.'; setMe(await api('/me')); }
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

  // ------------------------------------------------------------ info modal
  function wireModal() {
    const m = $('info'); let opener = null;
    const open = () => { opener = document.activeElement; m.hidden = false; $('info-close').focus(); };
    const close = () => { m.hidden = true; if (opener) opener.focus(); };
    $('info-open').addEventListener('click', open);
    $('info-close').addEventListener('click', close);
    m.addEventListener('click', e => { if (e.target === m) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !m.hidden) close(); });
    try { if (!localStorage.getItem('sc-info-seen')) { open(); localStorage.setItem('sc-info-seen', '1'); } } catch {}
  }

  // ------------------------------------------------------------ start
  function start() {
    wireModal(); wireChat(); wireAdmin();
    window.addEventListener('hashchange', route);
    api('/rules').then(applyRules).catch(() => {});
    route();
    const s = el('script', { src: 'https://accounts.google.com/gsi/client', async: true });
    s.onload = () => {
      google.accounts.id.initialize({ client_id: CFG.clientId, callback: onGoogle, ux_mode: 'popup', auto_select: false, use_fedcm_for_prompt: true, itp_support: true });
      gReady = true;
      refreshMe();
    };
    s.onerror = () => renderSignedOut('Google sign-in could not load. Turn off blockers for this page and refresh.');
    document.head.append(s);
  }
  start();
})();
