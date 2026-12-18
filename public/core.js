/* Game rules without the DOM: maze, the prota, the Bones and their den, cans and scares, bonus items, lives.
   Tested by scripts/quirk-run/quirk-test.js, bones-test.js and cans-test.js. Rules: scripts/quirk-run/DESIGN.md */
const QUIRK_CORE = (() => {
  // # wall   . halo   o can (corner)   - den door   H den   space: open floor
  const MAZE = [
    '###############',
    '#o.....#.....o#',
    '#.#.##.#.##.#.#',
    '#.............#',
    '###.##.#.##.###',
    '###.##.#.##.###',
    '###.........###',
    '###.###-###.###',
    '....##HHH##....',
    '###.#######.###',
    '###.........###',
    '###.##.#.##.###',
    '#...... ......#',
    '#.#.#.###.#.#.#',
    '#.#.........#.#',
    '#o..#######..o#',
    '###############',
  ];
  const START = [7, 12];
  const SPEED = 6;          // tiles per second
  const LATE_TURN = 0.25;   // how far past a crossing (in tiles) a turn is still taken
  const DIRS = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] };
  const OPP = { L: 'R', R: 'L', U: 'D', D: 'U' };
  const ORDER = ['U', 'L', 'D', 'R'];   // when two ways are just as good, the first of these wins
  const CAST = ['golden', 'gum', 'fire', 'ooze'];

  const RULES = {
    BONE_SPEED: 5.6,        // tiles per second, a little slower than the prota
    DEN_SPEED: 3,           // walking out of (or crawling into) the den
    RELEASE: { golden: 0, gum: 2, fire: 5, ooze: 8 },   // seconds after a start until each baby stands up
    RISE: 0.8,              // the magic cloud: baby -> adult
    SCHEDULE: [5, 20, 5, 20, 4],   // seconds of rest, hunt, rest, hunt, rest; after that they only hunt
    CORNER: { golden: [16, -2], gum: [-2, -2], fire: [16, 18], ooze: [-2, 18] },   // where each one rests
    SEAT: { fire: 5.95, golden: 6.65, gum: 7.35, ooze: 8.05 },                     // its seat in the den
    AMBUSH: 4,              // Gum aims this many tiles ahead of the prota
    SHY: 8,                 // Fire, nearer than this and not in line, prowls back to its corner
    SIGHT: 10,              // how far down a straight corridor Fire sees
    CHARGE: 1.6,            // Fire's charge, times its speed
    OOZE: 0.85,             // Ooze's speed, times the others'
    SLIME: 4,               // seconds Ooze's slime stays on a tile
    SLIMED: 0.6,            // the prota's speed on slime, times its own
    CATCH: 0.6,             // tiles between centres for a Bone to catch the prota
    DEATH: 2,               // seconds of dizzy spin and fall
    LIVES: 3,
    HALO: 10, CAN: 50,      // points
    SCARE: [6, 5, 4, 3.5, 3, 2.5, 2],   // seconds a can scares the Bones, level by level (the last one stays)
    SCARED: 0.6,            // a scared Bone's speed, times its own
    CHAIN: [200, 400, 800, 1600],       // points for each Bone caught in one scare
    FREEZE: 0.5,            // seconds everything stops to show the points for a Bone
    BURST: 0.5,             // seconds a caught Bone spends bursting into bones
    CRAWL: 11.2,            // tiles per second crawling home as a baby: twice a Bone's speed
    DIZZY: 3,               // seconds dizzy in the den before standing up again
    BONUS_AT: [7, 10],      // the bonus appears on this tile, under the den
    BONUS_HALOS: [35, 70],  // after this many halos eaten in a level: a third and two thirds of them
    BONUS_TIME: 9,
    BONUS: [['donut', 100], ['pizza', 300], ['icecream', 500], ['watermelon', 700], ['ufo', 1000], ['bulb', 2000], ['coin', 5000]],
    EXTRA_AT: 10000,        // one extra life at this score
  };
  const R = RULES;

  function parseMaze(rows) {
    const m = { rows, w: rows[0].length, h: rows.length, halos: [], cans: [], den: [], start: START.slice(), door: null };
    rows.forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === '.') m.halos.push(x + ',' + y);
      else if (ch === 'o') m.cans.push(x + ',' + y);
      else if (ch === 'H') m.den.push([x, y]);
      else if (ch === '-') m.door = [x, y];
    }));
    return m;
  }
  const wrapX = (m, x) => (x + m.w) % m.w;
  // Where anyone may walk out in the maze: not a wall, not the den or its door. Sideways it wraps (the tunnel).
  function isOpen(m, x, y) {
    if (y < 0 || y >= m.h) return false;
    const ch = m.rows[y][wrapX(m, x)];
    return ch !== '#' && ch !== '-' && ch !== 'H';
  }
  const ahead = (s, d) => isOpen(s.m, s.p.x + DIRS[d][0], s.p.y + DIRS[d][1]);
  const key = (x, y) => x + ',' + y;

  function newGame(rows = MAZE, opts = {}) {
    const m = parseMaze(rows);
    const cast = opts.cast || CAST;
    const s = { m, cast, score: 0, level: 1, speed: SPEED, lives: R.LIVES, cleared: false, over: false, extra: false,
      stats: { halos: 0, cans: 0, bones: Object.fromEntries(CAST.map(w => [w, 0])), items: {}, best: 0, levels: 1 } };
    reset(s);
    return s;
  }
  // a fresh level: every halo and can back, everyone on their starting spot, a little faster than the last
  function reset(s) {
    s.halos = new Set(s.m.halos);
    s.cans = new Set(s.m.cans);
    s.cleared = false;
    s.speed = Math.min(7.2, SPEED + 0.2 * (s.level - 1));
    restart(s);
  }
  const boneSpeedAt = s => Math.min(6.9, R.BONE_SPEED + 0.25 * (s.level - 1));
  const scareTime = s => R.SCARE[Math.min(s.level, R.SCARE.length) - 1];
  const bonusFor = level => { const [item, points] = R.BONUS[Math.min(level, R.BONUS.length) - 1]; return { item, points }; };
  // after a lost life, or at a level's start: the prota on the start tile, the Bones babies in the den
  function restart(s) {
    // x, y: the tile last passed; t: how far (0..1) towards the next tile in dir
    s.p = { x: s.m.start[0], y: s.m.start[1], t: 0, dir: null, want: null };
    const sooner = Math.max(0.4, 1 - 0.15 * (s.level - 1));          // later levels let the babies out sooner
    s.bones = s.cast.map(who => ({ who, mode: 'sit', timer: R.RELEASE[who] * sooner, at: { x: R.SEAT[who], y: 8 },
      x: 7, y: 6, t: 0, dir: null, path: null, charging: false }));
    s.slime = new Map();
    s.clock = 0;              // hunting time since the start, for the rest / hunt schedule (it waits during scares)
    s.dying = 0;
    s.scare = 0;
    s.chain = 0;
    s.freeze = 0;
    s.bonus = null;
  }
  const steer = (s, d) => { s.p.want = d; };
  const tilePos = (e) => {
    const d = DIRS[e.dir] || [0, 0];
    return { x: e.x + d[0] * e.t, y: e.y + d[1] * e.t };
  };
  const pos = (s) => tilePos(s.p);
  const inDen = b => b.mode === 'sit' || b.mode === 'rise' || b.mode === 'dizzy' || !!b.path;
  const hunting = b => !inDen(b) && (b.mode === 'chase' || b.mode === 'rest');
  const bonePos = b => inDen(b) ? { x: b.at.x, y: b.at.y } : tilePos(b);
  // the tile whose centre is nearest
  const tileOf = (m, e) => e.t >= 0.5 && e.dir ? [wrapX(m, e.x + DIRS[e.dir][0]), e.y + DIRS[e.dir][1]] : [e.x, e.y];

  function mode(s) {
    let t = s.clock;
    for (let i = 0; i < R.SCHEDULE.length; i++) {
      if (t < R.SCHEDULE[i]) return i % 2 ? 'chase' : 'rest';
      t -= R.SCHEDULE[i];
    }
    return 'chase';
  }

  // where a Bone heads for: its corner when resting, otherwise its own way of hunting
  function target(s, b) {
    if (mode(s) === 'rest') return R.CORNER[b.who];
    const [px, py] = tileOf(s.m, s.p), d = DIRS[s.p.dir] || [0, 0];
    if (b.who === 'gum') return [px + d[0] * R.AMBUSH, py + d[1] * R.AMBUSH];
    if (b.who === 'fire' && Math.hypot(b.x - px, b.y - py) <= R.SHY) return R.CORNER.fire;
    return [px, py];
  }

  // Fire looks down the corridors: the way to the prota if it is in plain sight, else null
  function sight(s, b) {
    const [px, py] = tileOf(s.m, s.p);
    for (const d of ORDER) {
      const [dx, dy] = DIRS[d];
      for (let k = 1, x = b.x, y = b.y; k <= R.SIGHT; k++) {
        x = wrapX(s.m, x + dx); y += dy;
        if (!isOpen(s.m, x, y)) break;
        if (x === px && y === py) return d;
      }
    }
    return null;
  }

  function arrive(s, ev) {
    const k = key(s.p.x, s.p.y);
    if (s.halos.delete(k)) {
      s.score += R.HALO;
      s.stats.halos++;
      ev.push({ type: 'halo', x: s.p.x, y: s.p.y });
      if (!s.halos.size) { s.cleared = true; s.scare = 0; ev.push({ type: 'clear' }); return; }
      if (!s.bonus && R.BONUS_HALOS.includes(s.m.halos.length - s.halos.size)) {
        s.bonus = { ...bonusFor(s.level), time: R.BONUS_TIME };
        ev.push({ type: 'bonus-show', item: s.bonus.item, x: R.BONUS_AT[0], y: R.BONUS_AT[1] });
      }
    }
    if (s.cans.delete(k)) {
      s.score += R.CAN;
      s.stats.cans++;
      ev.push({ type: 'can', x: s.p.x, y: s.p.y });
      scare(s, ev);
    }
  }

  // a can: every Bone out hunting turns around, blue and slow; the chain starts over
  function scare(s, ev) {
    s.scare = scareTime(s);
    s.chain = 0;
    for (const b of s.bones) {
      if (!hunting(b) && b.mode !== 'scared') continue;
      if (b.mode !== 'scared') turnAround(s, b);
      b.mode = 'scared';
      b.charging = false;
    }
    ev.push({ type: 'scare', time: s.scare });
  }
  function turnAround(s, b) {
    if (b.t > 0) { b.x = wrapX(s.m, b.x + DIRS[b.dir][0]); b.y += DIRS[b.dir][1]; b.t = 1 - b.t; b.dir = OPP[b.dir]; }
    else if (b.dir) b.dir = OPP[b.dir];
  }

  function moveProta(s, dt, ev) {
    const p = s.p;
    if (p.want && p.dir && p.t > 0) {
      if (p.want === OPP[p.dir]) {                            // reverse on the spot
        p.x = wrapX(s.m, p.x + DIRS[p.dir][0]); p.y += DIRS[p.dir][1];
        p.t = 1 - p.t; p.dir = p.want;
      } else if (p.want !== p.dir && p.t <= LATE_TURN && ahead(s, p.want)) {
        p.dir = p.want;                                       // cut the corner, keep the distance
        arrive(s, ev);                                        // the tile turned on counts as reached
        if (s.cleared) return;
      }
    }
    const [tx, ty] = tileOf(s.m, p);
    let left = s.speed * dt * (s.slime.has(key(tx, ty)) ? R.SLIMED : 1);
    while (left > 0) {
      if (p.t === 0) {
        if (p.want && ahead(s, p.want)) p.dir = p.want;
        if (!p.dir || !ahead(s, p.dir)) break;                // stopped by a wall
      }
      const room = 1 - p.t;
      if (left < room) { p.t += left; break; }
      left -= room;
      p.t = 0;
      p.x = wrapX(s.m, p.x + DIRS[p.dir][0]); p.y += DIRS[p.dir][1];
      arrive(s, ev);
      if (s.cleared) break;
    }
  }

  // ---------- the Bones ----------
  function boneSpeed(s, b) {
    if (b.mode === 'crawl') return R.CRAWL;
    const own = boneSpeedAt(s) * (b.who === 'ooze' ? R.OOZE : 1);
    return own * (b.mode === 'scared' ? R.SCARED : b.charging ? R.CHARGE : 1);
  }

  // how many steps from each open tile to the spot above the den door: the way home for a caught Bone
  function homeMap(m) {
    if (m.home) return m.home;
    const dist = new Map([[key(7, 6), 0]]), queue = [[7, 6]];
    while (queue.length) {
      const [x, y] = queue.shift(), d = dist.get(key(x, y));
      for (const [dx, dy] of Object.values(DIRS)) {
        const nx = wrapX(m, x + dx), ny = y + dy;
        if (isOpen(m, nx, ny) && !dist.has(key(nx, ny))) { dist.set(key(nx, ny), d + 1); queue.push([nx, ny]); }
      }
    }
    return (m.home = dist);
  }

  // at a tile centre: which way next
  function decide(s, b, ev) {
    if (b.mode === 'crawl') {                                  // home by the shortest way, turning back if need be
      const home = homeMap(s.m);
      let best = null, bestD = Infinity;
      for (const d of ORDER) {
        const nx = wrapX(s.m, b.x + DIRS[d][0]), ny = b.y + DIRS[d][1], dd = home.get(key(nx, ny));
        if (dd !== undefined && dd < bestD) { best = d; bestD = dd; }
      }
      b.dir = best;
      return;
    }
    const back = OPP[b.dir];
    let ways = ORDER.filter(d => d !== back && isOpen(s.m, b.x + DIRS[d][0], b.y + DIRS[d][1]));
    if (!ways.length) ways = back && isOpen(s.m, b.x + DIRS[back][0], b.y + DIRS[back][1]) ? [back] : [];
    if (!ways.length) { b.dir = null; return; }
    if (b.who === 'fire' && b.mode === 'chase') {
      const seen = sight(s, b);
      if (seen && ways.includes(seen)) {
        if (!b.charging) ev.push({ type: 'charge', who: b.who });
        b.charging = true; b.dir = seen;
        return;
      }
    }
    b.charging = false;
    if (b.mode === 'scared') {                                 // it runs: the way that leaves it farthest from the prota
      let far = null, farD = -1;
      for (const d of ways) {
        const dd = (b.x + DIRS[d][0] - s.p.x) ** 2 + (b.y + DIRS[d][1] - s.p.y) ** 2;
        if (dd > farD) { far = d; farD = dd; }
      }
      b.dir = far;
      return;
    }
    const [tx, ty] = target(s, b);
    let best = null, bestD = Infinity;
    for (const d of ways) {
      const nx = b.x + DIRS[d][0], ny = b.y + DIRS[d][1], dd = (nx - tx) ** 2 + (ny - ty) ** 2;
      if (dd < bestD) { best = d; bestD = dd; }
    }
    b.dir = best;
  }

  // out in the maze, by the same tile steps as the prota
  function walkBone(s, b, dt, ev) {
    let left = boneSpeed(s, b) * dt;
    while (left > 0) {
      if (b.mode === 'crawl' && b.t === 0 && b.x === 7 && b.y === 6) {   // at the door: in to its seat
        b.path = [[7, 7], [7, 8], [R.SEAT[b.who], 8]];
        b.at = { x: 7, y: 6 };
        return;
      }
      if (b.t === 0) { decide(s, b, ev); if (!b.dir) break; }
      const room = 1 - b.t;
      if (left < room) { b.t += left; break; }
      left -= room;
      b.t = 0;
      b.x = wrapX(s.m, b.x + DIRS[b.dir][0]); b.y += DIRS[b.dir][1];
      if (b.who === 'ooze' && b.mode !== 'crawl') s.slime.set(key(b.x, b.y), R.SLIME);
    }
  }

  // inside the den: straight along a list of points; returns true once the last one is reached
  function walkPath(b, dt) {
    let left = R.DEN_SPEED * dt;
    while (left > 0 && b.path.length) {
      const [x, y] = b.path[0], d = Math.hypot(x - b.at.x, y - b.at.y);
      if (d <= left) { b.at = { x, y }; b.path.shift(); left -= d; }
      else { b.at = { x: b.at.x + (x - b.at.x) * left / d, y: b.at.y + (y - b.at.y) * left / d }; left = 0; }
    }
    return !b.path.length;
  }

  function updateBone(s, b, dt, ev) {
    if (b.mode === 'sit') {
      b.timer -= dt;
      if (b.timer <= 0) { b.mode = 'rise'; b.timer += R.RISE; ev.push({ type: 'rise', who: b.who }); }
      return;
    }
    if (b.mode === 'rise') {
      b.timer -= dt;
      if (b.timer <= 0) { b.mode = 'exit'; b.path = [[7, 8], [7, 7], [7, 6]]; }
      return;
    }
    if (b.mode === 'dizzy') {
      b.timer -= dt;
      if (b.timer <= 0) { b.mode = 'rise'; b.timer += R.RISE; ev.push({ type: 'rise', who: b.who }); }
      return;
    }
    if (b.mode === 'burst') {
      b.timer -= dt;
      if (b.timer <= 0) { b.mode = 'crawl'; ev.push({ type: 'crawl', who: b.who }); }
      return;
    }
    if (b.mode === 'crawl' && b.path) {                          // crawling in through the door
      if (walkPath(b, dt)) { b.path = null; b.mode = 'dizzy'; b.timer = R.DIZZY; }
      return;
    }
    if (b.mode === 'exit') {
      if (walkPath(b, dt)) {                                   // out above the door: into the maze
        b.path = null;
        Object.assign(b, { x: 7, y: 6, t: 0, mode: mode(s) });
        const [tx] = target(s, b);
        b.dir = tx < 7 ? 'L' : 'R';
        b.out = true;
      }
      return;
    }
    // out hunting: when the schedule flips between rest and hunt, everyone turns around
    const m = mode(s);
    if (hunting(b) && b.mode !== m) {
      b.mode = m;
      b.charging = false;
      turnAround(s, b);
    }
    walkBone(s, b, dt, ev);
  }

  // shortest way round the tunnel too
  function gap(m, a, b) {
    const dx = Math.abs(a.x - b.x);
    return Math.hypot(Math.min(dx, m.w - dx), a.y - b.y);
  }

  // Advance dt seconds. Returns what happened, in order, as { type, ... }: halo, clear, can, scare, calm, eat, crawl,
  // bonus-show, bonus, bonus-gone, extra, rise, charge, caught, life, over.
  function step(s, dt) {
    const ev = [];
    if (s.over || s.cleared) return ev;
    if (s.freeze > 0) { s.freeze = Math.max(0, s.freeze - dt); return ev; }
    if (s.dying > 0) {
      s.dying -= dt;
      if (s.dying <= 0) {
        s.lives--;
        if (s.lives <= 0) { s.over = true; s.dying = 0; ev.push({ type: 'over' }); }
        else { restart(s); ev.push({ type: 'life', lives: s.lives }); }
      }
      return ev;
    }
    if (s.scare > 0) {
      s.scare -= dt;
      if (s.scare <= 0) {
        s.scare = 0;
        for (const b of s.bones) if (b.mode === 'scared') b.mode = mode(s);
        ev.push({ type: 'calm' });
      }
    } else s.clock += dt;
    if (s.bonus && (s.bonus.time -= dt) <= 0) { s.bonus = null; ev.push({ type: 'bonus-gone' }); }
    moveProta(s, dt, ev);
    if (s.cleared) return ev;
    for (const b of s.bones) updateBone(s, b, dt, ev);
    for (const [k, left] of s.slime) left > dt ? s.slime.set(k, left - dt) : s.slime.delete(k);
    const me = pos(s);
    if (s.bonus && gap(s.m, me, { x: R.BONUS_AT[0], y: R.BONUS_AT[1] }) < 0.5) {
      s.score += s.bonus.points;
      s.stats.items[s.bonus.item] = (s.stats.items[s.bonus.item] || 0) + 1;
      ev.push({ type: 'bonus', item: s.bonus.item, points: s.bonus.points, x: R.BONUS_AT[0], y: R.BONUS_AT[1] });
      s.bonus = null;
    }
    for (const b of s.bones) {
      if (inDen(b) || (b.mode !== 'scared' && !hunting(b))) continue;
      const at = tilePos(b);
      if (gap(s.m, me, at) >= R.CATCH) continue;
      if (b.mode === 'scared') {                                // caught a scared Bone: the next link of the chain
        const points = R.CHAIN[Math.min(s.chain, R.CHAIN.length - 1)];
        s.chain++;
        s.stats.best = Math.max(s.stats.best, s.chain);
        s.score += points;
        s.stats.bones[b.who]++;
        Object.assign(b, { mode: 'burst', timer: R.BURST, charging: false });
        s.freeze = R.FREEZE;
        ev.push({ type: 'eat', who: b.who, points, x: at.x, y: at.y });
        continue;
      }
      s.dying = R.DEATH;
      ev.push({ type: 'caught', who: b.who });
      break;
    }
    if (!s.extra && s.score >= R.EXTRA_AT) { s.extra = true; s.lives++; ev.push({ type: 'extra', lives: s.lives }); }
    return ev;
  }

  function nextLevel(s) { s.level++; s.stats.levels = s.level; reset(s); }

  // Where to draw something that moves by these rules. A cut corner moves the rules' spot sideways at once;
  // the drawing slides there at up to GLIDE times the walking speed instead of jumping.
  const GLIDE = 1.6;
  function follow(view, target, step) {
    const dx = target.x - view.x, dy = target.y - view.y, d = Math.hypot(dx, dy);
    if (d <= step || d > 2) return { x: target.x, y: target.y };       // plain walking, or a tunnel wrap
    const k = Math.min(1, step * GLIDE / d);
    return { x: view.x + dx * k, y: view.y + dy * k };
  }

  return { MAZE, DIRS, RULES, CAST, parseMaze, isOpen, newGame, steer, step, pos, bonePos, mode, target, nextLevel, follow,
    boneSpeedAt, scareTime, bonusFor };
})();
if (typeof module === 'object') module.exports = QUIRK_CORE;   // Node: scripts/quirk-run/quirk-test.js
