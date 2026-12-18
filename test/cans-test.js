// Quirk Run: Quirk Quencher cans, scares, the chain, bonus items, the extra life and harder levels.
// Run: node test/cans-test.js   Rules: test/DESIGN.md (phase 3).
const assert = require('assert');
const Q = require('../public/core.js');
const R = Q.RULES;
assert.deepStrictEqual(R.BONUS_HALOS, [35, 70], 'the bonus shows after a third and two thirds of the 104 halos');
const kinds = ev => ev.map(e => e.type);
const bone = (s, who) => s.bones.find(b => b.who === who);
const run = (s, secs, dt = 1 / 60) => { const ev = []; for (let t = 0; t < secs - 1e-9; t += dt) ev.push(...Q.step(s, dt)); return ev; };
const until = (s, test, secs = 20, dt = 1 / 60) => {
  const ev = [];
  for (let t = 0; t < secs && !test(s, ev); t += dt) ev.push(...Q.step(s, dt));
  return ev;
};
const place = (b, x, y, dir, mode = 'chase') => Object.assign(b, { x, y, t: 0, dir, mode, path: null, timer: 0, charging: false });
const speedOf = (s, b, dt = 0.05) => { const a = Q.bonePos(b); Q.step(s, dt); const c = Q.bonePos(b); return Math.hypot(c.x - a.x, c.y - a.y) / dt; };
// the prota one tile right of the top-left can, walking onto it
const toCan = s => { Object.assign(s.p, { x: 2, y: 1, t: 0, dir: null, want: 'L' }); };

// ---------- cans ----------
let s = Q.newGame();
assert.deepStrictEqual([...s.cans].sort(), ['13,1', '13,15', '1,1', '1,15'].sort(), 'a can in each corner');
s.clock = R.SCHEDULE[0] + 1;
const g = place(bone(s, 'golden'), 9, 1, 'R');   // (9,1): the only way on is right
const gum = bone(s, 'gum');                         // still a baby in the den
toCan(s);
let ev = run(s, 0.2);
assert.ok(kinds(ev).includes('can') && kinds(ev).includes('scare'), 'drinking a can scares the Bones');
assert.strictEqual(s.score, 50, 'a can is worth 50');
assert.ok(!s.cans.has('1,1'), 'the can is gone');
assert.ok(Math.abs(s.scare - (R.SCARE[0] - 0.2 + 1 / 6)) < 0.05, `the scare lasts ${R.SCARE[0]} s (${s.scare.toFixed(2)} left)`);
assert.strictEqual(g.mode, 'scared', 'a Bone out in the maze is scared');
assert.strictEqual(gum.mode, 'sit', 'a baby in the den is not');
assert.strictEqual(g.dir, 'L', 'a scared Bone turns around at once');
const sp = speedOf(s, g);
assert.ok(Math.abs(sp - R.BONE_SPEED * R.SCARED) < 0.01, `scared Bones are slower (${sp.toFixed(2)} tiles/s)`);
const clockAt = s.clock;
run(s, 1);
assert.ok(Math.abs(s.clock - clockAt) < 1e-9, 'the rest/hunt schedule waits during a scare');

// ---------- scared Bones run from the prota ----------
// at every crossing, from every way in and with the prota anywhere not close, a scared Bone takes the way that leaves it
// farthest from the prota (never straight back), so drinking a can makes them flee instead of wandering at random
{
  const OPP = { U: 'D', D: 'U', L: 'R', R: 'L' };
  const m = Q.newGame().m, open = (x, y) => Q.isOpen(m, x, y);
  const tiles = [];
  for (let y = 0; y < 17; y++) for (let x = 1; x < 14; x++) if (open(x, y) && y !== 8) tiles.push([x, y]);
  const ways = (x, y) => Object.keys(Q.DIRS).filter(d => open(x + Q.DIRS[d][0], y + Q.DIRS[d][1]));
  let tried = 0, wrong = [];
  for (const [jx, jy] of tiles.filter(([x, y]) => ways(x, y).length >= 3)) {
    for (const from of ways(jx, jy)) {
      const dir = OPP[from];                                     // walking in from that side
      for (const [px, py] of tiles.filter(([x, y]) => Math.abs(x - jx) + Math.abs(y - jy) >= 4).filter((_, i) => i % 7 === 0)) {
        const s = Q.newGame();
        s.clock = R.SCHEDULE[0] + 1; s.scare = 5;
        Object.assign(s.p, { x: px, y: py, t: 0, dir: null, want: null });
        const b = place(bone(s, 'golden'), jx, jy, dir, 'scared');
        for (const o of s.bones) if (o !== b) place(o, 7, 8, null, 'sit');
        Q.step(s, 0.001);
        const options = ways(jx, jy).filter(d => d !== OPP[dir]);
        const far = d => (jx + Q.DIRS[d][0] - px) ** 2 + (jy + Q.DIRS[d][1] - py) ** 2;
        const best = Math.max(...options.map(far));
        tried++;
        if (far(b.dir) !== best) wrong.push(`(${jx},${jy}) in ${dir}, prota (${px},${py}): went ${b.dir}`);
      }
    }
  }
  assert.ok(tried > 100 && !wrong.length, `scared Bones flee from the prota at every crossing (${wrong.length} of ${tried} wrong, e.g. ${wrong[0]})`);
}
console.log('cans: ok');

