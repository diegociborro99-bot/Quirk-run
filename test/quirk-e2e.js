// End-to-end check of Quirk Run in headless Chromium: the cabinet and its zoom, keyboard, mouse drag, phone swipes,
// the Bones, cans, lives, game over, HUD, level clear, speed.
// Needs the game served first:  npm start &   then:  node test/quirk-e2e.js
// Drives the real page through window.__qrTest.
const { chromium } = require('playwright');
const BASE = process.env.GAME_URL || 'http://localhost:8080/';
const SHOTS = process.env.SHOTS || '';
let failed = 0;
const check = (ok, msg) => { console.log((ok ? 'PASS: ' : 'FAIL: ') + msg); if (!ok) failed++; };

async function open(ctx) {
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE, { waitUntil: 'load' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__qrTest && window.__qrTest.ready(), null, { timeout: 8000 }).catch(() => {});
  const S = () => page.evaluate(() => window.__qrTest.state());
  const waitFor = async (test, ms) => {
    for (let t = 0; t < ms; t += 50) { const st = await S(); if (test(st)) return st; await page.waitForTimeout(50); }
    return S();
  };
  return { page, errors, S, waitFor };
}
// what a state field reads on every frame for a while
const watch = (page, ms, field) => page.evaluate(([ms, field]) => new Promise(done => {
  const seen = [], t0 = performance.now();
  const tick = () => { seen.push(window.__qrTest.state()[field]); performance.now() - t0 < ms ? requestAnimationFrame(tick) : done(seen); };
  requestAnimationFrame(tick);
}), [ms, field]);

