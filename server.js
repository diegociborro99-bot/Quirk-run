/* QUIRK RUN — tiny zero-dependency static server.
   Serves the game in ./public on the port Railway provides ($PORT). */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, 'public');
const PORT = process.env.PORT || 8080;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};

const server = http.createServer((req, res) => {
  let urlPath;
  try { urlPath = decodeURIComponent(req.url.split('?')[0]); }
  catch { urlPath = req.url.split('?')[0]; }
  // fs throws on a NUL byte instead of failing the request: '/%00' used to take the whole server down
  if (urlPath.includes('\0')) { res.writeHead(400, { 'Content-Type': 'text/plain' }); return res.end('Bad request'); }
  if (urlPath === '') urlPath = '/';
  if (urlPath.endsWith('/')) urlPath += 'index.html';      // a folder serves its index.html (/ is the game)

  // resolve safely inside ROOT (no path traversal)
  const filePath = path.join(ROOT, path.normalize(urlPath));
  if (!filePath.startsWith(ROOT)) { res.writeHead(403); return res.end('Forbidden'); }

  fs.stat(filePath, (err, st) => {
    if (!err && st.isDirectory()) {                         // /assets -> /assets/, so relative links work
      // Built from the resolved folder, never from the raw URL: '//x' or '/\x' would send the visitor to another site.
      const where = '/' + path.relative(ROOT, filePath).split(path.sep).map(encodeURIComponent).join('/') + '/';
      const q = req.url.indexOf('?'), query = q < 0 ? '' : req.url.slice(q);
      res.writeHead(301, { Location: where + (/^\?[\x21-\x7e]*$/.test(query) ? query : '') });
      return res.end();
    }
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(filePath).on('error', () => { res.destroy(); }).pipe(res);
  });
});

server.listen(PORT, () => console.log(`QUIRK RUN live on http://localhost:${PORT}/`));
