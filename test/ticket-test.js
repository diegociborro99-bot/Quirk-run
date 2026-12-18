// Checks the parts of Quirk Run's ticket printer (public/ticket.js) that need no browser.
// Run: node test/ticket-test.js
const Q = require('../public/core.js');
const T = require('../public/ticket.js');
let failed = 0;
const check = (ok, msg) => { console.log((ok ? 'PASS: ' : 'FAIL: ') + msg); if (!ok) failed++; };

// ---------- the nick: what you type is what gets printed ----------
check(T.cleanTyped('@Quirky Fan!') === '@QuirkyFan', 'only letters, digits, _ . - and a leading @');
check(T.cleanTyped('@@a@b') === '@ab', 'one @, at the start');
check(T.cleanTyped('a'.repeat(30)).length === 15 && T.cleanTyped('@' + 'a'.repeat(30)).length === 16, 'at most 15 characters after the @');
check(T.onTicket('') === 'anonymous' && T.onTicket('@') === 'anonymous', 'no name prints as anonymous');
check(T.onTicket('quirky') === '@quirky' && T.onTicket('@quirky') === '@quirky', 'a name always prints with its @');

// ---------- the code under the barcode ----------
check(T.code(7, 1230) === 'QR-7-001230', 'the code is the run and the score');

// ---------- two inks: navy for the dark, pink for the middle, paper for the light ----------
check(T.ink(20, 20, 60, 255) === 'navy', 'dark goes navy');
check(T.ink(255, 79, 160, 255) === 'pink', 'pink stays pink');
check(T.ink(250, 240, 220, 255) === null && T.ink(20, 20, 20, 40) === null, 'light and see-through are bare paper');

// ---------- the points: every point of a real run is on the ticket, once ----------
// a whole game played by a random thumb, with every eaten Bone's points added up from the events
let worst = 0;
for (let seed = 1; seed <= 12; seed++) {
  const s = Q.newGame();
  let r = seed * 7919, bones = 0;
  const rnd = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = 0; i < 60 * 240 && !s.over; i++) {
    if (i % 20 === 0) Q.steer(s, 'LRUD'[Math.floor(rnd() * 4)]);
    for (const e of Q.step(s, 1 / 60)) {
      if (e.type === 'eat') bones += e.points;
      if (e.type === 'clear') Q.nextLevel(s);
    }
  }
  const rows = T.breakdown({ score: s.score, stats: s.stats }, Q.RULES);
  const sum = rows.reduce((a, row) => a + row.points, 0);
  const b = rows.find(row => row.key === 'bones');
  if (sum !== s.score || b.points !== bones) worst++;
}
check(worst === 0, 'halos + cans + Bones + items add up to the score, and the Bones row is what the Bones gave');
// a run that does catch Bones and grabs a treat: each row is what that thing gave, not just what is left over
{
  const R = Q.RULES, s = Q.newGame();
  s.clock = R.SCHEDULE[0] + 1;
  let gave = { bones: 0, items: 0 };
  const play = secs => { for (let t = 0; t < secs; t += 1 / 60) for (const e of Q.step(s, 1 / 60)) { if (e.type === 'eat') gave.bones += e.points; if (e.type === 'bonus') gave.items += e.points; } };
  Object.assign(s.p, { x: 2, y: 1, t: 0, dir: null, want: 'L' });                // onto the top-left can
  play(0.3);
  for (const who of ['golden', 'gum']) {                                       // two Bones walk into the prota while scared
    const b = s.bones.find(x => x.who === who);
    Object.assign(b, { x: s.p.x, y: s.p.y, t: 0, dir: 'R', mode: 'scared', path: null });
    play(1);
  }
  s.bonus = { item: 'pizza', points: 300, time: 5 };
  Object.assign(s.p, { x: R.BONUS_AT[0] + 1, y: R.BONUS_AT[1], t: 0, dir: null, want: 'L' });
  play(0.4);
  const rows = Object.fromEntries(T.breakdown({ score: s.score, stats: s.stats }, R).map(r => [r.key, r.points]));
  check(gave.bones === 600 && gave.items === 300, `the run caught two Bones (${gave.bones}) and a pizza (${gave.items})`);
  check(rows.bones === gave.bones && rows.items === gave.items && rows.halos === s.stats.halos * 10 && rows.cans === 50 &&
    rows.halos + rows.cans + rows.bones + rows.items === s.score, `every row is what it gave (${JSON.stringify(rows)}, score ${s.score})`);
}
const rows = T.breakdown({ score: 74 * 10 + 4 * 50 + 3000 + 100 + 300, stats: { halos: 74, cans: 4, items: { donut: 1, pizza: 1 }, bones: { golden: 1, gum: 1, fire: 1, ooze: 1 } } }, Q.RULES);
check(JSON.stringify(rows.map(r => [r.key, r.count, r.points])) === '[["halos",74,740],["cans",4,200],["bones",4,3000],["items",2,400]]',
  'one row each for halos, cans, Bones and items, with how many and how much');

console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
process.exit(failed ? 1 : 0);
