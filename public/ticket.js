// Quirk Run, the ticket printer beside the cabinet. After GAME OVER it prints a ticket of the run in two inks;
// you tear it off and it opens big, on a card to save or share. Nothing is sent anywhere.
// The page uses window.QR_TICKET = { scene, print, waiting, busy, state }; it reads the game through window.QR_GAME.
// In Node it exports the parts that need no browser, for scripts/quirk-run/ticket-test.js.
(() => {
  // ---------- what needs no browser ----------
  // only what a nick can hold: letters, digits, _ . - and a leading @; what you see is what gets printed
  const cleanTyped = s => (s.startsWith('@') ? '@' : '') + s.replace(/^@+/, '').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 15);
  const onTicket = nick => { const n = nick.replace(/^@+/, ''); return n ? '@' + n : 'anonymous'; };
  const pad6 = n => String(n).padStart(6, '0');
  const code = (run, score) => `QR-${run}-${pad6(score)}`;
  // the drawings print in two inks: navy for the dark, pink for the middle tones, bare paper for the light
  function ink(r, g, b, a) {
    if (a < 100) return null;
    const l = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
    return l < 0.42 ? 'navy' : l < 0.78 ? 'pink' : null;
  }
  // where the points came from; a caught Bone's worth depends on the chain, so the Bones get what is left
  function breakdown({ score, stats }, R) {
    const value = Object.fromEntries(R.BONUS);
    const items = Object.entries(stats.items || {});
    const itemPts = items.reduce((a, [k, n]) => a + n * (value[k] || 0), 0);
    const halos = stats.halos * R.HALO, cans = stats.cans * R.CAN;
    return [
      { key: 'halos', count: stats.halos, points: halos },
      { key: 'cans', count: stats.cans, points: cans },
      { key: 'bones', count: Object.values(stats.bones || {}).reduce((a, n) => a + n, 0), points: score - halos - cans - itemPts },
      { key: 'items', count: items.reduce((a, [, n]) => a + n, 0), points: itemPts },
    ];
  }
  if (typeof window === 'undefined') { module.exports = { cleanTyped, onTicket, code, ink, breakdown }; return; }

  // ---------- the printer ----------
  const NICK_KEY = 'quirkrun.nick', RUNS_KEY = 'quirkrun.runs', HI_KEY = 'quirkrun.hi';
  const CALM = matchMedia('(prefers-reduced-motion: reduce)');
  const PRINT = 2.6, STEPS = 48;               // seconds the paper takes to come out, in this many jerks
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode: this visit only */ } },
  };
  const sound = n => window.QR_AUDIO && QR_AUDIO.sfx(n);

  const prn = document.createElement('section');
  prn.id = 'prn'; prn.className = 'away'; prn.setAttribute('aria-label', 'Ticket printer');
  prn.innerHTML = `
    <div class="chute" id="chute" hidden><img id="paper" alt="Your ticket, coming out of the printer"></div>
    <div class="pbody">
      <input id="nick" maxlength="40" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
        enterkeyhint="done" placeholder="@yourname" aria-label="Your nickname for the ticket" aria-describedby="nickHint">
      <span id="nickHint" class="sr" aria-live="polite"></span>
      <div class="row">
        <div class="lcd" id="lcd" aria-live="polite"><span id="lcdT"></span><b id="lcdB"></b><i id="lcdP"></i></div>
        <button class="pbtn" id="pbtn" type="button" disabled>Print</button>
      </div>
      <span class="brand" aria-hidden="true">QUIRK TICKETS</span>
    </div>`;
  const ov = document.createElement('div');
  ov.id = 'tov'; ov.hidden = true;
  ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'tovt');
  ov.innerHTML = `
    <div class="sheet">
      <div class="sh"><h2 id="tovt">Your ticket</h2><button class="x" id="tclose" type="button" aria-label="Close">×</button></div>
      <img id="tcard" alt="">
      <p id="tmsg" aria-live="polite"></p>
      <div class="acts">
        <button id="tshare" type="button" hidden>Share</button>
        <button id="tsave" type="button">Save image</button>
        <button id="tagain" type="button">Play again</button>
      </div>
    </div>`;
  document.body.append(prn, ov);
  const $ = id => document.getElementById(id);
  const el = { chute: $('chute'), paper: $('paper'), nick: $('nick'), hint: $('nickHint'), lcd: $('lcd'), top: $('lcdT'), big: $('lcdB'),
    bar: $('lcdP'), btn: $('pbtn'), card: $('tcard'), msg: $('tmsg'), share: $('tshare'), save: $('tsave'), again: $('tagain'), close: $('tclose') };
  el.nick.value = store.get(NICK_KEY) || '';

  let st = 'idle', job = 0, run = 0, sum = null, nick = '', receipt = null, cardBlob = null, cardPng = null, cardCanvas = null;
  let asked = false, skipped = false, shown = false, mode = 'side';

  const put = (node, words) => { if (node.textContent !== words) node.textContent = words; };   // the LCD is read aloud: only changes count
  function lcd(top, big) { el.lcd.classList.remove('prog'); put(el.top, top); put(el.big, big); }
  function progress(p) { el.lcd.classList.add('prog'); put(el.top, 'PRINTING'); el.bar.style.width = `${Math.round(p * 100)}%`; }
  function button(label, enabled, go = false) { el.btn.textContent = label; el.btn.disabled = !enabled; el.btn.classList.toggle('go', go); }
  const hasNick = () => cleanTyped(el.nick.value).replace(/^@/, '').length >= 2;

  function idle() {
    st = 'idle'; job++; sum = null; asked = false;
    el.chute.hidden = true; el.paper.className = '';
    el.nick.readOnly = false; el.nick.classList.remove('ask'); el.hint.textContent = '';
    lcd('HI SCORE', pad6(+store.get(HI_KEY) || 0));
    button('Prints after a game', false);
  }
  function ready() {
    st = 'ready'; asked = false;
    lcd('TOTAL', String(sum.score));
    button('Print ticket', true, true);
    if (shown) el.btn.focus({ preventScroll: true });
  }
  // no nick yet: the first press shows where it goes, the second prints without one
  function ask() {
    asked = true;
    const short = cleanTyped(el.nick.value).replace(/^@/, '').length === 1;
    lcd(short ? 'TOO SHORT' : 'NO NAME YET', short ? '2+ LETTERS' : 'TYPE ONE');
    button('Print without name', true, true);
    el.hint.textContent = `${short ? 'That nickname is too short.' : 'No nickname yet.'} Type 2 to 15 letters, digits, dots, dashes or underscores, or press Print again to print without a name.`;
    el.nick.classList.remove('ask'); void el.nick.offsetWidth; el.nick.classList.add('ask');   // restart the shake
    el.nick.focus({ preventScroll: true });
  }
  // once a nick is there, the printer goes back to printing it
  function syncAsk() {
    if (st === 'ready' && asked && hasNick()) {
      asked = false; el.hint.textContent = ''; el.nick.classList.remove('ask');
      lcd('TOTAL', String(sum.score)); button('Print ticket', true, true);
    }
  }

  async function doPrint() {
    if (st !== 'ready') return;
    if (window.QR_AUDIO) QR_AUDIO.unlock();
    if (!hasNick() && !asked && !skipped) { ask(); return; }
    if (!hasNick()) skipped = true;                                     // asked once this visit: not again
    const mine = ++job;
    st = 'printing'; el.hint.textContent = ''; el.nick.classList.remove('ask');
    const typed = hasNick() ? cleanTyped(el.nick.value) : '';
    nick = onTicket(typed);
    store.set(NICK_KEY, typed);
    el.nick.blur(); el.nick.readOnly = true;
    button('Printing', false);
    progress(0);
    receipt = drawReceipt();
    slotPx = 0;
    el.paper.style.transform = 'translateY(100%)';
    el.chute.hidden = false; sizeChute();
    try { await el.paper.decode(); } catch { /* best effort */ }
    if (mine !== job) return;
    const t0 = performance.now(), dur = (CALM.matches ? 0.5 : PRINT) * 1000;
    let jerk = -1;
    await new Promise(done => {
      const frame = now => {
        if (mine !== job) return done();
        const p = Math.min(1, (now - t0) / dur), q = Math.floor(p * STEPS);
        if (q !== jerk) { jerk = q; sound('tick'); slide(1 - q / STEPS); }
        progress(p);
        p < 1 ? requestAnimationFrame(frame) : done();
      };
      requestAnimationFrame(frame);
    });
    if (mine !== job) return;
    st = 'tear';
    el.paper.classList.add('tear');
    lcd('READY', 'TEAR OFF');
    button('Tear off', true, true);
    el.btn.focus({ preventScroll: true });
  }
  function doTear() {
    if (st !== 'tear') return;
    const mine = job;
    st = 'done';
    sound('rip');
    el.paper.classList.remove('tear'); el.paper.classList.add('torn');
    lcd('DONE', 'THANK YOU');
    button('Play again', true);
    el.nick.readOnly = false;
    setTimeout(() => {
      el.chute.hidden = true; el.paper.className = '';
      if (mine === job) openCard();                                     // not if a new game started meanwhile
    }, CALM.matches ? 40 : 520);
  }
  function playAgain() { if (window.QR_GAME) QR_GAME.start(); }

  el.btn.addEventListener('click', e => {
    if (e.detail > 1) return;                                           // the second click of a double click is not a second press
    if (st === 'ready') doPrint(); else if (st === 'tear') doTear(); else if (st === 'done') playAgain();
  });
  el.paper.addEventListener('click', doTear);                          // tap the ticket itself to tear it off
  el.nick.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.keyCode !== 229) { e.preventDefault(); if (!e.repeat) doPrint(); }   // 229: an IME committing a word
    e.stopPropagation();
  });
  function tidyNick() {
    const v = el.nick.value, next = cleanTyped(v);
    if (next !== v) {
      const pos = Math.min(cleanTyped(v.slice(0, el.nick.selectionStart ?? v.length)).length, next.length);
      el.nick.value = next;
      try { el.nick.setSelectionRange(pos, pos); } catch { /* not focused */ }
    }
    syncAsk();
  }
  el.nick.addEventListener('input', e => (e.isComposing ? syncAsk() : tidyNick()));
  el.nick.addEventListener('compositionend', tidyNick);
  el.nick.addEventListener('animationend', () => el.nick.classList.remove('ask'));

  // ---------- where it stands: right of the cabinet, or below its screen when there is no room ----------
  function place() {
    if (!window.QR_GAME || !QR_GAME.ready()) return;
    const m = QR_GAME.machineBox(0), W = innerWidth, H = innerHeight;
    const room = W - (m.x + m.w), w = Math.min(250, room - 24);
    if (w >= 150) {
      mode = 'side';
      prn.style.width = `${w}px`;
      prn.style.left = `${m.x + m.w + Math.min(36, (room - w) / 2)}px`;
      prn.style.bottom = `${Math.max(14, H - (m.y + m.h * 0.97))}px`;
    } else {
      mode = 'below';
      const bw = Math.min(380, W - 24);
      prn.style.width = `${bw}px`;
      prn.style.left = `${(W - bw) / 2}px`;
      prn.style.bottom = 'max(12px, env(safe-area-inset-bottom))';
    }
    prn.dataset.mode = mode;
    sizeChute();
  }
  // the paper is as wide as fits the room above the printer
  // on whole screen pixels, and the paper drawn at exactly that many pixels: sharp, never squeezed or between two pixels
  let slotPx = 0;
  function sizeChute() {
    if (!receipt) return;
    const d = devicePixelRatio || 1, box = prn.getBoundingClientRect(), pw = prn.offsetWidth;
    const w = Math.floor(Math.min(pw * 0.76, 210, (box.top - 6) * receipt.width / receipt.height) * d) / d;
    el.chute.style.width = `${w}px`;
    el.chute.style.left = `${Math.round((box.left + (pw - w) / 2) * d) / d - box.left}px`;
    if (Math.round(w * d) !== slotPx) { slotPx = Math.round(w * d); el.paper.src = drawReceipt(slotPx / RW).toDataURL('image/png'); }
    if (st !== 'printing') slide(st === 'tear' ? 0 : 1);
  }
  function slide(f) {                                                   // f: how much of the paper is still inside
    const d = devicePixelRatio || 1, base = el.chute.getBoundingClientRect().top, h = el.chute.offsetHeight;
    el.paper.style.transform = `translateY(${Math.round((base + f * h) * d) / d - base}px)`;
  }
  function show(on) {
    shown = on;
    prn.classList.toggle('away', !on);
  }
  addEventListener('resize', place);

  function scene(name) {
    if (name === 'title') { place(); show(true); return; }
    show(false);
    closeCard(true);
    if (st !== 'idle') idle();                                          // a new game: a ticket not taken is gone
  }
  function print(summary) {
    run = (+store.get(RUNS_KEY) || 0) + 1;
    store.set(RUNS_KEY, String(run));
    sum = summary;
    job++; receipt = null; el.chute.hidden = true; el.paper.className = '';
    ready();
  }

  // ---------- the ticket ----------
  const RW = 576, P = 36, K = 2;                                        // logical width, margin, pixels per logical pixel
  const PAPER = '#fbf3e0', NAVY = '#1d2150', PINK = '#e23f8c', RGB = { navy: [29, 33, 80], pink: [226, 63, 140] };
  const MONO = 'Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", "Courier New", monospace';
  const F = (w, size) => `${w} ${size}px ${MONO}`;
  const NAMES = { golden: 'Golden', gum: 'Gum', fire: 'Fire', ooze: 'Ooze' };
  const IDS = { golden: 1427, gum: 1836, fire: 364, ooze: 286 };
  const ITEM_NAMES = { donut: 'Donut', pizza: 'Pizza', icecream: 'Ice cream', watermelon: 'Watermelon', ufo: 'UFO', bulb: 'Light bulb', coin: 'Gold coin' };
  const ITEM_ART = { donut: 'items/r0c1', pizza: 'items/r0c2', icecream: 'items/r0c3', watermelon: 'items/r1c0', ufo: 'items/r1c1', bulb: 'items/r1c2', coin: 'items/r1c3' };
  const inked = new Map();
  let printed = [];                                     // the pixel words on the last ticket, for the tests
  // a picture redrawn in the printer's two inks
  function inkCopy(key, src, sx, sy, sw, sh) {
    if (inked.has(key)) return inked.get(key);
    const c = document.createElement('canvas');
    c.width = sw; c.height = sh;
    const x = c.getContext('2d');
    x.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
    const d = x.getImageData(0, 0, sw, sh), p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      const k = ink(p[i], p[i + 1], p[i + 2], p[i + 3]);
      if (!k) { p[i + 3] = 0; continue; }
      [p[i], p[i + 1], p[i + 2]] = RGB[k]; p[i + 3] = 255;
    }
    x.putImageData(d, 0, 0);
    inked.set(key, c);
    return c;
  }
  function frame(who, id, part = 1) {
    const art = QR_GAME.art(), f = art.atlas[who].frames[id];
    return inkCopy(`${who}/${id}/${part}`, art.img[who], f.x, f.y, f.w, Math.round(f.h * part));
  }
  const hash = str => { let h = 2166136261; for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
  function prng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function barcode(g, x, y, w, h, seed) {
    const r = prng(seed);
    g.fillStyle = NAVY;
    let p = x;
    const guard = () => { g.fillRect(p, y, 2, h + 6); p += 4; g.fillRect(p, y, 2, h + 6); p += 4; };
    guard();
    while (p < x + w - 14) { const bw = 1 + ((r() * 3) | 0); g.fillRect(p, y, bw, h); p += bw + 1 + ((r() * 3) | 0); }
    p = x + w - 8;
    guard();
  }
  function paperPath(g, w, h) {
    const t = 8, d = 6;
    g.beginPath(); g.moveTo(0, d);
    for (let x = 0; x < w; x += 2 * t) { g.lineTo(Math.min(w, x + t), 0); g.lineTo(Math.min(w, x + 2 * t), d); }
    g.lineTo(w, h - d);
    for (let x = w; x > 0; x -= 2 * t) { g.lineTo(Math.max(0, x - t), h); g.lineTo(Math.max(0, x - 2 * t), h - d); }
    g.closePath();
  }

  function drawReceipt(k = K) {
    const R = QUIRK_CORE.RULES, s = sum.stats;
    const date = new Date(sum.date).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    const rows = breakdown(sum, R);
    const items = Object.entries(s.items || {});
    const logo = QR_GAME.art().logo;
    const layout = g => {
      let y = 0;
      const T = (text, x, yy, font, align = 'left', color = NAVY) => {
        if (!g) return;
        g.font = font; g.textAlign = align; g.fillStyle = color; g.fillText(text, x, yy);
      };
      // the game's own 5x7 pixel letters, for the headings and the big numbers
      const PX = (text, x, yy, px, align = 'left', color = NAVY) => {
        if (!g) return;
        const w = (text.length * 6 - 1) * px, left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
        g.fillStyle = color;
        [...text].forEach((ch, i) => { for (const [a, b] of QR_GAME.glyphs[ch] || []) g.fillRect(left + (i * 6 + a) * px, yy + b * px, px, px); });
        printed.push({ str: text, x: left, y: yy, right: left + w, px });
      };
      const pic = (c, x, yy, z) => { if (g) { g.imageSmoothingEnabled = k * z < 1; g.imageSmoothingQuality = 'high'; g.drawImage(c, x, yy, c.width * z, c.height * z); } };   // shrunk: averaged, not dropped
      const row = (a, b, bold) => { y += 25; T(a, P, y, F(400, 15)); T(b, RW - P, y, F(bold ? 700 : 400, 15), 'right'); };
      const dash = (color = NAVY) => { y += 18; if (g) { g.fillStyle = color; for (let x = P; x < RW - P; x += 10) g.fillRect(x, y, 5, 2); } y += 4; };

      y = 30;
      const lw = 360, lh = lw * logo.height / logo.width;
      if (g) { g.imageSmoothingEnabled = true; g.drawImage(inkCopy('logo', logo, 0, 0, logo.width, logo.height), (RW - lw) / 2, y, lw, lh); }
      y += lh + 14;
      PX('ARCADE TICKET', RW / 2, y, 2, 'center', PINK);
      y += 10;
      dash(PINK);
      row('Player', nick, true);
      row('Date', date);
      row('Run', `#${run}`);
      row('Level reached', String(sum.level));
      row('Best chain', s.best ? `${s.best} Bone${s.best > 1 ? 's' : ''} in one scare` : '-');
      dash();
      y += 22;
      PX('FINAL SCORE', P, y, 2);
      y += 26;
      PX(String(sum.score), P, y, 7, 'left', PINK);
      PX('PTS', RW - P, y + 21, 2, 'right');
      y += 49;
      dash();
      y += 22;
      PX(`BONES CAUGHT ${rows[2].count}`, P, y, 2);
      y += 14;
      for (const who of QUIRK_CORE.CAST) {
        const n = (s.bones || {})[who] || 0, face = frame(who, 'walk/r1c1', 0.55), z = 46 / face.height;
        const top = y + 10;
        if (g) g.globalAlpha = n ? 1 : 0.35;
        pic(face, P + 26 - face.width * z / 2, top, z);
        T(`${NAMES[who]} #${IDS[who]}`, P + 64, top + 20, F(700, 16));
        T(n ? `sent home ${n === 1 ? 'once' : n + ' times'}` : 'got away', P + 64, top + 39, F(400, 13));
        PX(`X${n}`, RW - P, top + 12, 3, 'right', n ? PINK : NAVY);
        if (g) g.globalAlpha = 1;
        y = top + 46;
      }
      dash();
      y += 22;
      PX(`TREATS ${rows[3].count}`, P, y, 2);
      y += 14;
      if (!items.length) { y += 26; T('None this time. They are worth a detour.', P, y, F(400, 14)); }
      for (const [item, n] of items) {
        const top = y + 10, icon = frame('props', ITEM_ART[item]), z = 2;
        pic(icon, P + 26 - icon.width * z / 2, top, z);
        T(`${ITEM_NAMES[item] || item}${n > 1 ? ` x${n}` : ''}`, P + 64, top + 27, F(700, 16));
        T(`+${n * (Object.fromEntries(R.BONUS)[item] || 0)}`, RW - P, top + 27, F(700, 16), 'right', PINK);
        y = top + 44;
      }
      dash();
      const label = { halos: 'Halos', cans: 'Cans', bones: 'Bones', items: 'Treats' };
      for (const r of rows) row(`${label[r.key]} ${r.count}${r.key === 'halos' ? ` x ${R.HALO}` : r.key === 'cans' ? ` x ${R.CAN}` : ''}`, String(r.points));
      y += 40;
      PX('TOTAL', P, y - 21, 3);
      PX(String(sum.score), RW - P, y - 21, 3, 'right', PINK);
      dash(PINK);
      y += 16;
      if (g) barcode(g, P, y, RW - 2 * P, 64, hash(nick + sum.score + run));
      y += 64 + 26;
      T(code(run, sum.score), RW / 2, y, F(400, 13), 'center');
      y += 18;
      const hero = frame('prota', 'actions/r0c2');
      pic(hero, (RW - hero.width * 2) / 2, y, 2);
      y += hero.height * 2 + 18;
      PX('THANKS FOR PLAYING!', RW / 2, y, 2, 'center', PINK);
      y += 36;
      T('Unofficial fan game. Not affiliated with Quirkies.', RW / 2, y, F(400, 12), 'center');
      y += 22;
      PX(QR_GAME.credit, RW - P, y, 1.5, 'right', QR_GAME.dim);       // as on the screen: small, faded, in the corner
      y += 11 + 20;
      return y;
    };
    printed = [];
    const h = Math.ceil(layout(null));
    const c = document.createElement('canvas');
    c.width = Math.round(RW * k); c.height = Math.ceil(h * k);
    const g = c.getContext('2d');
    g.scale(c.width / RW, c.width / RW);
    g.fillStyle = PAPER; paperPath(g, RW, h); g.fill();
    layout(g);
    return c;
  }
  // the card to keep: the ticket on the arcade's carpet
  function drawCard(rc) {
    const c = document.createElement('canvas');
    c.width = 1080; c.height = 1350;
    const g = c.getContext('2d');
    g.fillStyle = '#1e123e'; g.fillRect(0, 0, 1080, 1350);
    const dots = ['#ff4fb8', '#3fe0d0', '#ffd65c'], r = prng(hash(code(run, sum.score)));
    for (let i = 0; i < 160; i++) { g.globalAlpha = 0.35; g.fillStyle = dots[i % 3]; g.fillRect(r() * 1080, r() * 1350, 10, 4); }
    g.globalAlpha = 1;
    const lw = rc.width / K, lh = rc.height / K, sc = Math.min(640 / lw, 1180 / lh);
    g.save();
    g.translate(540, 640); g.rotate(-0.014);
    g.shadowColor = 'rgba(0, 0, 0, 0.5)'; g.shadowBlur = 46; g.shadowOffsetY = 20;
    g.drawImage(rc, -lw * sc / 2, -lh * sc / 2, lw * sc, lh * sc);
    g.restore();
    const px = 4, text = 'QUIRK RUN  UNOFFICIAL FAN GAME', w = (text.length * 6 - 1) * px;
    g.fillStyle = '#ffd65c';
    [...text].forEach((ch, i) => { for (const [a, b] of QR_GAME.glyphs[ch] || []) g.fillRect((1080 - w) / 2 + (i * 6 + a) * px, 1300 + b * px, px, px); });
    return c;
  }

  // ---------- the card, big: save it or share it ----------
  const canShareFiles = (() => {
    try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.png', { type: 'image/png' })] })); } catch { return false; }
  })();
  el.share.hidden = !canShareFiles;
  const fileName = () => `quirk-run-${sum ? sum.score : 0}.png`;
  const say = m => { el.msg.textContent = m; };
  // inside a Claude artifact the page's frame may not download by itself: its host saves the file instead
  let host = null;
  if (window.claude && typeof claude.use === 'function') claude.use('downloads').then(d => { host = d; }, () => {});
  const behind = () => [document.getElementById('game'), prn, document.getElementById('sound')].filter(Boolean);
  function openCard() {
    cardCanvas = drawCard(receipt);
    cardBlob = null;                                                    // made once: Save waits for it, Share needs it ready
    cardPng = new Promise(done => cardCanvas.toBlob(b => { cardBlob = b; done(b); }, 'image/png'));
    el.card.src = cardCanvas.toDataURL('image/png');
    el.card.alt = `Quirk Run ticket for ${nick}: ${sum.score} points, run ${run}`;
    say(canShareFiles ? 'Share it, or save it to your device.' : 'Save it and show it off.');
    ov.hidden = false;
    for (const e of behind()) e.inert = true;
    (canShareFiles ? el.share : el.save).focus();
  }
  function closeCard(silent) {
    if (ov.hidden) return;
    ov.hidden = true;
    for (const e of behind()) e.inert = false;
    if (!silent && shown) el.btn.focus({ preventScroll: true });
  }
  el.close.addEventListener('click', () => closeCard());
  ov.addEventListener('click', e => { if (e.target === ov) closeCard(); });
  ov.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeCard(); } e.stopPropagation(); });
  el.again.addEventListener('click', () => { closeCard(true); playAgain(); });
  el.save.addEventListener('click', async () => {
    const blob = cardBlob || await cardPng;
    if (host) {
      try { await host.save({ filename: fileName(), data: blob }); say('Saved.'); }
      catch (err) { say(err && err.code === 'declined' ? 'Not saved.' : 'Saving is blocked here. Right-click or long-press the picture to keep it.'); }
      return;
    }
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = fileName();
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    say('Saved to your downloads.');
  });
  el.share.addEventListener('click', async () => {
    if (!cardBlob) { say('The image is still being made. Try again in a second.'); return; }
    try {
      await navigator.share({ files: [new File([cardBlob], fileName(), { type: 'image/png' })], text: `I scored ${sum.score} in Quirk Run, an unofficial Quirkies fan game.` });
      say('Shared.');
    } catch (err) {
      if (err && err.name !== 'AbortError') say('Sharing was blocked. Use Save image instead.');
    }
  });

  idle();
  window.QR_TICKET = {
    scene, print,
    waiting: () => st === 'ready' || st === 'printing' || st === 'tear' || !ov.hidden,   // a key would throw the ticket away
    busy: () => st === 'printing' || st === 'tear' || !ov.hidden,                       // even a tap on the screen would
    state: () => ({ st, shown, mode, nick, run, lcd: [el.top.textContent, el.big.textContent],
      paper: receipt ? { w: receipt.width, h: receipt.height } : null, printed }),
  };
  if (window.QR_GAME && QR_GAME.ready()) scene(QR_GAME.scene());
})();
