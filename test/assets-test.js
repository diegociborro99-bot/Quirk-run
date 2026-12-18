// Quirk Run sprite atlas checks. Run: node test/assets-test.js [character ...]
// The atlases are built by test/build-sprites.py from the sheets in art-src/.
const fs = require('fs'), path = require('path'), assert = require('assert');
const DIR = path.join(__dirname, '..', 'public', 'assets');
const CAST = ['prota', 'ooze', 'gum', 'golden', 'fire'];
const who = process.argv.slice(2).length ? process.argv.slice(2) : CAST;
// Size = the geometric mean of height and skull width: the approved design evens out both. ChatGPT drew some
// sheets with other proportions (Gum's big-headed walk, a small-skulled scared Gum), so no scale can match both:
// the mix stays within 10% and neither measure strays more than 25% (20% across the cast).
const TOL = 0.10, ONE = 0.25, CAST_ONE = 0.20;

// frames every character has, per sheet: [sheet, columns, rows]
const SHEETS = [['walk', 3, 3], ['states', 3, 2], ['baby', 3, 2], ['baby2', 2, 1], ['actions', 3, 2]];

function pngInfo(file) {
  const b = fs.readFileSync(file);
  assert.strictEqual(b.toString('latin1', 1, 4), 'PNG', file + ' is a PNG');
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), colorType: b[25] };
}

// RGBA pixels of an 8-bit, non-interlaced RGBA PNG (what build-sprites.py writes), no dependencies
function pngPixels(file) {
  const b = fs.readFileSync(file), idat = [];
  let w = 0, h = 0;
  for (let p = 8; p < b.length;) {
    const len = b.readUInt32BE(p), type = b.toString('latin1', p + 4, p + 8);
    if (type === 'IHDR') {
      w = b.readUInt32BE(p + 8); h = b.readUInt32BE(p + 12);
      assert.ok(b[p + 16] === 8 && b[p + 17] === 6 && b[p + 20] === 0, file + ': 8-bit RGBA, not interlaced');
    }
    if (type === 'IDAT') idat.push(b.subarray(p + 8, p + 8 + len));
    p += 12 + len;
  }
  const raw = require('zlib').inflateSync(Buffer.concat(idat)), stride = w * 4, px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)], src = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? px[y * stride + x - 4] : 0, up = y ? px[(y - 1) * stride + x] : 0;
      const ul = y && x >= 4 ? px[(y - 1) * stride + x - 4] : 0;
      let v = raw[src + x];
      if (filter === 1) v += a;
      else if (filter === 2) v += up;
      else if (filter === 3) v += (a + up) >> 1;
      else if (filter === 4) {
        const q = a + up - ul, pa = Math.abs(q - a), pb = Math.abs(q - up), pc = Math.abs(q - ul);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? up : ul;
      }
      px[y * stride + x] = v & 255;
    }
  }
  return { w, h, px };
}
// where the head is, left to right, measured from the frame's anchor (rows 15-45% from the top: head, not antennae tips)
function headX(img, f) {
  let lo = Infinity, hi = -Infinity;
  for (let y = f.y + Math.floor(f.h * 0.15); y < f.y + Math.floor(f.h * 0.45); y++)
    for (let x = f.x; x < f.x + f.w; x++) if (img.px[(y * img.w + x) * 4 + 3]) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
  return f.dx + (lo + hi + 1) / 2 - f.x;
}

