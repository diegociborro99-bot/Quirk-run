// Quirk Run: the Bones, their den, lives and game over. Run: node test/bones-test.js
// The rules come from test/DESIGN.md (phase 2).
const assert = require('assert');
const Q = require('../public/core.js');
const R = Q.RULES;
const kinds = ev => ev.map(e => e.type);
const bone = (s, who) => s.bones.find(b => b.who === who);
const run = (s, secs, dt = 1 / 60) => { const ev = []; for (let t = 0; t < secs - 1e-9; t += dt) ev.push(...Q.step(s, dt)); return ev; };
// step until something happens (at most `secs`); everything reported up to then
const until = (s, type, secs = 10, dt = 1 / 60) => {
  const ev = [];
  for (let t = 0; t < secs && !ev.some(e => e.type === type); t += dt) ev.push(...Q.step(s, dt));
  return ev;
};
// put a Bone out in the maze, walking by the tile rules
const place = (b, x, y, dir, mode = 'chase') => Object.assign(b, { x, y, t: 0, dir, mode, path: null, timer: 0, charging: false });
const far = s => { s.p.x = 1; s.p.y = 15; s.p.t = 0; s.p.dir = null; s.p.want = null; };   // the prota, out of the way

// ---------- the den: four babies sit, then stand up one by one ----------
let s = Q.newGame();
assert.deepStrictEqual(s.bones.map(b => b.who), ['golden', 'gum', 'fire', 'ooze'], 'the four Bones');
assert.ok(s.bones.every(b => b.mode === 'sit'), 'they start as babies sitting in the den');
assert.strictEqual(s.lives, 3, 'three lives');
for (const b of s.bones) {
  const p = Q.bonePos(b);
  assert.ok(p.y === 8 && p.x > 5.5 && p.x < 8.5, `${b.who} sits inside the den (${p.x}, ${p.y})`);
}
let ev = Q.step(s, 0.01);
assert.strictEqual(bone(s, 'golden').mode, 'rise', 'Golden stands up first');
assert.deepStrictEqual(ev.filter(e => e.type === 'rise').map(e => e.who), ['golden'], 'its magic cloud is reported');
assert.strictEqual(bone(s, 'gum').mode, 'sit', 'the others keep sitting');
const order = [];
for (let t = 0; t < 12; t += 1 / 60) {
  s.clock = 0;                                   // resting the whole time: they keep to their corners, away from the prota
  for (const e of Q.step(s, 1 / 60)) if (e.type === 'rise') order.push(e.who);
}
assert.deepStrictEqual(order, ['gum', 'fire', 'ooze'], 'then Gum, Fire and Ooze, one by one');
console.log('den: ok');

// ---------- leaving the den: through the door, then out in the maze ----------
s = Q.newGame(Q.MAZE, { cast: ['golden'] });
far(s);
run(s, R.RISE + 0.01);
assert.strictEqual(bone(s, 'golden').mode, 'exit', 'after the cloud it walks out');
for (let i = 0; i < 300 && bone(s, 'golden').mode === 'exit'; i++) Q.step(s, 1 / 60);
let g = bone(s, 'golden');
assert.ok(g.mode === 'rest' || g.mode === 'chase', `out of the den it hunts or rests (${g.mode})`);
assert.deepStrictEqual([g.x, g.y], [7, 6], 'it comes out above the door');
console.log('leaving: ok');

// ---------- rest and chase: each Bone goes to its corner now and then ----------
s = Q.newGame(Q.MAZE, { cast: [] });
assert.strictEqual(Q.mode(s), 'rest', 'a level starts with a short rest');
s.clock = R.SCHEDULE[0] + 0.1;
assert.strictEqual(Q.mode(s), 'chase', 'then the hunt');
s.clock = 1e6;
assert.strictEqual(Q.mode(s), 'chase', 'and in the end they only hunt');
console.log('schedule: ok');