(async () => {
  const browser = await chromium.launch();

  // ---------------- desktop: the cabinet, coin in, the camera flies into the screen ----------------
  const desk = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await desk.addInitScript(() => {                    // listen at the speakers: an analyser on whatever reaches them
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...rest) {
      if (dest instanceof AudioDestinationNode) {
        const an = this.context.createAnalyser(); an.fftSize = 2048;
        connect.call(this, an);
        window.__peak = () => { const d = new Float32Array(an.fftSize); an.getFloatTimeDomainData(d); return d.reduce((m, v) => Math.max(m, Math.abs(v)), 0); };
      }
      return connect.call(this, dest, ...rest);
    };
  });
  const loudness = (page, ms) => page.evaluate(ms => new Promise(done => {
    let peak = 0; const t0 = performance.now();
    const tick = () => { peak = Math.max(peak, window.__peak ? window.__peak() : 0); performance.now() - t0 < ms ? setTimeout(tick, 20) : done(peak); };
    tick();
  }), ms);
  let { page, errors, S, waitFor } = await open(desk);
  check(await page.evaluate(() => !!(window.__qrTest && window.__qrTest.ready())), 'the page loads and every image is ready');
  let st = await S();
  check(st.scene === 'title' && st.zoom === 0, 'it opens on the whole cabinet, the title on its screen');
  const full = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return r.width === innerWidth && r.height === innerHeight; });
  check(full, 'the cabinet scene fills the window');
  // the tab shows the logo's skull: a small icon for the tab, a big one for a phone's home screen
  const icons = await page.evaluate(async () => Promise.all(['icon', 'apple-touch-icon'].map(async rel => {
    const l = document.querySelector(`link[rel="${rel}"]`);
    if (!l) return `${rel}: none`;
    const im = new Image(); im.src = l.href;
    try { await im.decode(); return `${rel}: ${im.naturalWidth}x${im.naturalHeight}`; } catch { return `${rel}: broken`; }
  })));
  check(icons[0] === 'icon: 64x64' && icons[1] === 'apple-touch-icon: 180x180', `the page has its favicon (${icons.join(', ')})`);
  // the credit, small, in a corner of the screen: bottom right on the title (W 450, H 614 game px)
  const credit = () => page.evaluate(() => (window.__qrTest.texts ? window.__qrTest.texts() : []).find(t => t.str === 'CODED BY DEGOS'));
  let cr = await credit();
  check(cr && cr.right > 450 - 30 && cr.y > 614 - 40, `the title credits the coder in its bottom right corner (${JSON.stringify(cr)})`);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/qr-cabinet.png' });
  const au = () => page.evaluate(() => window.QR_AUDIO ? QR_AUDIO.state() : {});
  check((await au()).ctx === 'none', 'silent until the first key or tap (browsers forbid sound before it)');
  // the browser's own keys, and the right mouse button, do not drop a coin
  for (const k of ['Escape', 'F2', 'Shift']) await page.keyboard.press(k);
  await page.mouse.click(640, 400, { button: 'right' });
  await page.waitForTimeout(100);
  const f5 = await page.evaluate(() => { const e = new KeyboardEvent('keydown', { key: 'F5', bubbles: true, cancelable: true }); dispatchEvent(e); return e.defaultPrevented; });
  check((await S()).scene === 'title' && !f5, `Escape, F keys and a right click leave the title alone, F5 still reloads (${(await S()).scene}, F5 blocked: ${f5})`);
  await page.keyboard.press('Enter');
  st = await S();
  check(st.scene === 'zoomin', 'a key drops the coin: the camera starts flying in');
  let a = await au();
  check(a.ctx === 'running' && a.last === 'coin' && a.track === null, `the coin clinks and the attract tune stops (${JSON.stringify(a)})`);
  await page.waitForTimeout(500);
  st = await S();
  check(st.zoom > 0.1 && st.zoom < 0.95, `halfway, the camera is between the cabinet and its screen (${st.zoom.toFixed(2)})`);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/qr-zoom.png' });
  st = await waitFor(x => x.scene === 'ready', 1500);
  check(st.scene === 'ready' && st.zoom === 1, 'then the screen fills the window: READY');
  check(st.bones.length === 4 && st.bones.every(b => /^baby\//.test(b.pose)), 'four babies sit in the den');
  check((await au()).track === 'start', 'READY plays the start jingle');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/qr-ready.png' });
  st = await waitFor(x => x.scene === 'play', 3000);
  check(st.scene === 'play', 'and the game starts');
  cr = await credit();
  check(cr && cr.right > 450 - 30 && cr.y < 56, `in the game the credit sits in the top right corner, under the high score (${JSON.stringify(cr)})`);
  check((await au()).track === 'play', 'with the maze tune looping');
  const loud = await loudness(page, 800);
  check(loud > 0.05 && loud < 0.95, `the music really sounds, without clipping (peak ${loud.toFixed(2)})`);
  const box = await page.evaluate(() => window.__qrTest.screen());
  check(Math.abs(box.w / box.h - 450 / 614) < 0.01, 'the screen keeps its 450:614 shape');
  check(box.h > 720 && box.h <= 800, `the screen fills the window height (${Math.round(box.h)} px)`);
  check(Math.abs(box.x + box.w / 2 - 640) < 2, 'the screen is centred');
  check(Math.abs(box.density - 1) < 0.02, `drawn at the real pixel density, not stretched (${box.density.toFixed(2)})`);

  // ---------------- the prota alone: walking ----------------
  await page.evaluate(() => window.__qrTest.play({ cast: [] }));
  st = await S();
  check(st.x === 7 && st.y === 12 && st.score === 0 && st.halos === 104, 'starts on the start tile with 104 halos');
  check(st.pose.startsWith('walk/r1'), 'waits facing the player');
  await page.keyboard.press('ArrowLeft');
  const poses = await watch(page, 450, 'pose');
  st = await S();
  check(st.x < 6 && st.y === 12, 'arrow left moves left');
  check(st.score >= 20, 'halos are eaten on the way');
  a = await au();
  check(a.last === 'halo' && a.played.halo >= 2, `each halo blips (${a.played.halo})`);
  check(/^walk\/r0/.test(st.pose) && st.flip, 'drawn from the side, mirrored for left');
  check(poses.every(p => /^walk\//.test(p)), `eating halos does not break the walk cycle (${[...new Set(poses)].join(' ')})`);
  const before = (await S()).x;
  await page.keyboard.press('d');
  await page.waitForTimeout(34);
  st = await S();
  check(st.dir === 'R' && st.x > before, 'WASD works and reverses at once');
  await page.evaluate(() => { window.__kd = []; addEventListener('keydown', e => window.__kd.push(e.defaultPrevented)); });
  for (const k of ['Control+d', 'Meta+s', 'Alt+ArrowLeft']) await page.keyboard.press(k);
  check((await S()).dir === 'R' && (await page.evaluate(() => window.__kd.every(p => !p))), 'Ctrl/Cmd/Alt shortcuts neither steer nor get blocked');
  // mouse drag = swipe on a computer
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 60, cy, { steps: 4 });
  await page.waitForTimeout(40);
  check((await S()).dir === 'L', 'dragging the mouse left steers left');
  await page.mouse.move(cx + 20, cy, { steps: 4 });
  await page.waitForTimeout(40);
  check((await S()).dir === 'R', 'without letting go, dragging back steers right');
  await page.mouse.up();
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(cx - 60, cy, { steps: 4 });   // left would reverse at once if it steered
  await page.mouse.up({ button: 'right' });
  await page.waitForTimeout(40);
  check((await S()).dir === 'R', 'a right-button drag does not steer');
  await page.evaluate(([x, y]) => {
    const ev = (type, buttons, dx) => new PointerEvent(type, { pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, buttons, clientX: x + dx, clientY: y, bubbles: true });
    document.querySelector('canvas').dispatchEvent(ev('pointerdown', 1, 0));
    document.querySelector('canvas').dispatchEvent(ev('pointermove', 0, -60));
  }, [cx, cy]);
  await page.waitForTimeout(40);
  check((await S()).dir === 'R', 'hovering after a lost mouse release does not steer');
  // the walk cycle keeps a natural cadence (one halo left, far away, so no bites)
  await page.evaluate(() => window.__qrTest.setHalos(['2,1']));
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(100);
  const cyc = await watch(page, 600, 'pose');
  let changes = 0;
  for (let i = 1; i < cyc.length; i++) if (/^walk/.test(cyc[i]) && /^walk/.test(cyc[i - 1]) && cyc[i] !== cyc[i - 1]) changes++;
  check(changes / 0.6 >= 5 && changes / 0.6 <= 12, `the walk cycle has a natural cadence (${(changes / 0.6).toFixed(1)} poses a second)`);
  // pause
  await page.keyboard.press('p');
  const px0 = (await S()).x;
  await page.waitForTimeout(200);
  st = await S();
  check(st.paused && st.x === px0, 'P pauses the game');
  await page.keyboard.press('p');
  await page.waitForTimeout(100);
  check(!(await S()).paused, 'and P goes on');
  // the high score survives a reload
  const scored = (await S()).score;
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__qrTest && window.__qrTest.ready(), null, { timeout: 8000 }).catch(() => {});
  check((await S()).hi >= scored && scored > 0, `the high score is kept (${scored})`);
  // level clear: one halo left, eat it, celebrate, next level
  await page.evaluate(() => { window.__qrTest.play({ cast: [] }); window.__qrTest.setHalos(['6,12']); });
  await page.keyboard.press('ArrowLeft');
  let celebrated = false;
  for (let i = 0; i < 60 && (await S()).level === 1; i++) {
    if ((await S()).pose === 'actions/r0c2') celebrated = true;
    await page.waitForTimeout(80);
  }
  st = await waitFor(x => x.scene === 'play', 4000);
  check(celebrated, 'celebrates when the level is clear');
  check(st.level === 2 && st.halos === 104 && st.x === 7 && st.y === 12, 'next level: halos back, start tile');
  check(st.pose === 'walk/r1c1', `the new level starts facing the player (${st.pose})`);

  // ---------------- the Bones ----------------
  await page.evaluate(() => window.__qrTest.play());
  await page.waitForTimeout(150);
  st = await S();
  check(st.bones.find(b => b.who === 'golden').mode === 'rise', 'Golden stands up in a magic cloud first');
  st = await waitFor(x => x.bones.some(b => b.mode === 'rest' || b.mode === 'chase'), 3000);
  const out = st.bones.find(b => b.mode === 'rest' || b.mode === 'chase');
  check(out && /^walk\//.test(out.pose), `a grown-up Bone walks out of the den (${out && out.who} ${out && out.pose})`);
  // a can scares them: blue
  await page.evaluate(() => { Object.assign(window.__qrTest.core().p, { x: 2, y: 1, t: 0, dir: null, want: 'L' }); });
  st = await waitFor(x => x.scare > 0, 1000);
  const scared = st.bones.filter(b => b.mode === 'scared');
  check(scared.length > 0 && scared.every(b => b.look === 'blue' || b.look === 'white'), `a can turns the Bones out in the maze blue (${scared.length})`);
  a = await au();
  check(a.track === 'scared' && a.played.can === 1, 'the can fizzes and the scared tune plays');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/qr-scared.png' });
  // all through the scare they blink blue and white, and the prota glows with power
  const seen = new Set(), glows = [];
  for (let i = 0; i < 16; i++) { const x = await S(); x.bones.filter(b => b.mode === 'scared').forEach(b => seen.add(b.look)); glows.push(x.power); await page.waitForTimeout(60); }
  check(seen.has('blue') && seen.has('white'), `scared Bones blink blue and white all through the scare (${[...seen]})`);
  check(glows.every(g => g > 0), `the prota glows with power (${glows.map(g => g && g.toFixed(2)).join(' ')})`);
  // near its end they blink back into their own colours: a warning that they are about to be dangerous again
  await page.evaluate(() => { window.__qrTest.core().scare = 1.6; });
  const late = new Set();
  for (let i = 0; i < 12; i++) { const x = await S(); x.bones.filter(b => b.mode === 'scared').forEach(b => late.add(b.look)); await page.waitForTimeout(60); }
  check(late.has('blue') && late.has('') && !late.has('white'), `near the end they blink blue and their own colours (${[...late].map(l => l || 'own')})`);
  // caught by a Bone: a life goes
  await page.evaluate(() => {
    const s = window.__qrTest.core();
    s.scare = 0;
    for (const b of s.bones) if (b.mode === 'scared') b.mode = 'chase';
    const b = s.bones.find(x => x.mode === 'chase' || x.mode === 'rest');
    b.t = 0;
    Object.assign(s.p, { x: b.x, y: b.y, t: 0, dir: null, want: null });
  });
  st = await waitFor(x => x.pose.startsWith('actions/r1'), 1000);
  check(st.pose.startsWith('actions/r1'), 'caught: the prota gets dizzy and falls');
  a = await au();
  check(a.track === null && a.last === 'caught', 'the music stops for the fall');
  st = await waitFor(x => x.scene === 'ready', 3500);
  check(st.scene === 'ready' && st.lives === 2, 'a life is lost, READY again');
  st = await waitFor(x => x.scene === 'play', 3000);
  check(st.bones.every(b => /^baby\//.test(b.pose) || b.mode === 'rise'), 'the Bones are babies in the den again');
  // game over: back out to the cabinet
  await page.evaluate(() => { const s = window.__qrTest.core(); s.lives = 1; s.dying = 0.05; });
  st = await waitFor(x => x.scene === 'over', 1000);
  check(st.scene === 'over', 'no lives left: GAME OVER');
  check((await au()).track === 'over', 'the game over jingle plays');
  check(st.pose === 'actions/r1c2', `the prota stays down while the Bones dance (${st.pose})`);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/qr-over.png' });
  // the tube went off at the end of GAME OVER: it stays off while the camera flies out, the game is not drawn again
  st = await waitFor(x => x.scene === 'zoomout', 4000);
  await page.waitForTimeout(250);
  const dark = await page.evaluate(() => {
    const c = document.querySelector('canvas'), x = c.getContext('2d'), d = devicePixelRatio, b = QR_GAME.screenBox();
    let lit = 0, n = 0;
    for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
      const [r, g, bl] = x.getImageData(Math.round((b.x + b.w * (0.1 + 0.8 * i / 12)) * d), Math.round((b.y + b.h * (0.1 + 0.8 * j / 12)) * d), 1, 1).data;
      n++; if (0.3 * r + 0.59 * g + 0.11 * bl > 70) lit++;
    }
    return { lit, n, texts: window.__qrTest.texts().length };
  });
  if (SHOTS) await page.screenshot({ path: SHOTS + '/qr-zoomout.png' });
  check(st.scene === 'zoomout' && dark.lit === 0 && dark.texts === 0, `the screen stays off while the camera flies out (${dark.lit} of ${dark.n} points lit, ${dark.texts} words drawn)`);
  st = await waitFor(x => x.scene === 'title', 6000);
  check(st.scene === 'title' && st.zoom === 0, 'and the camera flies back out to the cabinet');
  check((await au()).track === 'title', 'where the attract tune plays');
  // sound off and on: M, or the speaker button, remembered
  await page.keyboard.press('m');
  check((await au()).muted === true, 'M turns the sound off');
  await page.waitForTimeout(150);
  const quiet = await loudness(page, 400);
  check(quiet < 0.001, `and silence it is (peak ${quiet.toFixed(4)})`);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__qrTest && window.__qrTest.ready(), null, { timeout: 8000 }).catch(() => {});
  const btn = page.locator('#sound');
  check((await au()).muted === true && (await btn.getAttribute('aria-pressed')) === 'true', 'sound off is remembered, and the speaker button shows it');
  const labelOff = await btn.getAttribute('aria-label');
  await btn.click();
  check((await au()).muted === false && (await btn.getAttribute('aria-pressed')) === 'false', 'the speaker button turns it back on');
  const labelOn = await btn.getAttribute('aria-label');
  check(labelOn === labelOff && /mute/i.test(labelOn), `a screen reader hears one name, "pressed" or not, never a contradiction (${labelOff} / ${labelOn})`);
  await page.evaluate(() => QR_AUDIO.music(null));
  const mute = [];
  for (const name of ['coin', 'halo', 'can', 'eat', 'bonus-show', 'bonus', 'extra', 'rise', 'charge', 'caught']) {
    await page.waitForTimeout(250);
    await page.evaluate(n => QR_AUDIO.sfx(n), name);
    if (await loudness(page, 300) < 0.02) mute.push(name);
  }
  check(!mute.length, 'every sound effect is audible' + (mute.length ? ': silent ' + mute.join(', ') : ''));
  check((await S()).scene === 'title', 'pressing the speaker button does not drop a coin');
  await page.evaluate(() => window.__qrTest.play({ cast: [] }));
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(60);
  check((await S()).dir === 'L', 'the arrows still steer after pressing the speaker button');

  // ---------------- speed, with the whole cast ----------------
  await page.evaluate(() => window.__qrTest.play());
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(3000);
  const perf = await page.evaluate(() => window.__qrTest.perf());
  check(perf.fps >= 50, `smooth frame rate (${perf.fps} fps)`);
  check(perf.ms < 6, `each frame is cheap (${perf.ms.toFixed(2)} ms)`);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/qr-desktop.png' });
  check(!errors.length, 'no errors in the console' + (errors.length ? ': ' + errors.join(' | ') : ''));

  const host = await desk.newPage();
  const frameErrors = [];
  host.on('pageerror', e => frameErrors.push(e.message));
  host.on('console', m => { if (m.type() === 'error') frameErrors.push(m.text()); });
  await host.setContent(`<iframe id="f" src="${BASE}" style="width:450px;height:0;border:0"></iframe>`);   // wide, but no height yet
  await host.waitForTimeout(1200);
  await host.evaluate(() => { const f = document.getElementById('f'); f.style.width = '450px'; f.style.height = '614px'; });
  await host.waitForTimeout(1200);
  const inner = host.frames().find(f => f !== host.mainFrame());                                     // the game, in its frame
  const fps = inner ? await inner.evaluate(() => window.__qrTest ? window.__qrTest.perf().fps : 0) : 0;
  check(fps > 30 && !frameErrors.length, `a page that starts with no height waits quietly and recovers when it gets one (${fps} fps${frameErrors.length ? ', ' + frameErrors.length + ' errors: ' + frameErrors[0] : ''})`);
  await host.close();

  const broken = await desk.newPage();
  const brokenErrors = [];
  broken.on('pageerror', e => brokenErrors.push(e.message));
  await broken.route('**/assets/prota.png', r => r.abort());
  await broken.goto(BASE, { waitUntil: 'load' });
  await broken.waitForTimeout(800);
  const said = await broken.evaluate(() => document.body.innerText);
  check(/could not load/i.test(said) && !brokenErrors.length, 'missing images: a message, not a blank screen' + (brokenErrors.length ? ': ' + brokenErrors.join(' | ') : ''));
  await broken.close();
  await desk.close();
  // reduced motion: the camera cuts between the cabinet and its screen instead of flying
  const calm = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const cp = await open(calm);
  await cp.page.keyboard.press('Enter');
  await cp.page.waitForTimeout(200);
  let cs = await cp.S();
  const cutIn = cs.scene === 'ready' && cs.zoom === 1;
  await cp.page.evaluate(() => { const s = window.__qrTest.core(); s.lives = 1; s.dying = 0.05; });
  await cp.waitFor(x => x.scene === 'over', 4000);
  const flown = [];
  for (let i = 0; i < 90 && (cs = await cp.S()).scene !== 'title'; i++) { if (cs.zoom > 0.02 && cs.zoom < 0.98) flown.push(+cs.zoom.toFixed(2)); await cp.page.waitForTimeout(50); }
  check(cutIn && !flown.length && cs.scene === 'title', `with reduced motion the camera cuts, in and out, without flying (in: ${cutIn}, flying at ${flown.slice(0, 4).join(', ')})`);
  await calm.close();
  // an older browser (Safari before 16, Firefox before 112) has no rounded-rectangle path: the game still runs
  const old = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await old.addInitScript(() => { delete CanvasRenderingContext2D.prototype.roundRect; });
  const oldPage = await open(old);
  await oldPage.page.waitForTimeout(500);
  const oldOk = await oldPage.page.evaluate(() => !!(window.__qrTest && window.__qrTest.ready()));
  check(oldOk && !oldPage.errors.length, 'an older browser without roundRect still runs the game' + (oldPage.errors.length ? ': ' + oldPage.errors.join(' | ') : ''));
  await old.close();
  // and whatever else stops it starting shows a message, never a blank page
  const odd = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await odd.addInitScript(() => { CanvasRenderingContext2D.prototype.createRadialGradient = () => { throw new Error('no gradients here'); }; });
  const oddPage = await odd.newPage();
  await oddPage.goto(BASE, { waitUntil: 'load' });
  await oddPage.waitForTimeout(800);
  check(/could not/i.test(await oddPage.evaluate(() => document.body.innerText)), 'a failure while starting shows a message, not a blank screen');
  await odd.close();

  // ---------------- phone ----------------
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  // a phone's sound rule, as the HTML standard and real phones apply it (headless Chromium does not): sound may start
  // only just after a key, a mouse press or a finger LIFTED, never on a finger touching down
  await phone.addInitScript(() => {
    let at = -1e9;
    const gesture = e => e.type === 'pointerdown' ? e.pointerType === 'mouse' : e.type === 'pointerup' ? e.pointerType !== 'mouse' : true;
    for (const t of ['keydown', 'mousedown', 'pointerdown', 'pointerup', 'touchend']) addEventListener(t, e => { if (gesture(e)) at = performance.now(); }, true);
    const active = () => performance.now() - at < 5000;
    const Real = window.AudioContext;
    window.AudioContext = class extends Real {
      constructor(...a) { super(...a); if (!active()) super.suspend(); }
      resume() { return active() ? super.resume() : Promise.resolve(); }
    };
  });
  ({ page, errors, S, waitFor } = await open(phone));
  const cdp = await phone.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  if (SHOTS) await page.screenshot({ path: SHOTS + '/qr-phone-cabinet.png' });
  const fits = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return [r.width, r.height, innerWidth, innerHeight]; });
  check(fits[0] === fits[2] && fits[1] === fits[3], `on a phone the cabinet scene fills the window, no more (${fits.slice(0, 2).map(Math.round).join('x')})`);
  // above and below the cabinet a tall phone shows the arcade room, softly, not a flat empty band
  const bands = await page.evaluate(() => {
    const c = document.querySelector('canvas'), x = c.getContext('2d'), d = devicePixelRatio;
    const at = (cx, cy) => Array.from(x.getImageData(Math.round(cx * d), Math.round(cy * d), 1, 1).data.slice(0, 3));
    return [at(60, 40), at(330, 40), at(60, innerHeight - 40), at(330, innerHeight - 40)];
  });
  check(new Set(bands.map(String)).size > 1 && bands.every(p => p.some(v => v > 20)), `a tall phone shows the room around the cabinet (${bands.map(p => p.join(',')).join(' / ')})`);
  await touch('touchStart', [{ x: 195, y: 300 }]);
  await touch('touchEnd', []);
  st = await waitFor(x => x.scene === 'ready', 2500);
  check(st.scene === 'ready', 'a tap drops the coin on a phone');
  const tapSound = await page.evaluate(() => QR_AUDIO.state().ctx);
  check(tapSound === 'running', `and the sound starts with that tap, as a phone allows (${tapSound})`);
  await page.evaluate(() => window.__qrTest.play({ cast: [] }));
  const pb = await page.evaluate(() => window.__qrTest.screen());
  check(pb.w > 360 && pb.x >= 0 && pb.x + pb.w <= 390, `the screen fits the phone width (${Math.round(pb.w)} px)`);
  const backing = await page.evaluate(() => { const c = document.querySelector('canvas'); return [c.width, c.height, Math.round(innerWidth * devicePixelRatio), Math.round(innerHeight * devicePixelRatio)]; });
  check(Math.abs(pb.density - 1) < 0.02 && backing[0] === backing[2] && backing[1] === backing[3],
    `drawn at the phone's own pixel density (${pb.density.toFixed(2)}, canvas ${backing[0]}x${backing[1]} for ${backing[2]}x${backing[3]} screen pixels)`);
  const px = pb.x + pb.w / 2, py = pb.y + pb.h / 2;
  await touch('touchStart', [{ x: px, y: py }]);
  for (let i = 1; i <= 5; i++) await touch('touchMove', [{ x: px - i * 12, y: py }]);
  await page.waitForTimeout(60);
  check((await S()).dir === 'L', 'a swipe left steers left, before the finger is lifted');
  for (let i = 1; i <= 4; i++) await touch('touchMove', [{ x: px - 60 + i * 10, y: py }]);
  await page.waitForTimeout(60);
  check((await S()).dir === 'R', 'the same finger can swipe back right');
  await touch('touchEnd', []);
  // a second finger landing and lifting does not take the steering away from the first
  const A = (x) => ({ x, y: py, id: 1 }), B = { x: px + 80, y: py + 100, id: 2 };
  await touch('touchStart', [A(px)]);
  for (let i = 1; i <= 3; i++) await touch('touchMove', [A(px - i * 12)]);
  await touch('touchStart', [A(px - 36), B]);
  await touch('touchEnd', [B]);                       // CDP lists the finger that lifts
  await page.waitForTimeout(40);
  const mid = (await S()).dir;
  for (let i = 1; i <= 4; i++) await touch('touchMove', [A(px - 36 + i * 12)]);
  await page.waitForTimeout(60);
  check(mid === 'L' && (await S()).dir === 'R', 'a second finger does not break the first one\'s swipe');
  await touch('touchEnd', []);
  // No scroll/zoom check here: headless Chromium does not pan or pinch-zoom from synthetic touches, so it could not fail.
  // touch-action: none is what keeps the browser off the gesture; 'the same finger can swipe back right' fails without it.
  if (SHOTS) await page.screenshot({ path: SHOTS + '/qr-phone.png' });
  check(!errors.length, 'no errors on the phone' + (errors.length ? ': ' + errors.join(' | ') : ''));

  await browser.close();
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
})();
