// Static server checks: the game at the root, its files, and odd URLs that must not escape the site or crash it.
// Run: node test/server-test.js   (starts its own server on a spare port)
const { spawn } = require('child_process'), http = require('http'), path = require('path'), assert = require('assert');
const PORT = 18000 + Math.floor(Math.random() * 1000);
const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'pipe'] });
srv.on('exit', code => { if (code) { console.error(`server.js exited with code ${code}`); process.exitCode = 1; } });

// raw request: the path goes on the wire exactly as written
const get = (p) => new Promise((ok, fail) => {
  const req = http.request({ host: '127.0.0.1', port: PORT, path: p, method: 'GET' }, (res) => {
    let body = '';
    res.setEncoding('latin1');
    res.on('data', c => { body += c; });
    res.on('end', () => ok({ status: res.statusCode, location: res.headers.location, type: res.headers['content-type'], body }));
  });
  req.on('error', fail);
  req.end();
});

(async () => {
  await new Promise((ok) => srv.stdout.once('data', ok));
  try {
    const home = await get('/');
    assert.strictEqual(home.status, 200, '/ serves the game');
    assert.ok(/<title>[^<]*QUIRK RUN/i.test(home.body), '/ is the game page');
    assert.ok(home.type.startsWith('text/html'), 'as HTML');
    assert.strictEqual((await get('/index.html')).status, 200, 'and by its name');
    for (const f of ['game.js', 'core.js', 'audio.js', 'ticket.js'])
      assert.ok((await get('/' + f)).type.startsWith('text/javascript'), `${f} is served as JavaScript`);
    assert.strictEqual((await get('/assets/prota.json')).status, 200, 'the sprite atlases');
    assert.strictEqual((await get('/assets/cabinet.webp')).type, 'image/webp', 'images with their type');
    assert.deepStrictEqual((await get('/assets')).location, '/assets/', 'a folder without its slash is redirected');
    assert.deepStrictEqual((await get('/assets?x=1')).location, '/assets/?x=1', 'the query string is kept');
    assert.deepStrictEqual((await get('//assets')).location, '/assets/', '//host-looking paths stay on the site');
    assert.deepStrictEqual((await get('/\\evil.com/../../assets')).location, '/assets/', 'a backslash cannot point the redirect at another site');
    assert.strictEqual((await get('/nope.js')).status, 404, 'a missing file is a 404');
    assert.notStrictEqual((await get('/../server.js')).status, 200, 'no way out of public/');
    assert.notStrictEqual((await get('/%2e%2e/server.js')).status, 200, 'not even encoded');
    assert.notStrictEqual((await get('/%2e%2e/package.json')).status, 200, 'nor to the project files');
    assert.strictEqual((await get('/%00')).status, 400, 'a NUL byte is a bad request');
    assert.strictEqual((await get('/')).status, 200, 'and the server is still up');
    console.log('ALL PASSED');
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    srv.kill();
  }
})();