// ---------- personalities: where each one aims ----------
s = Q.newGame();
s.clock = R.SCHEDULE[0] + 1;                     // hunting time
Object.assign(s.p, { x: 3, y: 3, t: 0, dir: 'R' });
g = place(bone(s, 'golden'), 11, 3, 'L');
assert.deepStrictEqual(Q.target(s, g), [3, 3], 'Golden goes straight for the prota');
const gum = place(bone(s, 'gum'), 11, 10, 'L');
assert.deepStrictEqual(Q.target(s, gum), [3 + R.AMBUSH, 3], 'Gum aims where the prota is going');
const fire = place(bone(s, 'fire'), 13, 14, 'U');
assert.deepStrictEqual(Q.target(s, fire), [3, 3], 'Fire, far away, comes closer');
place(fire, 5, 10, 'U');
assert.deepStrictEqual(Q.target(s, fire), R.CORNER.fire, 'Fire, near but not in line, prowls back to its corner');
const ooze = place(bone(s, 'ooze'), 1, 14, 'U');
assert.deepStrictEqual(Q.target(s, ooze), [3, 3], 'Ooze follows the prota');
s.clock = 0;                                      // resting time
for (const b of s.bones) assert.deepStrictEqual(Q.target(s, b), R.CORNER[b.who], `${b.who} rests in its own corner`);
console.log('personalities: ok');

// ---------- moving: at a crossing a Bone takes the way closest to its target, never back ----------
s = Q.newGame(Q.MAZE, { cast: ['golden'] });
s.clock = R.SCHEDULE[0] + 1;
Object.assign(s.p, { x: 13, y: 3, t: 0, dir: null });
g = place(bone(s, 'golden'), 3, 3, 'L');          // (3,3): open up, down and both sides; the prota is to the right
Q.step(s, 0.001);
assert.notStrictEqual(g.dir, 'R', 'it does not turn back on the spot');
assert.ok(g.dir === 'U' || g.dir === 'D' || g.dir === 'L', 'it picks another way');
place(g, 6, 3, 'R');                              // heading right along row 3, the prota further right
Q.step(s, 0.001);
assert.strictEqual(g.dir, 'R', 'it keeps on the way that gets closer');
let speed = (() => { const a = Q.bonePos(g); Q.step(s, 0.1); const b = Q.bonePos(g); return Math.hypot(b.x - a.x, b.y - a.y) / 0.1; })();
assert.ok(Math.abs(speed - R.BONE_SPEED) < 0.01, `Golden walks at ${R.BONE_SPEED} tiles/s (${speed.toFixed(2)})`);
// they never walk into the den or through its door while hunting
s = Q.newGame(Q.MAZE, { cast: ['golden'] });
s.clock = R.SCHEDULE[0] + 1;
Object.assign(s.p, { x: 7, y: 12, t: 0, dir: null });
g = place(bone(s, 'golden'), 7, 6, 'L');
for (let i = 0; i < 600; i++) {
  Q.step(s, 1 / 60);
  if (g.mode !== 'chase') break;
  const ch = Q.MAZE[g.y][(g.x + 15) % 15];
  assert.ok(ch !== '#' && ch !== 'H' && ch !== '-', `a hunting Bone stays in the corridors (${g.x}, ${g.y})`);
}
console.log('moving: ok');

// ---------- Fire: in a straight line with the prota, it charges ----------
s = Q.newGame(Q.MAZE, { cast: ['fire'] });
s.clock = R.SCHEDULE[0] + 1;
Object.assign(s.p, { x: 1, y: 3, t: 0, dir: null });
const f2 = place(bone(s, 'fire'), 9, 3, 'L');     // row 3 is open from 1 to 13: Fire sees the prota
ev = Q.step(s, 0.001);
assert.ok(f2.charging && f2.dir === 'L', 'Fire charges at the prota');
assert.deepStrictEqual(kinds(ev), ['charge'], 'the charge is reported');
speed = (() => { const a = Q.bonePos(f2); Q.step(s, 0.1); const b = Q.bonePos(f2); return Math.hypot(b.x - a.x, b.y - a.y) / 0.1; })();
assert.ok(Math.abs(speed - R.BONE_SPEED * R.CHARGE) < 0.01, `charging is ${R.CHARGE}x faster (${speed.toFixed(2)})`);
Object.assign(s.p, { x: 1, y: 1, t: 0, dir: null });   // out of sight
place(f2, 9, 3, 'L', 'chase');
Q.step(s, 0.001);
assert.ok(!f2.charging, 'no line of sight, no charge');
// a wall in between blocks the view: (4,1) and (4,3) share a column, (4,2) is a wall
s = Q.newGame(Q.MAZE, { cast: ['fire'] });
s.clock = R.SCHEDULE[0] + 1;
Object.assign(s.p, { x: 4, y: 3, t: 0, dir: null });
const f3 = place(bone(s, 'fire'), 4, 1, 'R');
Q.step(s, 0.001);
assert.ok(!f3.charging, 'Fire cannot see through walls');
console.log('fire: ok');

