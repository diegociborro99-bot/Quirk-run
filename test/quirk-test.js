// Quirk Run logic tests. Run: node test/quirk-test.js
const assert = require('assert');
const Q = require('../public/core.js');
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} vs ${b}`);
const at = (s) => Q.pos(s);
// the prota alone: these checks are about walking, no Bone may catch it halfway
const solo = () => Q.newGame(Q.MAZE, { cast: [] });
const kinds = ev => ev.map(e => e.type);

// ---------- maze ----------
const M = Q.parseMaze(Q.MAZE);
assert.strictEqual(M.w, 15, 'maze is 15 wide');
assert.strictEqual(M.h, 17, 'maze is 17 tall');
assert.strictEqual(M.halos.length, 104, '104 halos');
// no bare corridor: every tile you can walk on has a halo or a can, but the prota's start (the den is not a corridor)
for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) {
  const ch = Q.MAZE[y][x], here = x + ',' + y;
  if (ch === '#' || ch === '-' || ch === 'H' || (x === 7 && y === 12)) continue;
  assert.ok(M.halos.includes(here) || M.cans.includes(here), `a halo on every corridor tile (none at ${here})`);
}
assert.ok(!M.halos.includes('7,12'), 'the prota starts on a bare tile');
assert.deepStrictEqual(M.start, [7, 12], 'start tile');
assert.deepStrictEqual(M.door, [7, 7], 'den door');
assert.deepStrictEqual(M.den, [[6, 8], [7, 8], [8, 8]], 'den tiles');
assert.ok(!Q.isOpen(M, 0, 0), 'a wall is closed');
assert.ok(Q.isOpen(M, 1, 1), 'a corner corridor is open');
assert.ok(!Q.isOpen(M, 7, 7), 'the player cannot go through the den door');
assert.ok(!Q.isOpen(M, 7, 8), 'the player cannot go into the den');
assert.ok(Q.isOpen(M, -1, 8) && Q.isOpen(M, 15, 8), 'the tunnel row wraps sideways');
assert.ok(!Q.isOpen(M, 7, -1) && !Q.isOpen(M, 7, 17), 'nothing above or below the maze');
console.log('maze: ok');

// ---------- standing still ----------
let s = solo();
assert.deepStrictEqual([s.p.x, s.p.y], [7, 12], 'the run starts on the start tile');
assert.strictEqual(s.score, 0, 'score starts at 0');
assert.strictEqual(s.halos.size, 104, 'every halo is there');
Q.step(s, 1);
near(at(s).x, 7, 'no input: no movement');
Q.steer(s, 'U');
Q.step(s, 1);
assert.deepStrictEqual([at(s).x, at(s).y], [7, 12], 'a wall above: pressing up does nothing');
console.log('standing: ok');

// ---------- moving and eating ----------
s = solo();
Q.steer(s, 'L');
let ev = Q.step(s, 0.5 / s.speed);
near(at(s).x, 6.5, 'half a tile left after half a tile of time');
assert.strictEqual(s.score, 0, 'nothing eaten between tiles');
ev = Q.step(s, 0.5 / s.speed);
near(at(s).x, 6, 'on the next tile');
assert.strictEqual(s.score, 10, 'a halo is worth 10');
assert.ok(!s.halos.has('6,12'), 'the halo is gone');
assert.deepStrictEqual(kinds(ev), ['halo'], 'eating is reported');
Q.step(s, 1 / s.speed);
assert.strictEqual(s.score, 20, 'the next halo');
console.log('eating: ok');

// a long frame still eats every halo on the way and stops at the wall
s = solo();
Q.steer(s, 'L');
ev = Q.step(s, 10);
assert.deepStrictEqual([at(s).x, at(s).y], [1, 12], 'stops in front of the wall');
assert.strictEqual(s.score, 60, 'six halos on the way, none skipped');
assert.strictEqual(ev.length, 6, 'six eat events');
console.log('long frame: ok');

// ---------- buffered turn ----------
s = solo();
Q.steer(s, 'L');
Q.step(s, 0.2 / s.speed);
Q.steer(s, 'U');                     // up is a wall here: the wish waits for the next opening
Q.step(s, 0.8 / s.speed);
assert.deepStrictEqual([at(s).x, at(s).y], [6, 12], 'kept going left until the opening');
Q.step(s, 0.5 / s.speed);
near(at(s).x, 6, 'turned up');
near(at(s).y, 11.5, 'half a tile up');
console.log('buffered turn: ok');

// ---------- a slightly late turn still turns (swipes are never perfectly on time) ----------
s = solo();
Q.steer(s, 'L');
Q.step(s, 1.15 / s.speed);           // just past the opening at column 6
Q.steer(s, 'U');
Q.step(s, 0);
near(at(s).x, 6, 'cut the corner back onto column 6');
near(at(s).y, 11.85, 'no distance lost: the overshoot goes upward');
s = solo();
Q.steer(s, 'L');
Q.step(s, 1.5 / s.speed);            // too late: halfway to the next tile
Q.steer(s, 'U');
Q.step(s, 0);
near(at(s).y, 12, 'too late to turn here');
near(at(s).x, 5.5, 'keeps going left');
console.log('late turn: ok');

// ---------- the drawn position glides: a cut corner never makes the sprite jump ----------
{
  const FPS = 60, dt = 1 / FPS;
  s = solo();
  Q.steer(s, 'L');
  let view = at(s), worst = 0, settled = null;
  for (let f = 1; f <= 30; f++) {
    if (f === 12) Q.steer(s, 'U');                  // 1.2 tiles walked: a late turn at column 6
    Q.step(s, dt);
    const next = Q.follow(view, at(s), s.speed * dt);
    worst = Math.max(worst, Math.hypot(next.x - view.x, next.y - view.y) / (s.speed * dt));
    view = next;
    if (settled === null && f > 12 && Math.hypot(view.x - at(s).x, view.y - at(s).y) < 1e-9) settled = (f - 12) / FPS;
  }
  assert.ok(s.p.dir === 'U', 'the late turn was taken');
  assert.ok(worst <= 1.6 + 1e-9, `the sprite never moves more than 1.6x its speed in a frame (${worst.toFixed(2)})`);
  assert.ok(settled !== null && settled <= 0.15, `the sprite catches up with the rules within 0.15 s (${settled})`);
  let v = Q.follow({ x: 3, y: 4 }, { x: 3.05, y: 4 }, 0.1);
  near(v.x, 3.05, 'normal walking is drawn exactly');
  v = Q.follow({ x: 0.1, y: 8 }, { x: 14.9, y: 8 }, 0.1);
  near(v.x, 14.9, 'through the tunnel: no glide across the whole screen');
}
console.log('glide: ok');

// ---------- instant reverse ----------
s = solo();
Q.steer(s, 'L');
Q.step(s, 0.3 / s.speed);
Q.steer(s, 'R');
Q.step(s, 0);
near(at(s).x, 6.7, 'reversing does not jump');
Q.step(s, 0.2 / s.speed);
near(at(s).x, 6.9, 'now going right');
console.log('reverse: ok');

// a quick "V" swipe: reverse, then turn at once on a tile that was never reached
s = solo();
Q.steer(s, 'L');
Q.step(s, 1.8 / s.speed);            // x = 5.2: tile 6 eaten, tile 5 still ahead
Q.steer(s, 'R');
Q.step(s, 0);                        // reversed: now heading right from tile 5
Q.steer(s, 'D');
ev = Q.step(s, 0);                   // late turn down on tile 5
near(at(s).x, 5, 'turned down on column 5');
assert.ok(!s.halos.has('5,12'), 'turning on a tile eats its halo');
assert.strictEqual(s.score, 20, 'two halos, no more');
assert.deepStrictEqual(kinds(ev), ['halo'], 'the halo is reported');
console.log('reverse then turn: ok');

// reversing in the tunnel mouth
s = solo();
Object.assign(s.p, { x: 0, y: 8, t: 0.5, dir: 'L' });
Q.steer(s, 'R');
Q.step(s, 0);
near(at(s).x, 14.5, 'the same spot, seen from the other side');
assert.strictEqual(s.p.dir, 'R', 'heading back');
Q.step(s, 0.5 / s.speed);
assert.deepStrictEqual([s.p.x, s.p.t], [0, 0], 'back on tile 0');
console.log('tunnel reverse: ok');

// ---------- tunnel ----------
s = solo();
Object.assign(s.p, { x: 1, y: 8, t: 0, dir: 'L' });
Q.steer(s, 'L');
Q.step(s, 1.5 / s.speed);
near(at(s).x, -0.5, 'halfway into the left exit');
Q.step(s, 0.5 / s.speed);
assert.deepStrictEqual([s.p.x, s.p.y], [14, 8], 'comes out on the right');
console.log('tunnel: ok');

// ---------- the den is closed to the player ----------
s = solo();
Object.assign(s.p, { x: 7, y: 6, t: 0, dir: null });
Q.steer(s, 'D');
Q.step(s, 1);
assert.deepStrictEqual([at(s).x, at(s).y], [7, 6], 'cannot walk through the den door');
console.log('den: ok');

// ---------- level clear ----------
s = solo();
s.halos = new Set(['6,12']);
Q.steer(s, 'L');
ev = Q.step(s, 1);
assert.deepStrictEqual(kinds(ev), ['halo', 'clear'], 'the last halo clears the level');
assert.ok(s.cleared, 'level cleared');
near(at(s).x, 6, 'the player stops on the last halo');
Q.step(s, 1);
near(at(s).x, 6, 'nothing moves after the clear');
Q.nextLevel(s);
assert.strictEqual(s.level, 2, 'level 2');
assert.strictEqual(s.halos.size, 104, 'halos refilled');
assert.ok(!s.cleared, 'playing again');
assert.deepStrictEqual([at(s).x, at(s).y], [7, 12], 'back on the start tile');
assert.strictEqual(s.score, 10, 'the score carries over');
console.log('level clear: ok');

console.log('ALL PASSED');