// ---------- the chain: 200, 400, 800, 1600 ----------
s = Q.newGame();
s.clock = R.SCHEDULE[0] + 1;
toCan(s);
run(s, 0.2);
assert.ok(s.scare > 0, 'scared');
s.bones.forEach(b => place(b, 1, 2, 'U', 'scared'));   // all four, scared, right on the prota
s.p.x = 1; s.p.y = 2; s.p.t = 0; s.p.dir = null; s.p.want = null;
const before = s.score;
ev = until(s, (_, e) => e.filter(x => x.type === 'eat').length === 4, 5);
const eats = ev.filter(e => e.type === 'eat');
assert.deepStrictEqual(eats.map(e => e.points), [200, 400, 800, 1600], 'each Bone in one scare is worth double');
assert.strictEqual(s.score - before, 3000, 'the four are worth 3000');
assert.ok(s.bones.every(b => b.mode === 'burst' || b.mode === 'crawl'), 'caught Bones burst into bones');
assert.strictEqual(s.stats.best, 4, 'the best chain of the run is kept for the ticket');
console.log('chain: ok');

// ---------- caught: burst, crawl home fast as a baby, dizzy, stand up again ----------
s = Q.newGame(Q.MAZE, { cast: ['golden'] });
s.clock = R.SCHEDULE[0] + 1;
toCan(s);
run(s, 0.2);
const b1 = place(bone(s, 'golden'), 1, 2, 'U', 'scared');
Object.assign(s.p, { x: 1, y: 2, t: 0, dir: null, want: null });
ev = until(s, (_, e) => kinds(e).includes('eat'), 2);
assert.strictEqual(b1.mode, 'burst', 'it bursts into bones');
assert.ok(s.freeze > 0, 'a short pause to see the points');
const frozen = JSON.stringify([Q.pos(s), Q.bonePos(b1)]);
run(s, R.FREEZE / 2);
assert.strictEqual(JSON.stringify([Q.pos(s), Q.bonePos(b1)]), frozen, 'nothing moves during the pause');
until(s, () => b1.mode === 'crawl', 3);
assert.strictEqual(b1.mode, 'crawl', 'then it crawls home as a baby');
Object.assign(s.p, { x: 13, y: 15, t: 0, dir: null, want: null });   // out of the way
const cs = speedOf(s, b1);
assert.ok(Math.abs(cs - R.CRAWL) < 0.01, `crawling home at ${R.CRAWL} tiles/s, twice a Bone's speed (${cs.toFixed(2)})`);
ev = until(s, () => b1.mode === 'dizzy', 10);
assert.strictEqual(b1.mode, 'dizzy', 'back in the den it sits dizzy');
assert.deepStrictEqual(Q.bonePos(b1), { x: R.SEAT.golden, y: 8 }, 'on its own seat');
ev = until(s, () => b1.mode === 'rise', R.DIZZY + 1);
assert.strictEqual(b1.mode, 'rise', `after ${R.DIZZY} s dizzy it stands up again`);
s.scare = 4;                                       // a scare still going on
until(s, () => b1.mode !== 'rise' && b1.mode !== 'exit', 5);
assert.notStrictEqual(b1.mode, 'scared', 'and comes out unafraid, even if the scare is still on');
console.log('home: ok');