const sizes = {};
// width of the skull: the top big blob once thin parts (antennae, arms, drips) are opened away
function skullW(img, f) {
  const R = 2, on = (m, x, y) => x >= 0 && y >= 0 && x < f.w && y < f.h && m[y * f.w + x];
  const disc = [];
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (i * i + j * j <= R * R) disc.push([i, j]);
  const a = new Uint8Array(f.w * f.h);
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) a[y * f.w + x] = img.px[((f.y + y) * img.w + f.x + x) * 4 + 3] ? 1 : 0;
  const morph = (m, all) => {
    const o = new Uint8Array(m.length);
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++)
      o[y * f.w + x] = all ? +disc.every(([i, j]) => on(m, x + i, y + j)) : +disc.some(([i, j]) => on(m, x + i, y + j));
    return o;
  };
  const o = morph(morph(a, true), false), lab = new Int32Array(o.length), blobs = [];
  for (let k = 0; k < o.length; k++) {
    if (!o[k] || lab[k]) continue;
    const b = { n: 0, top: Infinity, lo: Infinity, hi: -Infinity }, stack = [k];
    lab[k] = blobs.length + 1;
    while (stack.length) {
      const q = stack.pop(), x = q % f.w, y = (q / f.w) | 0;
      b.n++; b.top = Math.min(b.top, y); b.lo = Math.min(b.lo, x); b.hi = Math.max(b.hi, x);
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nq = (y + j) * f.w + x + i;
        if (on(o, x + i, y + j) && !lab[nq]) { lab[nq] = blobs.length + 1; stack.push(nq); }
      }
    }
    blobs.push(b);
  }
  const most = Math.max(...blobs.map(b => b.n));
  const head = blobs.filter(b => b.n > 0.15 * most).sort((p, q) => p.top - q.top)[0];
  return head.hi - head.lo + 1;
}

