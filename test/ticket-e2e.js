// End-to-end check of Quirk Run's ticket printer in headless Chromium: where it stands, the nick, printing,
// tearing off, saving, and that a waiting ticket is not lost to a stray key.
// Needs the game served first:  npm start &   then:  node test/ticket-e2e.js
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
  const T = () => page.evaluate(() => window.QR_TICKET ? QR_TICKET.state() : {});
  const scene = () => page.evaluate(() => window.__qrTest.scene());
  const waitFor = async (test, ms) => {
    for (let t = 0; t < ms; t += 50) { const st = await T(); if (test(st)) return st; await page.waitForTimeout(50); }
    return T();
  };
  // a quick game: some points, then no lives left; resolves back on the title with the ticket ready
  const gameOver = async (points = 1230) => {
    await page.evaluate(p => {
      window.__qrTest.play();
      const s = window.__qrTest.core();
      Object.assign(s.stats, { halos: 50, cans: 2, bones: { golden: 1, gum: 1, fire: 0, ooze: 0 }, items: { donut: 1 }, best: 2 });
      s.score = p; s.lives = 1; s.dying = 0.05;
    }, points);
    for (let t = 0; t < 7000 && (await scene()) !== 'title'; t += 100) await page.waitForTimeout(100);
  };
  const box = sel => page.evaluate(sel => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, shown: getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > 0.5 }; }, sel);
  return { page, errors, T, scene, waitFor, gameOver, box };
}

