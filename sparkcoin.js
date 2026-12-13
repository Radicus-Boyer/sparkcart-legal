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
  let rules = { boardCost: 9, requestCost: 15, pinCost: 2, founderBonus: 10, founderMaxId: 100, chatCost: 3, linkBonus: 1, commentReward: 1, dailyCommentCap: 3, minWords: 3, minNote: 10, maxNote: 200, maxBoardPerWeek: 3 };

  // ------------------------------------------------------------ catalog
  const ART = {
    board: `<svg viewBox="0 0 120 120"><rect x="14" y="22" width="92" height="66" rx="10" fill="#ffd23f" stroke="#12152b" stroke-width="5"/><rect x="26" y="34" width="44" height="8" rx="4" fill="#12152b"/><rect x="26" y="50" width="68" height="8" rx="4" fill="#12152b" opacity=".55"/><rect x="26" y="66" width="56" height="8" rx="4" fill="#12152b" opacity=".55"/><path d="M48 88v18M72 88v18" stroke="#12152b" stroke-width="6" stroke-linecap="round"/><circle cx="96" cy="26" r="13" fill="#25d5f0" stroke="#12152b" stroke-width="4"/></svg>`,
    video: `<svg viewBox="0 0 120 120"><rect x="12" y="24" width="96" height="64" rx="14" fill="#ff4f6d" stroke="#12152b" stroke-width="5"/><path d="M50 42l26 14-26 14z" fill="#fff" stroke="#12152b" stroke-width="4" stroke-linejoin="round"/><path d="M92 92l6 14 6-14 14-6-14-6-6-14-6 14-14 6z" fill="#ffd23f" stroke="#12152b" stroke-width="4" stroke-linejoin="round"/></svg>`,
    pin: `<svg viewBox="0 0 120 120"><path d="M44 14h32l-6 30 16 18H34l16-18z" fill="#ffd23f" stroke="#12152b" stroke-width="5" stroke-linejoin="round"/><path d="M60 62v44" stroke="#12152b" stroke-width="6" stroke-linecap="round"/></svg>`,
    chat: `<svg viewBox="0 0 120 120"><path d="M18 26h64a10 10 0 0 1 10 10v34a10 10 0 0 1-10 10H46L28 96V80H18A10 10 0 0 1 8 70V36a10 10 0 0 1 10-10z" fill="#25d5f0" stroke="#12152b" stroke-width="5" stroke-linejoin="round"/><path d="M60 46h44a8 8 0 0 1 8 8v26a8 8 0 0 1-8 8h-6v12L86 88H60a8 8 0 0 1-8-8V54a8 8 0 0 1 8-8z" fill="#ffd23f" stroke="#12152b" stroke-width="5" stroke-linejoin="round"/><circle cx="70" cy="67" r="4" fill="#12152b"/><circle cx="82" cy="67" r="4" fill="#12152b"/><circle cx="94" cy="67" r="4" fill="#12152b"/></svg>`,
    soon: `<svg viewBox="0 0 120 120"><rect x="22" y="44" width="76" height="58" rx="10" fill="#9aa1c0" stroke="#12152b" stroke-width="5"/><rect x="16" y="30" width="88" height="20" rx="6" fill="#cfd4e6" stroke="#12152b" stroke-width="5"/><path d="M60 30v72" stroke="#12152b" stroke-width="5"/><path d="M60 30c-8-18-30-14-22 0M60 30c8-18 30-14 22 0" fill="none" stroke="#12152b" stroke-width="5" stroke-linecap="round"/></svg>`,
  };
  const ITEMS = [
    {
      id: 'board', chip: 'Community', title: 'Community Board picture', cost: () => rules.boardCost,
      short: 'Put your own picture on this week’s Community Board, where everyone’s pictures pile up and overlap.',
      what: 'A picture from you, placed on the weekly SparkCart Community Board. Everyone’s pictures share one big canvas and can overlap each other, like a giant shared sticker wall. Every Monday the board starts blank again and the finished week is saved in the archive for everyone to look back on.',
      how: ['Choose a picture. We shrink it for you.', 'Drag it where you want it on the canvas and use the slider to make it bigger or smaller. You can drop it on top of other pictures.', 'Write a short note: where you want it, how it should be placed, and what it is.', 'Press Redeem. The coins come off your balance right away.', 'We check every picture, usually within a day. Once it’s approved it appears on the Board tab.'],
      after: ['It shows on the board for the rest of this week, then it’s kept in that week’s archive.', 'Newer pictures sit on top of older ones.', 'You can have up to 3 pictures per week. Check the status in the Account tab.', 'If we say no, you get every coin back.'],
      rules: 'Only pictures you made or have the right to share, and safe for kids. No faces of real people, personal info, text with links or handles, scary, gross or mean pictures. We look at every picture before anyone else sees it.',
      form: { pic: true, kind: 'board', path: '/board' },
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
      id: 'pin', chip: 'Comments', title: 'Pinned comment', cost: () => rules.pinCost,
      short: 'Get your comment pinned at the top of a SparkCart video.',
      what: 'We pin your comment to the top of one SparkCart video so everyone who opens the video sees it first.',
      how: ['Write the comment you want pinned and name the video it should go on (up to 300 characters).', 'Press Redeem. The coins come off your balance right away.', 'We review each one, usually within a day or two.', 'If we accept it, we post and pin it from the SparkCart channel, and the status changes to “approved”, then “made”.'],
      after: ['It stays pinned until we pin something newer on that video.', 'We may shorten it so it fits well.', 'If we can’t pin it, you get every coin back.'],
      rules: 'Kind and safe for kids. No links, handles, personal info, ads or mean words.',
      form: { kind: 'pin', path: '/pin', label: 'Your comment and the video', min: 10, max: 300, ph: 'On the Space Pirates video: Waterflame made the best GD World music!' },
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
      } else if (it.form.pic) {
        red.append(picForm(it, cost, can));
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

  // ------------------------------------------------------------ picture board
  const picUrl = id => CFG.api + '/board/img/' + id;
  function putPic(img, p) { img.style.left = p.x + '%'; img.style.top = p.y + '%'; img.style.width = p.w + '%'; }
  const weekLabel = (wk, cur) => 'Week of ' + new Date(wk + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) + (wk === cur ? ' (this week)' : '');

  // Shrinks a chosen picture in the browser (also removes hidden camera/location data) so the upload stays small.
  async function shrink(file) {
    if (!file || !/^image\//.test(file.type)) throw new Error('Please choose a picture file.');
    if (file.size > 20e6) throw new Error('That file is too big. Pick one under 20 MB.');
    let bmp;
    try { bmp = await createImageBitmap(file); } catch { throw new Error('We couldn’t open that picture. Try a JPG or PNG.'); }
    let max = 640;
    for (let n = 0; n < 6; n++) {
      const sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * sc)), h = Math.max(1, Math.round(bmp.height * sc));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(bmp, 0, 0, w, h);
      for (const q of [0.85, 0.7, 0.55]) {
        let url = c.toDataURL('image/webp', q);
        if (!url.startsWith('data:image/webp')) {            // Safari can't make WebP: use JPEG on a white background
          const c2 = document.createElement('canvas'); c2.width = w; c2.height = h;
          const x2 = c2.getContext('2d'); x2.fillStyle = '#fff'; x2.fillRect(0, 0, w, h); x2.drawImage(bmp, 0, 0, w, h);
          url = c2.toDataURL('image/jpeg', q);
        }
        if (url.length * 0.75 < 170000) return { url, w, h };
      }
      max = Math.round(max * 0.75);
    }
    throw new Error('That picture is too big. Try a smaller one.');
  }

  function picForm(it, cost, can) {
    const st = { x: 35, y: 30, w: 30, ar: 1, url: null };
    const canvas = el('div', { class: 'canvas', role: 'img', 'aria-label': 'Preview of the board. Drag your picture to place it.' });
    const mine = el('img', { class: 'pic mine', alt: 'Your picture', tabindex: 0, draggable: 'false' });
    mine.hidden = true;
    const place = () => {
      const hPct = st.w / st.ar * (16 / 9);                      // picture height as % of the canvas height
      st.x = Math.min(100 - st.w / 2, Math.max(-st.w / 2, st.x));
      st.y = Math.min(100 - hPct / 2, Math.max(-hPct / 2, st.y));
      putPic(mine, { x: st.x, y: st.y, w: st.w });
    };
    mine.addEventListener('pointerdown', e => {
      const r = canvas.getBoundingClientRect(), sx = e.clientX, sy = e.clientY, ox = st.x, oy = st.y;
      mine.setPointerCapture(e.pointerId); mine.classList.add('drag'); e.preventDefault();
      const move = ev => { st.x = ox + (ev.clientX - sx) / r.width * 100; st.y = oy + (ev.clientY - sy) / r.height * 100; place(); };
      const up = () => { mine.classList.remove('drag'); mine.removeEventListener('pointermove', move); mine.removeEventListener('pointerup', up); mine.removeEventListener('pointercancel', up); };
      mine.addEventListener('pointermove', move); mine.addEventListener('pointerup', up); mine.addEventListener('pointercancel', up);
    });
    mine.addEventListener('keydown', e => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (d) { e.preventDefault(); st.x += d[0]; st.y += d[1]; place(); }
    });
    canvas.append(el('div', { class: 'empty' }, 'Choose a picture to place it here'));
    // show this week's pictures underneath so people can aim at (and overlap) them
    api('/board').then(b => {
      for (const p of b.pics) { const g = el('img', { class: 'pic', src: picUrl(p.id), alt: '', draggable: 'false' }); g.style.pointerEvents = 'none'; putPic(g, p); canvas.insertBefore(g, mine.isConnected ? mine : null); }
    }).catch(() => {});

    const file = el('input', { type: 'file', id: 'pic-file', accept: 'image/jpeg,image/png,image/webp,image/gif', 'aria-describedby': 'pic-hint' });
    const size = el('input', { type: 'range', id: 'pic-size', min: 8, max: 70, value: st.w, 'aria-label': 'Picture size' });
    size.addEventListener('input', () => { st.w = Number(size.value); place(); });
    const note = el('textarea', { id: 'pic-note', maxlength: rules.maxNote, rows: 4, required: true,
      placeholder: 'Top left, next to the title, overlapping the Geometry Dash logo a little. It’s my cat Pixel!' });
    const count = el('span', { class: 'muted small' }, '0 / ' + rules.maxNote);
    note.addEventListener('input', () => { count.textContent = note.value.length + ' / ' + rules.maxNote; });
    const msg = el('p', { class: 'msg', role: 'status' });
    const btn = el('button', { class: 'btn spark', type: 'submit', disabled: true }, 'Redeem for ' + fmt(cost));
    file.addEventListener('change', async () => {
      msg.className = 'msg'; msg.textContent = 'Getting your picture ready…';
      try {
        const r = await shrink(file.files[0]);
        st.url = r.url; st.ar = r.w / r.h; mine.src = r.url; mine.hidden = false; canvas.querySelector('.empty')?.remove();
        if (!mine.isConnected) canvas.append(mine);
        place(); msg.textContent = 'Drag your picture to where you want it.'; btn.disabled = !can;
      } catch (e) { st.url = null; msg.className = 'msg err'; msg.textContent = e.message; btn.disabled = true; }
    });
    return el('form', { on: { submit: async ev => {
      ev.preventDefault();
      if (!st.url) { msg.className = 'msg err'; msg.textContent = 'Choose a picture first.'; return; }
      if (note.value.trim().length < rules.minNote) { msg.className = 'msg err'; msg.textContent = 'Tell us where you want it and what it is (at least ' + rules.minNote + ' characters).'; return; }
      if (!confirm('Spend ' + fmt(cost) + ' SparkCoin on this picture?')) return;
      btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Sending…';
      try {
        const r = await api('/board', { image: st.url, x: Math.round(st.x * 10) / 10, y: Math.round(st.y * 10) / 10, w: st.w, note: note.value });
        setMe(r.me); renderItem(it.id);
        $('item').querySelector('.redeem').append(el('p', { class: 'msg ok', role: 'status' }, r.message + ' See it in the Account tab.'));
      } catch (e) { msg.className = 'msg err'; msg.textContent = e.message; btn.disabled = false; }
    } } },
      el('label', { for: 'pic-file' }, '1. Choose your picture'), file, el('p', { class: 'muted small', id: 'pic-hint' }, 'JPG, PNG or WebP. We shrink it to fit.'),
      el('label', {}, '2. Drag it into place (dashed red border = yours)'), canvas,
      el('div', { class: 'placer-tools' }, el('label', { for: 'pic-size' }, 'Size'), size),
      el('label', { for: 'pic-note' }, '3. How do you want it placed, and where? What is it?'), note, count,
      el('div', { class: 'row-btns' }, btn), msg);
  }

  let boardWeeks = [], boardCur = null;
  function renderBoard(b) {
    boardWeeks = b.weeks; boardCur = b.current;
    const sel = $('wk-select'); sel.replaceChildren(...b.weeks.map(w => el('option', { value: w, selected: w === b.week }, weekLabel(w, b.current))));
    const i = b.weeks.indexOf(b.week);
    $('wk-prev').disabled = i >= b.weeks.length - 1; $('wk-next').disabled = i <= 0;
    $('board-add').hidden = b.week !== b.current;
    const canvas = $('canvas'); canvas.replaceChildren();
    const notes = $('board'); notes.replaceChildren();
    $('pic-cap').textContent = b.pics.length ? 'Tap a picture to read its note.' : '';
    if (!b.pics.length) {
      canvas.append(el('div', { class: 'empty' }, b.week === b.current ? 'A blank board! Be the first to put a picture here.' : 'Nothing was on the board this week.'));
      notes.append(el('li', { class: 'muted' }, 'No pictures yet.'));
    }
    for (const p of b.pics) {
      const img = el('img', { class: 'pic', src: picUrl(p.id), alt: p.name + ': ' + p.note, title: p.name, loading: 'lazy', draggable: 'false' });
      putPic(img, p);
      const li = el('li', {}, el('b', {}, p.name + ' · ' + when(p.at)), p.note);
      const show = () => {
        canvas.querySelectorAll('.hl').forEach(n => n.classList.remove('hl')); img.classList.add('hl');
        $('pic-cap').textContent = p.name + ': ' + p.note;
      };
      img.addEventListener('click', show); li.addEventListener('click', show);
      canvas.append(img); notes.append(li);
    }
  }
  async function loadBoard(week) {
    renderBoard(await api('/board' + (week ? '?week=' + encodeURIComponent(week) : '')));
  }

  async function loadLeaders() {
    const l = await api('/leaderboard');
    const stat = (n, t) => el('div', { class: 'stat' }, el('b', {}, String(n)), el('span', {}, t));
    $('lead-stats').replaceChildren(stat(l.members, 'members'), stat(l.linked, 'linked to YouTube'), stat(fmt(l.coinsHeld), 'coins held'), stat(fmt(l.coinsEarned), 'coins earned'));
    const lead = $('leader'); lead.replaceChildren();
    if (!l.top.length) lead.append(el('li', { class: 'muted' }, 'Nobody yet. Be the first to sign in!'));
    for (const u of l.top) lead.append(el('li', {}, el('span', {}, u.rank + '. #' + u.num), el('span', {}, plural(u.balance, 'coin'))));
  }

  // ------------------------------------------------------------ views / routing
  const VIEWS = ['shop', 'item', 'earn', 'board', 'leaders', 'chat', 'account', 'admin'];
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
    if (view === 'leaders') loadLeaders().catch(() => {});
    if (view === 'admin') { if (me && me.isAdmin) loadAdmin(); else location.hash = '#shop'; }
    clearInterval(chatTimer); chatTimer = null;
    if (view === 'chat') { loadChat(true); chatTimer = setInterval(() => { if (!document.hidden) loadChat(false); }, 8000); }
    window.scrollTo(0, 0);
  }

  // ------------------------------------------------------------ public lists
  async function loadPublic(week) {
    try { await loadBoard(week); }
    catch (e) {
      $('board').replaceChildren(el('li', { class: 'muted' }, e.message));
      $('leader').replaceChildren(el('li', { class: 'muted' }, e.message));
      $('canvas').replaceChildren(el('div', { class: 'empty' }, e.message));
    }
  }

  function applyRules(r) {
    if (!r) return;
    rules = { ...rules, ...r };
    const set = (cls, txt) => document.querySelectorAll('.' + cls).forEach(n => { n.textContent = txt; });
    set('r-link', fmt(r.linkBonus)); set('r-founder', fmt(r.founderBonus)); set('r-comment', fmt(r.commentReward));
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
      el('p', { class: 'usernum' }, 'Member ', el('b', {}, '#' + m.num), m.userId <= rules.founderMaxId ? ' · Founding 100' : ''),
      el('p', { class: 'balance' }, fmt(m.balance), ' ', el('small', {}, 'SparkCoin')),
      el('p', { class: 'muted small' }, plural(m.earned, 'coin') + ' earned all time · today ' + m.todayCount + ' of ' + m.dailyCap + ' comments counted'));
    if (m.history && m.history.length) {
      const labels = { comment: 'Comment', link: 'Welcome bonus', board: 'Board post', request: 'Video request', pin: 'Pinned comment', founder: 'Founder bonus (first 100)', refund: 'Refund', grant: 'Bonus from SparkCart', chat: 'Chat message', chatfree: 'Free chat message' };
      box.append(el('details', { open: true }, el('summary', {}, 'Coin history'),
        el('ul', { class: 'hist' }, m.history.map(h => el('li', {}, (h.delta > 0 ? '+' : '') + fmt(h.delta) + ' · ' + (labels[h.reason] || h.reason) + ' · ' + when(h.created_at))))));
    }
    if (m.isAdmin) box.append(el('p', { class: 'muted small' }, 'Admin · your user # is ' + m.userId + ' (use it to give yourself test coins in the Admin tab)'));
    box.append(el('div', { class: 'row-btns' },
      el('button', { class: 'btn ghost small', type: 'button', on: { click: signOut } }, 'Sign out'),
      el('button', { class: 'btn ghost small', type: 'button', on: { click: deleteAccount } }, 'Delete my account')));

    const status = { pending: 'waiting for review', approved: 'approved', rejected: 'not accepted (refunded)', done: 'made!' };
    const mine = [...(m.posts || []).map(p => ['Board post', p]), ...(m.requests || []).map(p => [/^\[PIN\]/.test(p.text || '') ? 'Pinned comment' : 'Video request', p])];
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
      box.append(el('p', {}, 'Get a code, then post it as a comment on any SparkCart video. You get ' + plural(rules.linkBonus, 'SparkCoin') + ' as a welcome bonus' + (me && me.userId <= rules.founderMaxId ? ', plus ' + plural(rules.founderBonus, 'SparkCoin') + ' because you are one of the first ' + rules.founderMaxId + ' members.' : '.')),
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
        ul.append(el('li', {}, el('div', { class: 'meta' }, it.name + ' (#' + String(it.userId).padStart(4, '0') + ') · ' + it.status + ' · ' + when(it.at)),
          kind === 'board' ? el('img', { class: 'qthumb', src: picUrl(it.id), alt: 'Submitted picture' }) : null, it.text,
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
    $('wk-select').addEventListener('change', e => loadPublic(e.target.value));
    $('wk-prev').addEventListener('click', () => { const i = boardWeeks.indexOf($('wk-select').value); if (boardWeeks[i + 1]) loadPublic(boardWeeks[i + 1]); });
    $('wk-next').addEventListener('click', () => { const i = boardWeeks.indexOf($('wk-select').value); if (i > 0) loadPublic(boardWeeks[i - 1]); });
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