for (const name of who) {
  const json = path.join(DIR, name + '.json'), png = path.join(DIR, name + '.png');
  assert.ok(fs.existsSync(json), name + '.json exists');
  assert.ok(fs.existsSync(png), name + '.png exists');
  const atlas = JSON.parse(fs.readFileSync(json, 'utf8')), img = pngInfo(png);
  assert.strictEqual(img.colorType, 6, name + ': atlas is RGBA');
  assert.ok(atlas.ha >= 40 && atlas.ha <= 64, name + ': adult height is a sane game size');

  for (const [sheet, cols, rows] of SHEETS) {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const id = `${sheet}/r${r}c${c}`, f = atlas.frames[id];
      assert.ok(f, `${name}: frame ${id} present`);
      assert.ok(f.x >= 0 && f.y >= 0 && f.x + f.w <= img.w && f.y + f.h <= img.h, `${name}: ${id} inside the atlas`);
      assert.ok(f.w > 4 && f.h > 4, `${name}: ${id} is not empty`);
      // the anchor (centre of the pose's cell) falls within the sprite, give or take a few pixels
      assert.ok(f.dx <= 2 && f.dx + f.w >= -2, `${name}: ${id} anchor is near the sprite (dx ${f.dx}, w ${f.w})`);
    }
  }
  // walking must not shake: the head stays put across the steps of each walk row
  const pix = pngPixels(png);
  for (let r = 0; r < 3; r++) {
    const xs = [0, 1, 2].map(c => headX(pix, atlas.frames[`walk/r${r}c${c}`]));
    const spread = Math.max(...xs) - Math.min(...xs);
    assert.ok(spread <= 1.5, `${name}: walk row ${r} head moves ${spread.toFixed(1)}px between steps (${xs.map(x => x.toFixed(1)).join(', ')})`);
  }
  const sitting = atlas.frames['baby/r0c0'], walking = atlas.frames['walk/r1c1'];
  assert.ok(sitting.h < walking.h, `${name}: the baby (${sitting.h}px) is smaller than the adult (${walking.h}px)`);
  // one character keeps one size: scared, biting or sitting big, it is as big as when it walks (or sits as a baby)
  // (a skull 25 px wide measures within ±3 px from frame to frame, so the walk counts its three front steps)
  const WALK = ['walk/r1c0', 'walk/r1c1', 'walk/r1c2'], avg = (ids, f) => ids.reduce((a, id) => a + f(id), 0) / ids.length;
  const skull = id => id === 'walk' ? avg(WALK, skull) : skullW(pix, atlas.frames[id]);
  const tall = id => id === 'walk' ? avg(WALK, tall) : atlas.frames[id].h;
  for (const [id, ref] of [['states/r1c0', 'walk'], ['actions/r0c1', 'walk'], ['baby2/r0c0', 'baby/r0c0']]) {
    const kh = tall(id) / tall(ref), ks = skull(id) / skull(ref), k = Math.sqrt(kh * ks);
    const say = `${name}: ${id} is ${tall(id)}px tall with a ${skull(id)}px skull, ${ref} ${tall(ref).toFixed(1)}/${skull(ref).toFixed(1)}px`;
    assert.ok(Math.abs(k - 1) <= TOL, `${say}: ${Math.round(k * 100)}% as big`);
    assert.ok(Math.abs(kh - 1) <= ONE && Math.abs(ks - 1) <= ONE, `${say}: too far apart in one measure`);
  }
  sizes[name] = { adultH: tall('walk'), adultS: skull('walk'), babyH: sitting.h, babyS: skull('baby/r0c0'), ha: atlas.ha };
  // no two frames overlap in the atlas
  const fs_ = Object.values(atlas.frames);
  for (let i = 0; i < fs_.length; i++) for (let j = i + 1; j < fs_.length; j++) {
    const a = fs_[i], b = fs_[j];
    assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${name}: frames ${i} and ${j} overlap`);
  }
  console.log(`${name}: ok (${Object.keys(atlas.frames).length} frames, atlas ${img.w}x${img.h})`);
}

// props: every can, bonus item and effect, the items about the size of a maze tile
{
  const atlas = JSON.parse(fs.readFileSync(path.join(DIR, 'props.json'), 'utf8')), img = pngInfo(path.join(DIR, 'props.png'));
  for (const [sheet, cols, rows] of [['powerup-can', 4, 1], ['items', 4, 2], ['fx', 4, 2]])
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const id = `${sheet}/r${r}c${c}`, f = atlas.frames[id];
      assert.ok(f && f.w > 3 && f.h > 3 && f.x + f.w <= img.w && f.y + f.h <= img.h, `props: ${id} present and inside the atlas`);
    }
  for (let i = 1; i < 8; i++) {
    const f = atlas.frames[`items/r${i >> 2}c${i % 4}`];
    assert.ok(f.h >= 16 && f.h <= 28 && f.w <= 30, `props: bonus item ${i} is ${f.w}x${f.h}, about a tile`);
  }
  console.log(`props: ok (${Object.keys(atlas.frames).length} frames)`);
}

// the cast side by side: same height and same skull, give or take 10%, for the adults and for the babies
if (who.length === CAST.length) {
  const mean = k => CAST.reduce((a, n) => a + sizes[n][k], 0) / CAST.length;
  const ha = sizes.prota.ha, hb = Math.round(ha * 0.72);
  for (const n of CAST) {
    const z = sizes[n];
    for (const [who_, h, sk, H, SK] of [['adult', z.adultH, z.adultS, ha, mean('adultS')], ['baby', z.babyH, z.babyS, hb, mean('babyS')]]) {
      const kh = h / H, ks = sk / SK, k = Math.sqrt(kh * ks), say = `${n}: ${who_} ${h.toFixed(1)}px tall, skull ${sk.toFixed(1)}px; the cast ${H}px, ${SK.toFixed(1)}px`;
      assert.ok(Math.abs(k - 1) <= TOL, `${say}: ${Math.round(k * 100)}% as big`);
      assert.ok(Math.abs(kh - 1) <= CAST_ONE && Math.abs(ks - 1) <= CAST_ONE, `${say}: too far apart in one measure`);
    }
  }
  console.log('sizes (tall/skull): ' + CAST.map(n => `${n} ${sizes[n].adultH.toFixed(0)}/${sizes[n].adultS.toFixed(0)} baby ${sizes[n].babyH}/${sizes[n].babyS}`).join(', '));
}
console.log('ALL PASSED');