(async () => {
  const browser = await chromium.launch();

  // ---------------- desktop ----------------
  const desk = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  let { page, errors, T, scene, waitFor, gameOver, box } = await open(desk);
  await page.waitForTimeout(400);                    // the printer fades in
  let st = await T();
  let prn = await box('#prn');
  const m = await page.evaluate(() => QR_GAME.machineBox(0));
  check(prn && prn.shown, 'the printer stands beside the cabinet');
  check(prn && prn.x >= m.x + m.w - 4 && prn.x + prn.w <= 1280 && prn.y + prn.h <= 800, `to its right, inside the window (printer x ${prn && Math.round(prn.x)}, cabinet ends at ${Math.round(m.x + m.w)})`);
  check(st.st === 'idle' && st.lcd[0] === 'HI SCORE' && (await page.locator('#pbtn').isDisabled()), 'with nothing to print it shows the high score and its button rests');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/tk-idle.png' });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  prn = await box('#prn');
  check(!prn.shown, 'it steps away while the camera flies into the screen');

  await gameOver();
  st = await waitFor(x => x.st === 'ready', 1500);
  await page.waitForTimeout(400);
  prn = await box('#prn');
  check(prn.shown && st.st === 'ready', 'back out after GAME OVER, the printer is ready');
  check(st.lcd[0] === 'TOTAL' && st.lcd[1] === '1230', `its screen shows the total (${st.lcd.join(' ')})`);
  check(st.run === 1, 'this is run #1');
  check((await page.evaluate(() => document.activeElement && document.activeElement.id)) === 'pbtn', 'its button has the focus');
  // a stray key does not throw the ticket away
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(150);
  check((await scene()) === 'title' && (await T()).st === 'ready', 'a stray key does not start a new game over a waiting ticket');
  // no name yet: the first press asks, a name goes in
  await page.locator('#pbtn').click();
  st = await T();
  check(st.st === 'ready' && st.lcd[0] === 'NO NAME YET', 'with no nick the first press asks for one');
  check((await page.evaluate(() => document.activeElement.id)) === 'nick', 'and puts the cursor in the nick box');
  const nickPx = await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById('nick')).fontSize));
  check(nickPx >= 16, `its letters are big enough that an iPhone does not zoom in on it (${nickPx}px)`);
  await page.keyboard.type('@Quirky Fan!');
  check((await page.locator('#nick').inputValue()) === '@QuirkyFan', 'the nick keeps only what can be printed');
  check((await scene()) === 'title', 'typing a nick does not start a game');
  await page.evaluate(() => {                         // what a screen reader would hear from the LCD while it prints
    window.__said = 0;
    new MutationObserver(list => { window.__said += list.length; }).observe(document.getElementById('lcd'), { childList: true, characterData: true, subtree: true });
  });
  await page.keyboard.press('Enter');
  st = await waitFor(x => x.st === 'printing', 1000);
  check(st.st === 'printing' && st.lcd[0] === 'PRINTING', 'Enter in the nick box prints');
  // sharp while it prints: every step of the paper lands on whole screen pixels, never between two
  const steps = [];
  for (let i = 0; i < 8; i++) {
    steps.push(await page.evaluate(() => { const r = document.getElementById('paper').getBoundingClientRect(), d = devicePixelRatio;
      return [r.left * d, r.top * d].map(v => Math.abs(v - Math.round(v))).reduce((a, b) => Math.max(a, b)); }));
    await page.waitForTimeout(220);
  }
  check(steps.every(v => v < 0.02), `the paper moves by whole pixels as it prints (off by ${steps.map(v => v.toFixed(2)).join(' ')})`);
  if (SHOTS) { await page.waitForTimeout(1300); await page.screenshot({ path: SHOTS + '/tk-printing.png' }); }
  st = await waitFor(x => x.st === 'tear', 4000);
  check(st.st === 'tear' && st.lcd[1] === 'TEAR OFF', 'the ticket comes out, ready to tear off');
  const fit = await page.evaluate(() => { const p = document.getElementById('paper'), r = p.getBoundingClientRect(), d = devicePixelRatio;
    return { nat: p.naturalWidth, shown: r.width * d }; });
  check(Math.abs(fit.nat - fit.shown) < 1, `the paper in the slot is drawn at the screen's own pixels, not squeezed (${fit.nat} px picture, ${fit.shown.toFixed(1)} px on screen)`);
  const said = await page.evaluate(() => window.__said);
  check(said <= 6, `the LCD's words change a few times, not every frame, so a screen reader is not flooded (${said} changes)`);
  check(st.nick === '@QuirkyFan', 'with the nick on it');
  check(st.paper.w === 1152 && st.paper.h > 1500, `a sharp, long ticket (${st.paper.w}x${st.paper.h})`);
  // the credit, in the same pixel letters as on the machine's screen, small, in the bottom right corner
  const cr = (st.printed || []).find(t => t.str === 'CODED BY DEGOS');
  check(cr && cr.right > 576 - 40 && cr.y > st.paper.h / 2 - 50 && cr.px < 2, `the ticket credits the coder like the screen does (${JSON.stringify(cr)})`);
  const ticks = await page.evaluate(() => QR_AUDIO.state().played.tick || 0);
  check(ticks >= 20 && ticks <= 80, `it comes out in jerks, with a tick each (${ticks})`);
  const paper = await box('#paper');
  check(paper && paper.y >= 0 && paper.y + paper.h <= prn.y + 20 && paper.w > 100, 'the paper rises out of the printer, inside the window');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/tk-tear.png' });
  await page.locator('#pbtn').click();
  check((await page.evaluate(() => QR_AUDIO.state().last)) === 'rip', 'tearing it off rips');
  await page.waitForSelector('#tov:not([hidden])', { timeout: 2000 }).catch(() => {});
  const big = await page.evaluate(() => { const i = document.querySelector('#tov img'); return i ? [i.naturalWidth, i.naturalHeight, i.getBoundingClientRect().width] : null; });
  check(big && big[0] === 1080 && big[1] === 1350 && big[2] > 300, 'then it opens big, on a card to save or share');
  check((await page.evaluate(() => !!document.activeElement.closest('#tov'))), 'the focus moves into it');
  check(await page.evaluate(() => document.querySelector('#game').inert && document.querySelector('#prn').inert), 'the page behind is out of reach');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/tk-card.png' });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 3000 }).catch(() => null), page.locator('#tsave').click()]);
  check(dl && dl.suggestedFilename() === 'quirk-run-1230.png', `Save image downloads it (${dl && dl.suggestedFilename()})`);
  await page.keyboard.press('ArrowLeft');
  // and a key that reaches the game itself, past the card, does not either
  await page.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })));
  await page.waitForTimeout(100);
  check((await scene()) === 'title', 'keys do not start a game behind the card');
  await page.keyboard.press('Escape');
  check(await page.evaluate(() => document.querySelector('#tov').hidden && !document.querySelector('#game').inert), 'Escape closes it');
  st = await T();
  check(st.st === 'done' && st.lcd[1] === 'THANK YOU', 'the printer thanks you');
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(100);
  check((await scene()) === 'zoomin', 'and now any key plays again');
  // the nick is remembered, the run number goes up
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__qrTest && window.__qrTest.ready(), null, { timeout: 8000 }).catch(() => {});
  check((await page.locator('#nick').inputValue()) === '@QuirkyFan', 'the nick is remembered');
  await gameOver(40);
  st = await waitFor(x => x.st === 'ready', 1500);
  check(st.run === 2, 'the next ticket is run #2');
  await page.locator('#pbtn').click();
  st = await waitFor(x => x.st === 'printing', 500);
  check(st.st === 'printing', 'with a remembered nick one press prints');
  // the card's Play again button
  await waitFor(x => x.st === 'tear', 4000);
  await page.locator('#pbtn').click();
  await page.waitForSelector('#tov:not([hidden])', { timeout: 2000 }).catch(() => {});
  await page.locator('#tagain').click();
  await page.waitForTimeout(100);
  check((await scene()) === 'zoomin' && (await page.evaluate(() => document.querySelector('#tov').hidden)), 'Play again on the card drops a coin');
  // printing without a name, when asked twice
  await page.evaluate(() => { document.querySelector('#nick').value = ''; });
  await gameOver(500);
  await waitFor(x => x.st === 'ready', 1500);
  await page.locator('#pbtn').click();
  await page.locator('#pbtn').click();
  st = await waitFor(x => x.st === 'printing', 500);
  check(st.st === 'printing' && st.nick === 'anonymous', 'pressing again prints without a name');
  await waitFor(x => x.st === 'tear', 4000);
  check(!errors.length, 'no errors in the console' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await desk.close();

  // ---------------- a tablet on its side: room enough beside the cabinet ----------------
  const tab = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true });
  ({ page, errors, T, scene, waitFor, gameOver, box } = await open(tab));
  await page.waitForTimeout(400);
  prn = await box('#prn');
  const tm = await page.evaluate(() => QR_GAME.machineBox(0));
  check(prn.shown && prn.x >= tm.x + tm.w - 4 && prn.x + prn.w <= 1024 && (await T()).mode === 'side',
    `on a tablet on its side the printer still stands beside the cabinet (${(await T()).mode}, x ${Math.round(prn.x)})`);
  await tab.close();

  // ---------------- inside a Claude artifact the frame cannot download: Save goes through the page's host ----------------
  const art = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await art.addInitScript(() => {
    window.__saves = [];
    window.claude = { use: name => Promise.resolve(name === 'downloads' ? { save: req => { window.__saves.push([req.filename, req.data instanceof Blob]); return Promise.resolve({ status: 'saved' }); } } : null) };
  });
  ({ page, errors, T, scene, waitFor, gameOver, box } = await open(art));
  await page.evaluate(() => { document.querySelector('#nick').value = '@art'; });
  await gameOver(77);
  await waitFor(x => x.st === 'ready', 1500);
  await page.locator('#pbtn').click();
  await waitFor(x => x.st === 'tear', 4000);
  await page.locator('#pbtn').click();
  await page.waitForSelector('#tov:not([hidden])', { timeout: 2000 }).catch(() => {});
  const [none] = await Promise.all([page.waitForEvent('download', { timeout: 1500 }).catch(() => null), page.locator('#tsave').click()]);
  await page.waitForFunction(() => window.__saves.length, null, { timeout: 6000 }).catch(() => {});   // the picture takes a moment to make
  const saves = await page.evaluate(() => window.__saves);
  check(!none && JSON.stringify(saves) === '[["quirk-run-77.png",true]]', `Save hands the picture to the host's download (${JSON.stringify(saves)})`);
  await art.close();

  // ---------------- phone ----------------
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  ({ page, errors, T, scene, waitFor, gameOver, box } = await open(phone));
  await page.waitForTimeout(400);
  prn = await box('#prn');
  const sc = await page.evaluate(() => QR_GAME.screenBox(0));
  check(prn && prn.shown && prn.y >= sc.y + sc.h && prn.y + prn.h <= 844 && prn.x >= 0 && prn.x + prn.w <= 390,
    `on a phone the printer sits below the screen, inside the window (${prn && Math.round(prn.y)} below ${Math.round(sc.y + sc.h)})`);
  await gameOver();
  await waitFor(x => x.st === 'ready', 1500);
  await page.locator('#pbtn').tap();
  await page.waitForTimeout(600);                    // two quick taps are a double tap: not a second press
  await page.locator('#pbtn').tap();
  await waitFor(x => x.st === 'tear', 4000);
  const pp = await box('#paper');
  check(pp && pp.y >= 0 && pp.w >= 110, `the ticket comes out above the printer, inside the window (top ${pp && Math.round(pp.y)})`);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/tk-phone.png' });
  await page.locator('#pbtn').tap();
  await page.waitForSelector('#tov:not([hidden])', { timeout: 2000 }).catch(() => {});
  const card = await box('#tov img');
  check(card && card.x >= 0 && card.x + card.w <= 390, 'the card fits the phone');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/tk-phone-card.png' });
  check(!errors.length, 'no errors on the phone' + (errors.length ? ': ' + errors.join(' | ') : ''));

  await browser.close();
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
})();