// ---------- the scare ends ----------
s = Q.newGame(Q.MAZE, { cast: ['golden'] });
s.clock = R.SCHEDULE[0] + 1;
const b2 = place(bone(s, 'golden'), 9, 1, 'R');
toCan(s);
run(s, 0.2);
Object.assign(s.p, { x: 13, y: 15, t: 0, dir: null, want: null });   // far from the scared Bone: it must not be caught
ev = until(s, (_, e) => kinds(e).includes('calm'), R.SCARE[0] + 1);
assert.ok(kinds(ev).includes('calm'), 'the scare wears off');
assert.ok(b2.mode === 'chase' || b2.mode === 'rest', `and the Bone hunts again (${b2.mode})`);
console.log('calm: ok');

// ---------- a second can restarts the scare and the chain ----------
s = Q.newGame(Q.MAZE, { cast: ['golden', 'gum'] });
s.clock = R.SCHEDULE[0] + 1;
toCan(s);
run(s, 0.2);
place(bone(s, 'golden'), 1, 2, 'U', 'scared');
Object.assign(s.p, { x: 1, y: 2, t: 0, dir: null, want: null });
until(s, (_, e) => kinds(e).includes('eat'), 2);
run(s, R.FREEZE + 0.05);
Object.assign(s.p, { x: 12, y: 1, t: 0, dir: null, want: 'R' });   // onto the top-right can
run(s, 0.2);
assert.ok(Math.abs(s.scare - R.SCARE[0]) < 0.25, 'the scare starts over');
place(bone(s, 'gum'), 13, 2, 'U', 'scared');
Object.assign(s.p, { x: 13, y: 2, t: 0, dir: null, want: null });
ev = until(s, (_, e) => kinds(e).includes('eat'), 2);
assert.strictEqual(ev.find(e => e.type === 'eat').points, 200, 'and so does the chain');
console.log('second can: ok');

// ---------- bonus items: twice a level, under the den, for a few seconds ----------
// one bite before the first bonus: the halo left of the start, and enough others
const oneBite = s => { const rest = [...s.halos].filter(h => h !== '6,12'); s.halos = new Set([...rest.slice(0, s.m.halos.length - R.BONUS_HALOS[0]), '6,12']); };
s = Q.newGame(Q.MAZE, { cast: [] });
assert.deepStrictEqual(R.BONUS_AT, [7, 10], 'the bonus appears under the den');
oneBite(s);
Object.assign(s.p, { x: 7, y: 12, t: 0, dir: null, want: 'L' });
ev = run(s, 0.2);
let show = ev.find(e => e.type === 'bonus-show');
assert.ok(show && show.item === 'donut' && s.bonus && s.bonus.points === 100, 'level 1: a donut worth 100');
ev = run(s, R.BONUS_TIME + 0.1);
assert.ok(kinds(ev).includes('bonus-gone') && !s.bonus, `it goes away after ${R.BONUS_TIME} s`);
s = Q.newGame(Q.MAZE, { cast: [] });
oneBite(s);
Object.assign(s.p, { x: 8, y: 10, t: 0, dir: null, want: 'L' });    // one tile right of the bonus spot
s.halos.add('9,12');                                               // keep the level going
s.halos.delete('8,10'); s.halos.delete('7,10');                    // only the bonus scores on the way
run(s, 0.01);
s.bonus = { item: 'donut', points: 100, time: R.BONUS_TIME };
const sc = s.score;
ev = run(s, 0.3);
const got = ev.find(e => e.type === 'bonus');
assert.ok(got && got.points === 100 && s.score === sc + 100 && !s.bonus, 'walking over it scores it');
assert.strictEqual(s.stats.items.donut, 1, 'and it goes on the ticket');
const menu = [];
for (let lv = 1; lv <= 9; lv++) menu.push(Q.bonusFor(lv).item + ' ' + Q.bonusFor(lv).points);
assert.deepStrictEqual(menu, ['donut 100', 'pizza 300', 'icecream 500', 'watermelon 700', 'ufo 1000', 'bulb 2000',
  'coin 5000', 'coin 5000', 'coin 5000'], 'one item per level, then the Q coin');
console.log('bonus: ok');

// ---------- the extra life at 10,000 ----------
s = Q.newGame(Q.MAZE, { cast: [] });
s.score = R.EXTRA_AT - 10;
Object.assign(s.p, { x: 7, y: 12, t: 0, dir: null, want: 'L' });
ev = run(s, 0.2);
assert.ok(kinds(ev).includes('extra') && s.lives === R.LIVES + 1, 'one more life at 10,000');
s.score = R.EXTRA_AT * 3;
ev = run(s, 0.4);
assert.ok(!kinds(ev).includes('extra') && s.lives === R.LIVES + 1, 'only once');
console.log('extra life: ok');

