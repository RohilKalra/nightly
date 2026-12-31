// Serves the built app, and stores stays in data/stays.json.
import http from 'node:http';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanStay, hotel, search, str } from './lib/lookup.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT) || 4321;
const DATA = process.env.NIGHTLY_DATA || join(ROOT, 'data', 'stays.json');

// ---------- storage
let stays = [];
try { stays = JSON.parse(await readFile(DATA, 'utf8')); }
catch (e) { if (e.code !== 'ENOENT') { console.error(`Could not read ${DATA}: ${e.message}. Fix or move that file, then start again.`); process.exit(1); } }
let writing = Promise.resolve();
function save() {
  const body = JSON.stringify(stays, null, 2);
  const job = writing.then(async () => {
    await mkdir(join(DATA, '..'), { recursive: true });
    await writeFile(DATA + '.tmp', body);
    await rename(DATA + '.tmp', DATA);
  });
  writing = job.catch(() => {});
  return job;
}

// ---------- http
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json' };
async function body(req) {
  let s = '';
  for await (const c of req) { s += c; if (s.length > 1e5) throw new Error('Too much data.'); }
  return JSON.parse(s);
}
http.createServer(async (req, res) => {
  const send = (code, data) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
  try {
    // Only answer pages served from this machine: blocks DNS rebinding and other sites' requests.
    const hosts = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
    if (!hosts.includes(req.headers.host)) return send(403, { error: 'Open this app at localhost.' });
    if (req.headers.origin && !hosts.includes(req.headers.origin.replace('http://', ''))) return send(403, { error: 'Not allowed.' });
    const u = new URL(req.url, 'http://localhost');
    const q = Object.fromEntries(u.searchParams);
    if (u.pathname === '/api/stays' && req.method === 'GET') return send(200, stays);
    const m = /^\/api\/stays\/([\w-]{1,64})$/.exec(u.pathname);
    if (m && req.method === 'PUT') {
      let s;
      try { s = cleanStay(m[1], await body(req)); } catch (e) { return send(400, { error: e.message }); }
      const i = stays.findIndex((x) => x.id === s.id);
      if (i < 0) stays.push(s); else stays[i] = s;
      await save();
      return send(200, s);
    }
    if (m && req.method === 'DELETE') { stays = stays.filter((x) => x.id !== m[1]); await save(); return send(200, {}); }
    if (u.pathname === '/api/search' || u.pathname === '/api/hotel') {
      try {
        return send(200, u.pathname === '/api/search' ? await search(str(q.q, 160)) : await hotel({ osm: str(q.osm, 20), lat: q.lat, lon: q.lon, name: str(q.name) }));
      } catch (e) { console.error(e.message); return send(502, { error: 'Hotel search is unreachable. Check your connection and try again.' }); }
    }
    if (u.pathname.startsWith('/api/')) return send(404, { error: 'Not found' });
    const path = normalize(decodeURIComponent(u.pathname));
    const file = join(ROOT, 'dist', path === '/' ? 'index.html' : path);
    if (!file.startsWith(join(ROOT, 'dist') + '/')) return send(404, { error: 'Not found' });
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) {
    if (e.code !== 'ENOENT') console.error(e);
    send(e.code === 'ENOENT' ? 404 : 500, { error: e.code === 'ENOENT' ? 'Not found' : 'Something went wrong while saving.' });
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Nightly is running at http://localhost:${PORT}`));
