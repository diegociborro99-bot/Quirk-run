// Quirk Run, the page: an arcade cabinet whose CRT screen shows the game.
// Rules live in core.js (QUIRK_CORE); sound in audio.js (QR_AUDIO); the ticket printer in ticket.js (QR_TICKET).
(() => {
  const Q = QUIRK_CORE, R = Q.RULES;

  // ---------- the game screen, in game pixels ----------
  const TS = 30, TOP = 56, BOT = 48, COLS = 15, ROWS = 17;
  const W = COLS * TS, H = TOP + ROWS * TS + BOT;                     // 450 x 614
  const C = { bg: '#0b071a', room: '#07040f', floor: '#100a24', den: '#1e123e', dot: '#1e143c', top: '#3a2370',
    brick: '#2e1b5c', front: '#211346', frontLine: '#190e36', mint: '#3fe0d0', neon: '#ff4fb8', door: '#ffb3e6',
    halo: '#ffd65c', shine: '#fff5be', white: '#ffffff', pink: '#ff4fa0', yellow: '#ffd65c', dim: '#5a4a8a',
    flashTop: '#6a4fc0', blue: '#7da2ff' };
  const FRONT = 8;            // front face of a wall seen in 3/4 view
  const WALK_STEP = 0.7;      // tiles walked per animation frame: about 8 poses a second, a natural trot
  const BOB = 1.5;            // the body rises this much (game px) as a leg passes under it
  const BITE = 0.25;          // seconds the mouth stays open after a big bite (can, Bone, bonus)
  const POP = 0.25;           // seconds an eaten halo takes to float up and fade
  const CELEBRATE = 2;        // seconds of victory dance before the next level
  const FLASH = 0.3;          // seconds per maze flash when a level is clear: under 2 flashes a second
  const BLINK = 0.2;          // seconds per scared-Bone flicker: 2.5 a second, under 3
  const WARN = 2;             // a scare's last seconds: the Bones flicker back into their colours, the prota's glow fades
  const CALM = matchMedia('(prefers-reduced-motion: reduce)');
  const SWIPE = 14;           // CSS px a finger (or a held mouse) must travel to steer
  const HI_KEY = 'quirkrun.hi';
  const KEYS = { ArrowLeft: 'L', ArrowRight: 'R', ArrowUp: 'U', ArrowDown: 'D', a: 'L', d: 'R', w: 'U', s: 'D' };
  // scenes, in seconds: the camera flies into the cabinet's screen, the tube warms up, READY, ...
  const ZOOM = 1.1, POWER = 0.45, READY = 2.2, AGAIN = 1.4, OVER = 3, OFF = 0.35;
  const ITEMS = { donut: 'items/r0c1', pizza: 'items/r0c2', icecream: 'items/r0c3', watermelon: 'items/r1c0',
    ufo: 'items/r1c1', bulb: 'items/r1c2', coin: 'items/r1c3' };
  // 5x7 pixel font, one 35-bit row-major bitmap per glyph
  const FONT = {" ":0x0,"!":0x108421004,"-":0xf8000,"0":0x3a33ae62e,"1":0x11842108e,"2":0x3a211111f,"3":0x7c441062e,"4":0x8ca97c42,"5":0x7e1e0862e,"6":0x1910f462e,"7":0x7c2222108,"8":0x3a317462e,"9":0x3a317844c,"A":0x3a31fc631,"B":0x7a31f463e,"C":0x3a308422e,"D":0x7a318c63e,"E":0x7e10f421f,"F":0x7e10f4210,"G":0x3a30bc62f,"H":0x4631fc631,"I":0x38842108e,"K":0x4654c5251,"L":0x42108421f,"M":0x4775ac631,"N":0x47359c631,"O":0x3a318c62e,"P":0x7a31f4210,"Q":0x3a318d64d,"R":0x7a31f5251,"S":0x3e107043e,"T":0x7c8421084,"U":0x46318c62e,"V":0x46318c544,"W":0x4631ad6aa,"X":0x462a22a31,"Y":0x462a21084,"Z":0x7c222221f,"\u00b7":0x20000};
  const GLYPH = {};
  for (const [ch, v] of Object.entries(FONT)) {
    GLYPH[ch] = [];
    for (let k = 0; k < 35; k++) if (Math.floor(v / 2 ** (34 - k)) % 2) GLYPH[ch].push([k % 5, (k / 5) | 0]);
  }

  // ---------- canvases: the whole window, and the picture on the cabinet's screen ----------
  const cv = document.getElementById('game'), out = cv.getContext('2d');
  const scr = document.createElement('canvas'), g = scr.getContext('2d');
  const SHEETS = ['prota', ...Q.CAST, 'props'];
  const img = {}, atlas = {}, tint = {};
  let cabImg = null, cabInfo = null, titleImg = null, logoImg = null, roomImg = null, loaded = false;
  let S = 1, VW = 0, VH = 0, z0 = 1, z1 = 1;           // device px per game px on the screen; window; zooms
  let maze = null, mazeFlash = null, haloImg = null, crt = null;

  // ---------- what is going on ----------
  let s = Q.newGame(), hi = readHi();
  let scene = 'title', sceneT = 0, fresh = true, paused = false, zoom = 0, clock = 0;
  let walked = 0, moving = false, bite = 0, view = Q.pos(s), catcher = null;
  const looks = new Map();          // per Bone: { walked, last } for its walk cycle
  let pops = [], popups = [], sparks = [];

  function readHi() { try { return +localStorage.getItem(HI_KEY) || 0; } catch { return 0; } }
  function saveHi() { try { localStorage.setItem(HI_KEY, String(hi)); } catch { /* private mode: keep it in memory */ } }
  const sound = name => window.QR_AUDIO && QR_AUDIO.sfx(name);
  const music = name => window.QR_AUDIO && QR_AUDIO.music(name);
  function pause(on) { paused = on; if (window.QR_AUDIO) QR_AUDIO.hold(on); }

  // ---------- layout ----------
  function fit() {
    if (!loaded) return;
    const dpr = devicePixelRatio || 1;
    const ww = Math.round(innerWidth * dpr), wh = Math.round(innerHeight * dpr);
    if (!(ww > 0 && wh > 0)) { VW = VH = 0; return; }                   // no room yet (a hidden frame): draw nothing, wait for a resize
    VW = ww; VH = wh;
    cv.width = VW; cv.height = VH;
    const m = cabInfo.machine, sr = cabInfo.screen;
    z0 = Math.min(VW / m.w, VH / m.h);                                  // the whole machine in the window
    z1 = Math.min(VW / sr.w, VH / sr.h) * 0.97;                         // its screen fills the window
    S = Math.min(sr.w * z1 / W, sr.h * z1 / H);
    scr.width = Math.round(W * S); scr.height = Math.round(H * S);
    g.imageSmoothingEnabled = false;
    maze = layer(x => drawMaze(x, false));
    mazeFlash = layer(x => drawMaze(x, true));
    haloImg = document.createElement('canvas');
    haloImg.width = Math.ceil(16 * S); haloImg.height = Math.ceil(10 * S);
    const h = haloImg.getContext('2d');
    h.setTransform(S, 0, 0, S, 0, 0);
    h.lineWidth = 1.6; h.strokeStyle = C.halo;
    h.beginPath(); h.ellipse(8, 5, 5.5, 3, 0, 0, Math.PI * 2); h.stroke();
    h.lineWidth = 0.8; h.strokeStyle = C.shine;
    h.beginPath(); h.ellipse(8, 4.4, 4, 1.8, 0, Math.PI * 1.1, Math.PI * 1.9); h.stroke();
    crt = tube(Math.round(sr.w * z1), Math.round(sr.h * z1));
  }
  function layer(paint) {
    const c = document.createElement('canvas');
    c.width = scr.width; c.height = scr.height;
    const x = c.getContext('2d');
    x.setTransform(S, 0, 0, S, 0, 0);
    paint(x);
    return c;
  }
  // the glass of the tube, painted once per size: scanlines, dark rounded corners, vignette, a soft glare
  function tube(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    x.fillStyle = 'rgba(0, 0, 0, 0.2)';
    for (let y = 0; y < h; y += 3) x.fillRect(0, y, w, 1);
    const r = Math.max(w, h);
    const v = x.createRadialGradient(w / 2, h / 2, r * 0.3, w / 2, h / 2, r * 0.75);
    v.addColorStop(0, 'rgba(0, 0, 0, 0)'); v.addColorStop(1, 'rgba(0, 0, 0, 0.55)');
    x.fillStyle = v; x.fillRect(0, 0, w, h);
    const gl = x.createLinearGradient(0, 0, w * 0.6, h * 0.5);
    gl.addColorStop(0, 'rgba(255, 255, 255, 0.09)'); gl.addColorStop(1, 'rgba(255, 255, 255, 0)');
    x.fillStyle = gl; x.fillRect(0, 0, w, h);
    const k = Math.round(Math.min(w, h) * 0.06);                        // the tube's rounded corners
    x.fillStyle = '#05030a';
    x.beginPath(); x.rect(0, 0, w, h);                                 // drawn by hand: older browsers have no roundRect
    x.moveTo(k, 0); x.arcTo(w, 0, w, h, k); x.arcTo(w, h, 0, h, k); x.arcTo(0, h, 0, 0, k); x.arcTo(0, 0, w, 0, k); x.closePath();
    x.fill('evenodd');
    return c;
  }

  // ---------- the maze, painted once per size: brick walls in 3/4 view with neon edges ----------
  function drawMaze(x, flash) {
    const M = Q.MAZE;
    const wall = (c, r) => c >= 0 && c < COLS && r >= 0 && r < ROWS && M[r][c] === '#';
    x.fillStyle = C.bg; x.fillRect(0, 0, W, H);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const ch = M[r][c], px = c * TS, py = TOP + r * TS;
      if (ch === '#') continue;
      x.fillStyle = ch === 'H' ? C.den : C.floor; x.fillRect(px, py, TS, TS);
      if (ch !== 'H') { x.fillStyle = C.dot; x.fillRect(px + TS / 2, py + TS / 2, 1, 1); }
    }
    const neon = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (!wall(c, r)) continue;
      const px = c * TS, py = TOP + r * TS;
      const front = r + 1 < ROWS && !wall(c, r + 1);
      const topH = front ? TS - FRONT : TS;
      x.fillStyle = flash ? C.flashTop : C.top; x.fillRect(px, py, TS, topH);
      x.fillStyle = C.brick;
      for (let k = 0; k < topH; k += 6) {                                  // brick courses
        x.fillRect(px, py + k, TS, 1);
        for (let bx = (k / 6) % 2 ? 6 : 0; bx < TS; bx += 12) x.fillRect(px + bx, py + k, 1, Math.min(5, topH - 1 - k));
      }
      if (front) {
        const fy = py + topH;
        x.fillStyle = C.front; x.fillRect(px, fy, TS, FRONT);
        x.fillStyle = C.frontLine; x.fillRect(px, fy + 3, TS, 1);
        x.fillStyle = C.mint; x.fillRect(px, fy + FRONT - 1, TS, 1);   // mint foot line
      }
      if (r > 0 && !wall(c, r - 1)) neon.push([px, py, TS, 1]);
      if (c > 0 && !wall(c - 1, r)) neon.push([px, py, 1, TS]);
      if (c < COLS - 1 && !wall(c + 1, r)) neon.push([px + TS - 1, py, 1, TS]);
    }
    x.save();
    x.shadowColor = flash ? C.white : C.neon; x.shadowBlur = 5 * S;     // the glow, painted once
    x.fillStyle = flash ? C.white : C.neon;
    for (const n of neon) x.fillRect(...n);
    x.restore();
    const [dc, dr] = s.m.door;
    x.fillStyle = C.door; x.fillRect(dc * TS, TOP + dr * TS + TS - 6, TS, 2);
  }

  // ---------- text and sprites, snapped to whole screen pixels so they never shimmer ----------
  const CREDIT = 'CODED BY DEGOS';
  let drawn = [];                                       // this frame's words, for the tests
  function text(str, x, y, color, size = 1) {
    drawn.push({ str, x, y, right: x + textW(str, size), color });
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = color;
    const px = Math.max(1, Math.round(size * S));
    let cx = Math.round(x * S);
    const top = Math.round(y * S);
    for (const ch of str) {
      for (const [a, b] of GLYPH[ch] || []) g.fillRect(cx + a * px, top + b * px, px, px);
      cx += 6 * px;
    }
  }
  const textW = (str, size = 1) => (str.length * 6 - 1) * Math.max(1, Math.round(size * S)) / S;
  const centred = (str, y, color, size = 1) => text(str, (W - textW(str, size)) / 2, y, color, size);
  // a character's frame, standing on footY, its head centred on cx
  function sprite(who, id, cx, footY, flip, look = '', z = 1) {
    const f = atlas[who].frames[id];
    if (!f) return;
    const sheet = look ? tint[who][look] : img[who];
    const left = flip ? cx - (f.dx + f.w) * z : cx + f.dx * z;
    const dx = Math.round(left * S), dy = Math.round((footY - f.h * z) * S);
    const dw = Math.round(f.w * z * S), dh = Math.round(f.h * z * S);
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (flip) { g.save(); g.translate(dx + dw, dy); g.scale(-1, 1); g.drawImage(sheet, f.x, f.y, f.w, f.h, 0, 0, dw, dh); g.restore(); }
    else g.drawImage(sheet, f.x, f.y, f.w, f.h, dx, dy, dw, dh);
  }
  // a prop (can, item, effect), centred on cx, cy
  function prop(id, cx, cy, z = 1, alpha = 1) {
    const f = atlas.props.frames[id];
    const dw = Math.round(f.w * z * S), dh = Math.round(f.h * z * S);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = alpha;
    g.drawImage(img.props, f.x, f.y, f.w, f.h, Math.round(cx * S - dw / 2), Math.round(cy * S - dh / 2), dw, dh);
    g.globalAlpha = 1;
  }
  const tileX = x => x * TS + TS / 2;
  const footOf = y => TOP + (y + 1) * TS - 3;

  // ---------- who looks how ----------
  function protaPose() {
    const d = s.p.dir;
    if (scene === 'over') return ['actions/r1c2', false];             // stays down while the Bones dance
    if (s.dying > 0) {                                                 // dizzy, a spin, down
      const t = R.DEATH - s.dying;
      return [t < 0.6 ? 'actions/r1c0' : t < 1.2 ? 'actions/r1c1' : 'actions/r1c2', false];
    }
    if (scene === 'clear') return ['actions/r0c2', false];
    if (bite > 0) return d === 'U' || d === 'D' ? ['actions/r0c1', false] : ['actions/r0c0', d === 'L'];
    if (!d) return ['walk/r1c1', false];
    const row = { R: 0, L: 0, D: 1, U: 2 }[d];
    const col = moving ? [0, 1, 2, 1][Math.floor(walked / WALK_STEP) % 4] : 1;
    return [`walk/r${row}c${col}`, d === 'L'];
  }
  // [frame id, mirrored, tint, size] for a Bone
  function bonePose(b) {
    const lk = looks.get(b.who) || { walked: 0, moving: false };
    const cycle = n => Math.floor(lk.walked / WALK_STEP) % n;
    if (scene === 'over') return ['actions/r0c2', false, '', 1];
    if (s.dying > 0 && b.who === catcher) return ['states/r0c2', false, '', 1];
    switch (b.mode) {
      case 'sit': return [(clock + b.who.length * 1.3) % 4 < 0.25 ? 'baby/r0c1' : 'baby/r0c0', false, '', 1];
      case 'dizzy': return ['baby/r1c2', false, '', 1];
      case 'rise': return [b.timer > R.RISE / 2 ? 'baby/r0c0' : 'walk/r1c1', false, '', 1];
      case 'burst': return ['states/r1c2', false, '', 0.7 + 0.4 * Math.min(1, (R.BURST - b.timer) / 0.15)];
      case 'crawl': return [b.path ? 'baby/r1c0' : `baby/r1c${cycle(2)}`, b.dir === 'L', '', 1];
    }
    const d = b.path ? (b.path[0][1] < b.at.y - 1e-6 ? 'U' : b.path[0][0] < b.at.x ? 'L' : 'R') : b.dir || 'D';
    if (b.charging && (d === 'L' || d === 'R')) return ['states/r0c1', d === 'L', '', 1];
    const row = { R: 0, L: 0, D: 1, U: 2 }[d];
    const col = lk.moving ? [0, 1, 2, 1][cycle(4)] : 1;
    let look = '';
    if (b.mode === 'scared') {                                         // blue and white all through, blue and their own colours at the end
      const on = !CALM.matches && Math.floor(s.scare / BLINK) % 2;
      look = on ? (s.scare < WARN ? '' : 'white') : 'blue';
    }
    return [`walk/r${row}c${col}`, d === 'L', look, 1];
  }

  // a can's power on the prota: 0 to 1, pulsing, fading out over the scare's last seconds
  const power = () => scene === 'play' && s.scare > 0 && !s.dying ? Math.min(1, s.scare / WARN) * (CALM.matches ? 1 : 0.7 + 0.3 * Math.sin(clock * 8)) : 0;
  function aura(cx, cy, p) {                                            // a golden light behind the prota
    g.setTransform(1, 0, 0, 1, 0, 0);
    const x = cx * S, y = cy * S, r = 36 * S, gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(255, 224, 120, ${0.85 * p})`); gr.addColorStop(0.4, `rgba(255, 200, 70, ${0.4 * p})`); gr.addColorStop(1, 'rgba(255, 190, 60, 0)');
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    g.globalCompositeOperation = 'source-over';
  }
  function orbit(cx, cy, p) {                                           // and sparks circling it
    if (CALM.matches) return;
    const px = Math.max(1, Math.round(3 * S));
    g.globalAlpha = Math.min(1, p + 0.2);
    for (let i = 0; i < 4; i++) {
      const a = clock * 3.2 + i * Math.PI / 2, d = 19 + 3 * Math.sin(clock * 6 + i);
      g.fillStyle = i % 2 ? C.white : C.halo;
      g.fillRect(Math.round((cx + Math.cos(a) * d) * S), Math.round((cy + Math.sin(a) * d * 0.85) * S), px, px);
    }
    g.globalAlpha = 1;
  }

  // ---------- the game on the screen ----------
  function drawGame() {
    g.setTransform(1, 0, 0, 1, 0, 0);
    const flash = scene === 'clear' && !CALM.matches && Math.floor(sceneT / FLASH) % 2;
    g.drawImage(flash ? mazeFlash : maze, 0, 0);
    // Ooze's slime
    g.setTransform(S, 0, 0, S, 0, 0);
    for (const [k, left] of s.slime) {
      const [c, r] = k.split(',').map(Number);
      g.globalAlpha = Math.min(1, left) * 0.5;
      g.fillStyle = '#4fe39a';
      g.beginPath(); g.ellipse(tileX(c), TOP + r * TS + TS / 2 + 4, 12, 6, 0, 0, Math.PI * 2); g.fill();
      g.globalAlpha = Math.min(1, left) * 0.6;
      g.fillStyle = '#b8ffd9';
      g.beginPath(); g.ellipse(tileX(c) - 4, TOP + r * TS + TS / 2 + 2, 3, 1.5, 0, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    g.setTransform(1, 0, 0, 1, 0, 0);
    for (const k of s.halos) {
      const [c, r] = k.split(',').map(Number);
      g.drawImage(haloImg, Math.round((tileX(c) - 8) * S), Math.round((TOP + r * TS + TS / 2 - 5) * S));
    }
    for (const o of pops) {                                            // eaten halos float up, grow and fade
      const k = o.t / POP, z = 1 + k * 0.8;
      g.globalAlpha = 1 - k;
      g.drawImage(haloImg, Math.round((tileX(o.x) - 8 * z) * S), Math.round((TOP + o.y * TS + TS / 2 - 5 * z - k * 10) * S),
        Math.round(haloImg.width * z), Math.round(haloImg.height * z));
    }
    g.globalAlpha = 1;
    for (const k of s.cans) {
      const [c, r] = k.split(',').map(Number);
      prop(Math.floor(clock / 0.45) % 2 ? 'powerup-can/r0c1' : 'powerup-can/r0c0', tileX(c), TOP + r * TS + TS / 2 - 3 + Math.sin(clock * 3 + c) * 1.2, 0.95);
    }
    if (s.bonus) {
      const [c, r] = R.BONUS_AT;
      const fading = s.bonus.time < 2 && Math.floor(s.bonus.time / BLINK) % 2;
      prop(ITEMS[s.bonus.item], tileX(c), TOP + r * TS + TS / 2 - 2 + Math.sin(clock * 4) * 2, 1, fading ? 0.35 : 1);
    }
    // everyone, back to front
    const actors = [];
    const me = view, [pid, pflip] = protaPose();
    const stride = moving && pid.startsWith('walk') ? (1 - Math.cos(Math.PI * (walked / WALK_STEP - 0.5))) / 2 : 0;
    const jump = scene === 'clear' ? Math.abs(Math.sin(sceneT * 9)) * 6 : 0;
    const pfoot = footOf(me.y) - stride * BOB - jump;
    actors.push([pfoot, () => {
      const wob = s.dying > 0 && R.DEATH - s.dying < 0.6 ? Math.sin(clock * 30) * 1.5 : 0;
      const pw = power();
      if (pw > 0) aura(tileX(me.x), pfoot - 24, pw);
      if (pw > 0) { g.shadowColor = C.shine; g.shadowBlur = 14 * S * pw; }   // the body itself shines
      sprite('prota', pid, tileX(me.x) + wob, pfoot, pflip);
      g.shadowBlur = 0;
      if (pw > 0) orbit(tileX(me.x), pfoot - 24, pw);
      if (me.x < 0.6) sprite('prota', pid, tileX(me.x) + W, pfoot, pflip);       // through the side tunnel
      if (me.x > COLS - 1.6) sprite('prota', pid, tileX(me.x) - W, pfoot, pflip);
    }]);
    for (const b of s.bones) {
      const at = Q.bonePos(b), [id, flip, look, z] = bonePose(b);
      const lk = looks.get(b.who);
      const bob = lk && lk.moving && id.startsWith('walk') ? (1 - Math.cos(Math.PI * (lk.walked / WALK_STEP - 0.5))) / 2 * BOB : 0;
      const shake = look ? Math.sin(clock * 50 + b.who.length) * 0.7 : 0;
      const hop = scene === 'over' ? Math.abs(Math.sin(sceneT * 7 + b.who.length)) * 7 : 0;
      const dizzy = b.mode === 'dizzy' ? Math.sin(clock * 5) * 1.5 : 0;
      const foot = footOf(at.y) - bob - hop;
      actors.push([foot, () => {
        const cx = tileX(at.x) + shake + dizzy;
        if (b.mode === 'burst') g.globalAlpha = Math.min(1, b.timer / 0.15);
        sprite(b.who, id, cx, foot, flip, look, z);
        g.globalAlpha = 1;
        if (at.x < 0.6) sprite(b.who, id, cx + W, foot, flip, look, z);
        if (at.x > COLS - 1.6) sprite(b.who, id, cx - W, foot, flip, look, z);
        if (b.mode === 'rise') {                                          // the magic cloud
          const k = 1 - b.timer / R.RISE;
          prop('fx/r0c2', cx, foot - 22, 0.7 + k * 0.6, k < 0.7 ? 1 : (1 - k) / 0.3);
        }
      }]);
    }
    actors.sort((a, b) => a[0] - b[0]);
    for (const [, paint] of actors) paint();
    for (const p of sparks) prop(p.id, p.x, p.y, p.z * (1 + p.t / p.life * p.grow), 1 - p.t / p.life);
    for (const p of popups) {
      const k = p.t / p.life;
      text(p.text, p.x - textW(p.text) / 2, p.y - k * 14, k > 0.7 && Math.floor(p.t / 0.1) % 2 ? C.white : p.color);
    }
    hud();
    if (scene === 'ready') centred('READY!', TOP + 10 * TS + 8, C.yellow, 2);
    if (scene === 'over') centred('GAME OVER', TOP + 10 * TS + 8, C.pink, 2);
    if (paused) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = 'rgba(11, 7, 26, 0.7)'; g.fillRect(0, 0, scr.width, scr.height);
      centred('PAUSED', H / 2 - 20, C.white, 2);
      centred('P OR TAP TO GO ON', H / 2 + 6, C.mint);
    }
  }
  const pad = n => String(n).padStart(6, '0');
  function hud() {
    text('1UP', 10, 8, C.yellow); text(pad(s.score), 10, 20, C.white);
    centred('QUIRK RUN', 12, C.pink, 2);
    text('HI', W - 10 - textW(pad(hi)), 8, C.yellow); text(pad(hi), W - 10 - textW(pad(hi)), 20, C.white);
    text(CREDIT, W - 10 - textW(CREDIT), 34, C.dim);
    for (let i = 0; i < Math.min(5, s.lives - 1); i++) sprite('prota', 'baby2/r0c0', 22 + i * 30, H - 6, false, '', 0.8);
    const lv = 'LEVEL ' + s.level; text(lv, W - 10 - textW(lv), H - 40, C.mint);
    const got = [];
    for (let l = Math.max(1, s.level - 3); l <= s.level; l++) got.push(ITEMS[Q.bonusFor(l).item]);
    got.forEach((id, i) => prop(id, W - 20 - (got.length - 1 - i) * 24, H - 18, 0.8));
    centred('UNOFFICIAL FAN GAME', H - 12, C.dim);
    if (window.QR_AUDIO && QR_AUDIO.muted()) text('SOUND OFF', 10, H - 40, C.dim);
  }

  // ---------- the title, on the cabinet's screen while nobody plays ----------
  function drawTitle() {
    g.setTransform(1, 0, 0, 1, 0, 0);
    const k = Math.max(scr.width / titleImg.width, scr.height / titleImg.height);
    const tw = titleImg.width * k, th = titleImg.height * k;
    g.imageSmoothingEnabled = true;
    g.drawImage(titleImg, (scr.width - tw) / 2, (scr.height - th) / 2, tw, th);
    const top = g.createLinearGradient(0, 0, 0, scr.height * 0.32);
    top.addColorStop(0, 'rgba(11, 7, 26, 0.85)'); top.addColorStop(1, 'rgba(11, 7, 26, 0)');
    g.fillStyle = top; g.fillRect(0, 0, scr.width, scr.height * 0.32);
    const lw = 390 * S, lh = lw * logoImg.height / logoImg.width;
    g.drawImage(logoImg, (scr.width - lw) / 2, 14 * S + Math.sin(clock * 2) * 2 * S, lw, lh);
    g.imageSmoothingEnabled = false;
    g.fillStyle = 'rgba(11, 7, 26, 0.78)'; g.fillRect(0, (H - 112) * S, scr.width, 112 * S);
    const ticket = ticketWaits();
    if (CALM.matches || Math.floor(clock / 0.6) % 2 === 0) centred(ticket ? 'TAKE YOUR TICKET' : 'INSERT COIN', H - 98, C.yellow, 2);
    centred(ticket ? 'OR TAP THE SCREEN TO PLAY' : 'PRESS ANY KEY OR TAP', H - 66, C.white);
    centred('HI ' + pad(hi), H - 48, C.mint);
    centred('UNOFFICIAL FAN GAME', H - 20, C.dim);
    text(CREDIT, W - 14 - textW(CREDIT), H - 20, C.dim);
  }

  // ---------- the window: the cabinet, the camera flying into its screen ----------
  const ease = t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  function camera(p) {
    const m = cabInfo.machine, sr = cabInfo.screen;
    const a = [m.x + m.w / 2, m.y + m.h / 2], b = [sr.x + sr.w / 2, sr.y + sr.h / 2];
    const z = Math.exp(Math.log(z0) + (Math.log(z1) - Math.log(z0)) * p);
    const f = (1 / z0 - 1 / z) / (1 / z0 - 1 / z1);                     // a straight flight, in screen terms
    return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, z };
  }
  function screenBox(p = zoom) {                                          // where the screen is, in device px
    const cam = camera(p), sr = cabInfo.screen;
    return { x: (sr.x - cam.x) * cam.z + VW / 2, y: (sr.y - cam.y) * cam.z + VH / 2, w: sr.w * cam.z, h: sr.h * cam.z, cam };
  }
  function composite() {
    out.setTransform(1, 0, 0, 1, 0, 0);
    out.fillStyle = C.room; out.fillRect(0, 0, VW, VH);
    out.imageSmoothingEnabled = true;                                   // the room, out of focus, wherever the picture does not reach
    const rk = Math.max(VW / roomImg.width, VH / roomImg.height);
    out.drawImage(roomImg, (VW - roomImg.width * rk) / 2, (VH - roomImg.height * rk) / 2, roomImg.width * rk, roomImg.height * rk);
    const box = screenBox(), cam = box.cam;
    out.fillStyle = C.bg; out.fillRect(box.x, box.y, box.w, box.h);
    const k = Math.min(box.w / W, box.h / H), cw = W * k, ch = H * k;
    let x = box.x + (box.w - cw) / 2, y = box.y + (box.h - ch) / 2, v = 1, glow = 0;
    if (scene === 'ready' && fresh && sceneT < POWER && !CALM.matches) {    // the tube warms up: a line that opens
      const t = sceneT / POWER;
      v = t < 0.25 ? 0.01 : (t - 0.25) / 0.75; glow = 1 - t;
    }
    if (scene === 'over' && sceneT > OVER - OFF && !CALM.matches) {     // and switches off
      const t = (sceneT - (OVER - OFF)) / OFF;
      v = Math.max(0.01, 1 - t); glow = t;
    }
    if (zoom >= 1 && v === 1) { x = Math.round(x); y = Math.round(y); }
    out.imageSmoothingEnabled = zoom < 1;
    if (scene !== 'zoomout') out.drawImage(scr, x, y + ch * (1 - v) / 2, cw, ch * v);
    if (glow > 0) { out.fillStyle = `rgba(230, 255, 250, ${glow * 0.8})`; out.fillRect(x, y + ch * (1 - v) / 2, cw, Math.max(2, ch * v)); }
    out.imageSmoothingEnabled = true;
    out.drawImage(crt, box.x, box.y, box.w, box.h);
    out.drawImage(cabImg, (0 - cam.x) * cam.z + VW / 2, (0 - cam.y) * cam.z + VH / 2, cabImg.width * cam.z, cabImg.height * cam.z);
    if (zoom > 0) {                                                       // the room dims as the screen comes close
      out.fillStyle = `rgba(4, 2, 10, ${0.65 * zoom})`;
      out.fillRect(0, 0, VW, box.y); out.fillRect(0, box.y + box.h, VW, VH - box.y - box.h);
      out.fillRect(0, box.y, box.x, box.h); out.fillRect(box.x + box.w, box.y, VW - box.x - box.w, box.h);
    }
  }

  // ---------- scenes ----------
  function go(name) {
    scene = name; sceneT = 0;
    if (name === 'zoomin') music(null);
    if (name === 'ready') music(fresh ? 'start' : null);
    if (name === 'play') music(s.scare > 0 ? 'scared' : 'play');
    if (name === 'title') music('title');
    if (window.QR_TICKET) QR_TICKET.scene(name);
  }
  function resetLooks() { walked = 0; moving = false; bite = 0; view = Q.pos(s); looks.clear(); pops = []; popups = []; sparks = []; catcher = null; }
  function start() {
    if (!loaded || (scene !== 'title')) return;
    if (window.QR_AUDIO) QR_AUDIO.unlock();
    sound('coin');
    s = Q.newGame(); fresh = true; pause(false);
    resetLooks();
    go('zoomin');
  }

  function update(dt) {
    clock += dt; sceneT += dt;
    bite = Math.max(0, bite - dt);
    for (const list of [pops, popups, sparks]) for (const o of list) o.t += dt;
    pops = pops.filter(o => o.t < POP); popups = popups.filter(o => o.t < o.life); sparks = sparks.filter(o => o.t < o.life);
    switch (scene) {
      case 'title': zoom = 0; break;
      case 'zoomin': zoom = ease(Math.min(1, sceneT / ZOOM)); if (sceneT >= ZOOM || CALM.matches) { zoom = 1; go('ready'); } break;   // reduced motion: a cut
      case 'ready': zoom = 1; if (sceneT >= (fresh ? READY : AGAIN)) { fresh = false; go('play'); } break;
      case 'play': if (!paused) play(dt); break;
      case 'clear': if (sceneT >= CELEBRATE) { Q.nextLevel(s); resetLooks(); fresh = false; go('ready'); } break;
      case 'over': if (sceneT >= OVER) go('zoomout'); break;
      case 'zoomout':
        zoom = 1 - ease(Math.min(1, sceneT / ZOOM));
        if (sceneT >= ZOOM || CALM.matches) { zoom = 0; go('title'); if (window.QR_TICKET) QR_TICKET.print(summary()); }
        break;
    }
  }
  function play(dt) {
    const a = Q.pos(s);
    const ev = Q.step(s, dt);
    const b = Q.pos(s);
    const d = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    moving = d > 0;
    if (d < 2) walked += d;                                         // a tunnel wrap is not a step
    view = Q.follow(view, b, s.speed * dt);
    for (const bone of s.bones) {
      const lk = looks.get(bone.who) || { walked: 0, last: Q.bonePos(bone), moving: false, trail: 0 };
      const at = Q.bonePos(bone), m = Math.abs(at.x - lk.last.x) + Math.abs(at.y - lk.last.y);
      lk.moving = m > 0; if (m < 2) lk.walked += m; lk.last = at;
      if (bone.charging && (lk.trail -= dt) <= 0) {                  // Fire leaves a trail of smoke as it charges
        lk.trail = 0.07;
        sparks.push({ id: 'fx/r1c2', x: tileX(at.x), y: footOf(at.y) - 14, z: 0.55, grow: 0.4, t: 0, life: 0.35 });
      }
      looks.set(bone.who, lk);
    }
    for (const e of ev) react(e);
    if (s.score > hi) { hi = s.score; saveHi(); }
  }
  // what the player sees and hears when something happens
  function react(e) {
    const at = (x, y) => [tileX(x), TOP + y * TS + TS / 2];
    switch (e.type) {
      case 'halo': pops.push({ x: e.x, y: e.y, t: 0 }); sound('halo'); break;
      case 'can': {
        const [x, y] = at(e.x, e.y);
        bite = BITE;
        sparks.push({ id: 'powerup-can/r0c2', x, y: y - 6, z: 1, grow: 0.3, t: 0, life: 0.5 });
        sparks.push({ id: 'powerup-can/r0c3', x, y: y - 16, z: 0.9, grow: 0.8, t: 0, life: 0.6 });
        sparks.push({ id: 'fx/r1c0', x, y: y - 8, z: 0.7, grow: 0.8, t: 0, life: 0.4 });
        sound('can');
        break;
      }
      case 'scare': music('scared'); break;
      case 'calm': music('play'); break;
      case 'eat': {
        const [x, y] = at(e.x, e.y);
        bite = BITE;
        popups.push({ text: String(e.points), x, y: y - 30, color: C.mint, t: 0, life: 1 });
        sparks.push({ id: 'fx/r1c0', x, y: y - 14, z: 0.8, grow: 1, t: 0, life: 0.4 });
        sound('eat');
        break;
      }
      case 'bonus-show': sound('bonus-show'); break;
      case 'bonus': {
        const [x, y] = at(e.x, e.y);
        bite = BITE;
        popups.push({ text: String(e.points), x, y: y - 16, color: C.yellow, t: 0, life: 1.2 });
        sparks.push({ id: 'fx/r1c1', x, y, z: 0.8, grow: 1.2, t: 0, life: 0.5 });
        sound('bonus');
        break;
      }
      case 'extra': popups.push({ text: '1UP', x: tileX(view.x), y: footOf(view.y) - 60, color: C.pink, t: 0, life: 1.4 }); sound('extra'); break;
      case 'rise': sound('rise'); break;
      case 'charge': sound('charge'); break;
      case 'caught': catcher = e.who; music(null); sound('caught'); break;
      case 'life': resetLooks(); go('ready'); break;
      case 'clear': go('clear'); music('clear'); break;
      case 'over': go('over'); music('over'); break;
    }
  }
  // the run, for the ticket
  function summary() {
    return { score: s.score, level: s.level, stats: JSON.parse(JSON.stringify(s.stats)), hi, date: new Date() };
  }

  // ---------- one frame: real elapsed time ----------
  const perf = { last: 0, costs: [], frames: [] };
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, perf.last ? (now - perf.last) / 1000 : 0);   // a hidden tab does not teleport anyone
    perf.last = now;
    if (!VW) return;
    const t0 = performance.now();
    update(dt);
    drawn = [];
    if (scene === 'title' || scene === 'zoomin') drawTitle(); else if (scene !== 'zoomout') drawGame();   // flying out, the tube is off
    composite();
    perf.costs.push(performance.now() - t0); if (perf.costs.length > 120) perf.costs.shift();
    perf.frames.push(now); while (perf.frames[0] < now - 1000) perf.frames.shift();
  }

  // ---------- controls: keys, and swipes anywhere on the page (a held mouse drag works the same) ----------
  const steerable = () => scene === 'play' || scene === 'ready';
  const ticketWaits = () => !!(window.QR_TICKET && QR_TICKET.waiting());
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;                   // Ctrl/Cmd/Alt shortcuts belong to the browser
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const on = sel => e.target && e.target.closest && e.target.closest(sel);
    if (on('input, textarea')) return;                                  // typing a nick
    if (on('button, a') && (k === 'Enter' || k === ' ')) return;        // pressing a focused button
    if (k === 'm') { if (window.QR_AUDIO) QR_AUDIO.toggle(); return; }
    if ((k === 'p' || k === 'Escape') && scene === 'play') { pause(!paused); e.preventDefault(); return; }
    if (scene === 'title') {                                           // letters, digits, space, Enter, arrows: not F5, Escape, Tab...
      const play = k.length === 1 || k === 'Enter' || k.startsWith('Arrow');
      if (play && !ticketWaits()) { e.preventDefault(); start(); }      // a stray key must not throw a ticket away
      return;
    }
    const d = KEYS[k];
    if (!d) return;
    e.preventDefault();
    if (paused) pause(false);
    if (steerable()) Q.steer(s, d);
  });
  let touchAt = null;
  // a coin from the title: a mouse drops it on press, a finger on lifting, the moment a phone lets sound start
  const coin = e => { if (e.target === cv && scene === 'title' && !(window.QR_TICKET && QR_TICKET.busy())) start(); };
  addEventListener('pointerdown', e => {
    if (e.target !== cv) return;                                      // the ticket printer has its own buttons
    if (scene === 'title') { if (e.pointerType === 'mouse' && e.button === 0) coin(e); return; }
    if (paused) { pause(false); return; }
    if (touchAt && !e.isPrimary) return;                             // a second finger: the first one keeps steering
    if (e.pointerType === 'mouse' && e.button !== 0) return;         // only the main mouse button drags
    touchAt = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  addEventListener('pointermove', e => {
    if (!touchAt || e.pointerId !== touchAt.id) return;
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) { touchAt = null; return; }   // its release was missed
    const dx = e.clientX - touchAt.x, dy = e.clientY - touchAt.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
    if (steerable()) Q.steer(s, Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'L' : 'R') : (dy < 0 ? 'U' : 'D'));
    touchAt.x = e.clientX; touchAt.y = e.clientY;                      // keep the finger down to swipe again
  });
  const lift = e => { if (touchAt && e.pointerId === touchAt.id) touchAt = null; };
  addEventListener('pointerup', e => { lift(e); if (e.pointerType !== 'mouse') coin(e); });
  addEventListener('pointercancel', lift);
  addEventListener('resize', fit);
  document.addEventListener('visibilitychange', () => { if (document.hidden && scene === 'play') pause(true); });

  // the test hook: scripts/quirk-run/quirk-e2e.js drives the real page through it
  window.__qrTest = {
    ready: () => loaded && VW > 0,
    scene: () => scene,
    state: () => {
      const p = Q.pos(s), [id, flip] = protaPose();
      return { x: +p.x.toFixed(3), y: +p.y.toFixed(3), score: s.score, hi, level: s.level, halos: s.halos.size,
        dir: s.p.dir, pose: id, flip, lives: s.lives, scene, zoom, paused, scare: s.scare, power: +power().toFixed(3),
        bones: s.bones.map(b => { const at = Q.bonePos(b), [bid, , look] = bonePose(b); return { who: b.who, mode: b.mode, x: at.x, y: at.y, pose: bid, look }; }) };
    },
    play: opts => { s = Q.newGame(Q.MAZE, opts); resetLooks(); zoom = 1; fresh = false; pause(false); go('play'); },
    core: () => s,
    setHalos: keys => { s.halos = new Set(keys); },
    // where the game picture is, in CSS px; density = picture pixels per device pixel (1: drawn sharp, not stretched)
    screen: () => { const b = screenBox(), k = Math.min(b.w / W, b.h / H), d = devicePixelRatio || 1;
      return { x: (b.x + (b.w - W * k) / 2) / d, y: (b.y + (b.h - H * k) / 2) / d, w: W * k / d, h: H * k / d, density: scr.width / (W * k) }; },
    texts: () => drawn,
    perf: () => ({ fps: perf.frames.length, ms: perf.costs.reduce((a, b) => a + b, 0) / Math.max(1, perf.costs.length) }),
  };
  // for the ticket printer (ticket.js): where the cabinet stands (p: 0 the whole cabinet, 1 its screen), a coin, the art
  window.QR_GAME = {
    ready: () => loaded && VW > 0,
    scene: () => scene,
    start,
    screenBox: (p = zoom) => { const b = screenBox(p), d = devicePixelRatio || 1; return { x: b.x / d, y: b.y / d, w: b.w / d, h: b.h / d }; },
    machineBox: (p = zoom) => { const cam = camera(p), m = cabInfo.machine, d = devicePixelRatio || 1;
      return { x: ((m.x - cam.x) * cam.z + VW / 2) / d, y: ((m.y - cam.y) * cam.z + VH / 2) / d, w: m.w * cam.z / d, h: m.h * cam.z / d }; },
    art: () => ({ img, atlas, logo: logoImg }),
    glyphs: GLYPH,
    credit: CREDIT,
    dim: C.dim,
  };

  // ---------- load everything, then start ----------
  const pic = src => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });
  const json = src => fetch(src).then(r => { if (!r.ok) throw new Error(src); return r.json(); });
  // a scared Bone is drawn blue; flickering white when the scare is about to end
  function recolour(im, lo, hi_) {
    const c = document.createElement('canvas');
    c.width = im.width; c.height = im.height;
    const x = c.getContext('2d');
    x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      if (!p[i + 3]) continue;
      const l = Math.min(1, (0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2]) / 255 * 1.15);
      for (let k = 0; k < 3; k++) p[i + k] = Math.round(lo[k] + (hi_[k] - lo[k]) * l);
    }
    x.putImageData(d, 0, 0);
    return c;
  }
  // the cabinet picture with its edges faded, so it melts into the same room, blurred and dimmed, around it
  function soften(im) {
    const c = document.createElement('canvas');
    c.width = im.width; c.height = im.height;
    const x = c.getContext('2d');
    x.drawImage(im, 0, 0);
    x.globalCompositeOperation = 'destination-out';
    const fade = (x0, y0, x1, y1, w, h, sx, sy) => {
      const gr = x.createLinearGradient(x0, y0, x1, y1);
      gr.addColorStop(0, 'rgba(0, 0, 0, 1)'); gr.addColorStop(1, 'rgba(0, 0, 0, 0)');
      x.fillStyle = gr; x.fillRect(sx, sy, w, h);
    };
    const v = Math.round(im.height * 0.05), u = Math.round(im.width * 0.04);
    fade(0, 0, 0, v, im.width, v, 0, 0);
    fade(0, im.height, 0, im.height - v, im.width, v, 0, im.height - v);
    fade(0, 0, u, 0, u, im.height, 0, 0);
    fade(im.width, 0, im.width - u, 0, u, im.height, im.width - u, 0);
    return c;
  }
  function blurred(im) {
    let c = im;
    for (const w of [384, 96, 48]) {                                   // shrink in steps: a smooth, cheap blur once scaled back up
      const n = document.createElement('canvas');
      n.width = w; n.height = Math.round(w * im.height / im.width);
      const x = n.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.fillStyle = C.room; x.fillRect(0, 0, n.width, n.height);
      x.drawImage(c, 0, 0, n.width, n.height);
      c = n;
    }
    const x = c.getContext('2d');
    x.fillStyle = 'rgba(7, 4, 15, 0.55)'; x.fillRect(0, 0, c.width, c.height);
    return c;
  }
  Promise.all([
    ...SHEETS.map(n => Promise.all([json(`assets/${n}.json`), pic(`assets/${n}.png`)]).then(([j, i]) => { atlas[n] = j; img[n] = i; })),
    json('assets/cabinet.json').then(j => { cabInfo = j; }),
    pic('assets/cabinet.webp').then(i => { cabImg = i; }),
    pic('assets/title.webp').then(i => { titleImg = i; }),
    pic('assets/logo.webp').then(i => { logoImg = i; }),
  ]).then(() => {
    roomImg = blurred(cabImg); cabImg = soften(cabImg);
    for (const who of Q.CAST) tint[who] = { blue: recolour(img[who], [18, 26, 110], [150, 185, 255]), white: recolour(img[who], [150, 150, 210], [255, 255, 255]) };
    loaded = true;
    fit();
    if (window.QR_TICKET) QR_TICKET.scene(scene);
    requestAnimationFrame(frame);
  }).catch(() => {                                                       // a file missing, or anything else that stops the start
    const note = document.createElement('p');
    note.textContent = 'Could not load the game. Reload the page to try again.';
    note.style.cssText = 'color:#ffd65c;font:16px monospace;text-align:center;padding:24px';
    cv.replaceWith(note);
  });
})();