// ---------- each level is faster and its scare shorter ----------
s = Q.newGame();
const lv = [];
for (let i = 1; i <= 12; i++) {
  lv.push({ me: s.speed, bones: Q.boneSpeedAt(s), scare: Q.scareTime(s) });
  Q.nextLevel(s);
}
for (let i = 1; i < lv.length; i++) {
  assert.ok(lv[i].me >= lv[i - 1].me && lv[i].bones >= lv[i - 1].bones && lv[i].scare <= lv[i - 1].scare, `level ${i + 1} is no easier`);
  assert.ok(lv[i].bones < lv[i].me, `level ${i + 1}: the prota can still outrun the Bones`);
}
assert.ok(lv[1].me > lv[0].me && lv[1].bones > lv[0].bones && lv[1].scare < lv[0].scare, 'level 2 is harder than level 1');
assert.ok(lv[11].scare >= 2, 'a scare always lasts long enough to use');
console.log('levels: ok');

// ---------- the numbers for the ticket ----------
s = Q.newGame(Q.MAZE, { cast: [] });
Object.assign(s.p, { x: 7, y: 12, t: 0, dir: null, want: 'L' });
run(s, 1);
assert.ok(s.stats.halos >= 5 && s.stats.halos === (s.score / 10), `halos counted (${s.stats.halos})`);
assert.deepStrictEqual(s.stats.bones, { golden: 0, gum: 0, fire: 0, ooze: 0 }, 'Bones caught, per Bone');
console.log('stats: ok');

// ---------- soak: many long games with random steering never break the rules ----------
{
  let rnd = 7;
  const r = () => ((rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648);
  let crawls = 0, deaths = 0, levels = 0;
  for (let game = 0; game < 40; game++) {
    const s = Q.newGame();
    const crawlingSince = new Map();
    for (let f = 0; f < 60 * 120 && !s.over; f++) {
      if (f % 20 === 0) Q.steer(s, 'LRUD'[Math.floor(r() * 4)]);
      if (f % 900 === 0) s.p.want = null;
      const ev = Q.step(s, 1 / 60);
      deaths += ev.filter(e => e.type === 'caught').length;
      if (f % 600 === 599 && !s.dying) { s.halos.clear(); s.cleared = true; }   // a random thumb never clears 104 halos: skip ahead
      if (s.cleared) { Q.nextLevel(s); levels++; }
      const me = Q.pos(s);
      assert.ok(Number.isFinite(me.x) && Number.isFinite(me.y), 'the prota stays somewhere');
      assert.ok(Q.MAZE[s.p.y][(s.p.x + 15) % 15] !== '#', `the prota never stands in a wall (${s.p.x}, ${s.p.y})`);
      for (const b of s.bones) {
        const at = Q.bonePos(b);
        assert.ok(Number.isFinite(at.x) && Number.isFinite(at.y), `${b.who} stays somewhere`);
        if (!b.path && ['chase', 'rest', 'scared', 'crawl'].includes(b.mode)) {
          assert.ok(Q.MAZE[b.y] && Q.MAZE[b.y][(b.x + 15) % 15] !== '#', `${b.who} never walks into a wall (${b.x}, ${b.y}, ${b.mode})`);
          assert.ok(b.dir, `${b.who} is never stuck without a way (${b.x}, ${b.y}, ${b.mode})`);
        }
        if (b.mode === 'crawl') {
          if (!crawlingSince.has(b.who)) { crawlingSince.set(b.who, f); crawls++; }
          assert.ok(f - crawlingSince.get(b.who) < 60 * 6, `${b.who} gets home within 6 s`);
        } else crawlingSince.delete(b.who);
      }
      if (s.scare > 0 && f % 7 === 0) {          // help the soak catch scared Bones now and then
        const sc = s.bones.find(b => b.mode === 'scared');
        if (sc && r() < 0.05) Object.assign(sc, { x: s.p.x, y: s.p.y, t: 0 });
      }
      if (f % 600 === 300 && s.cans.size === 0) s.cans = new Set(s.m.cans);
    }
  }
  assert.ok(crawls > 5 && deaths > 5, `the soak saw Bones caught (${crawls}) and the prota caught (${deaths})`);
  assert.ok(levels >= 40, `and games went on to later, faster levels (${levels} levels)`);
  console.log(`soak: ok (40 games, ${deaths} lives lost, ${crawls} Bones sent home, ${levels} levels cleared)`);
}

console.log('ALL PASSED');