// ---------- Ooze: slower, and its slime slows the prota down ----------
s = Q.newGame(Q.MAZE, { cast: ['ooze'] });
s.clock = R.SCHEDULE[0] + 1;
far(s);
const o = place(bone(s, 'ooze'), 6, 3, 'R');
speed = (() => { const a = Q.bonePos(o); Q.step(s, 0.1); const b = Q.bonePos(o); return Math.hypot(b.x - a.x, b.y - a.y) / 0.1; })();
assert.ok(Math.abs(speed - R.BONE_SPEED * R.OOZE) < 0.01, `Ooze is slower (${speed.toFixed(2)} tiles/s)`);
run(s, 0.5);
assert.ok(s.slime.size >= 2, `Ooze leaves slime behind (${s.slime.size} tiles)`);
const [sx, sy] = [...s.slime.keys()][0].split(',').map(Number);
Object.assign(o, { mode: 'sit', timer: 1e9, path: null });   // back in the den: no fresh slime
run(s, R.SLIME + 0.1);
assert.ok(!s.slime.has(sx + ',' + sy), 'slime dries up');
s = Q.newGame(Q.MAZE, { cast: [] });
s.slime.set('6,12', R.SLIME); s.slime.set('5,12', R.SLIME);
Q.steer(s, 'L');
Q.step(s, 0.5 / s.speed);                          // half a tile, onto the slime
let a = Q.pos(s).x;
Q.step(s, 0.1);
speed = (a - Q.pos(s).x) / 0.1;
assert.ok(Math.abs(speed - s.speed * R.SLIMED) < 0.01, `slime slows the prota down (${speed.toFixed(2)} tiles/s)`);
console.log('ooze: ok');

// ---------- caught: the prota gets dizzy and loses a life; all four go back to the den ----------
s = Q.newGame();
s.clock = R.SCHEDULE[0] + 1;
Object.assign(s.p, { x: 3, y: 3, t: 0, dir: null });
g = place(bone(s, 'golden'), 5, 3, 'L');
ev = run(s, 0.5);
assert.ok(kinds(ev).includes('caught'), 'touching a Bone is caught');
assert.ok(s.dying > 0, 'the dizzy fall plays');
const frozen = JSON.stringify([Q.pos(s), s.bones.map(Q.bonePos)]);
run(s, 0.5);
assert.strictEqual(JSON.stringify([Q.pos(s), s.bones.map(Q.bonePos)]), frozen, 'nothing moves while the prota falls');
ev = until(s, 'life', R.DEATH);
assert.ok(kinds(ev).includes('life'), 'a life is lost');
assert.strictEqual(s.lives, 2, 'two lives left');
assert.deepStrictEqual([Q.pos(s).x, Q.pos(s).y], [7, 12], 'the prota is back on the start tile');
assert.ok(s.bones.every(b => b.mode === 'sit'), 'the four Bones are babies in the den again');
assert.ok(s.halos.size > 0 && s.score >= 0, 'the halos eaten stay eaten');
// the last life
s.lives = 1;
Object.assign(s.p, { x: 3, y: 3, t: 0, dir: null });
s.clock = R.SCHEDULE[0] + 1;
place(bone(s, 'golden'), 4, 3, 'L');
ev = run(s, R.DEATH + 1);
assert.ok(kinds(ev).includes('over') && s.over, 'no lives left: game over');
const still = JSON.stringify(s);
assert.deepStrictEqual(Q.step(s, 1), [], 'after game over nothing happens');
assert.strictEqual(JSON.stringify(s), still, 'and nothing changes');
// a Bone still in the den cannot catch anyone
s = Q.newGame();
Object.assign(s.p, { x: 7, y: 6, t: 0, dir: null });
assert.ok(!kinds(run(s, 0.3)).includes('caught'), 'babies in the den are harmless');
console.log('caught: ok');

// ---------- a cleared level sends everyone back ----------
s = Q.newGame();
run(s, 6);
s.halos = new Set(['6,12']);
Object.assign(s.p, { x: 7, y: 12, t: 0, dir: null });
for (const b of s.bones) if (b.mode !== 'sit') place(b, 1, 1, 'R', 'rest');   // far from the prota
Q.steer(s, 'L');
ev = run(s, 0.3);
assert.ok(kinds(ev).includes('clear'), 'level clear');
Q.nextLevel(s);
assert.ok(s.bones.every(b => b.mode === 'sit') && s.level === 2, 'next level: all four sit in the den again');
assert.strictEqual(s.lives, 3, 'lives are kept');
console.log('next level: ok');

console.log('ALL PASSED');
