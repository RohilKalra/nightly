// Serves the built app, stores stays in data/stays.json, and looks hotels up in OpenStreetMap.
import http from 'node:http';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDate, validTz } from './lib/dates.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT) || 4321;
const DATA = process.env.NIGHTLY_DATA || join(ROOT, 'data', 'stays.json');
const UA = 'hotel-stay-tracker/1.0 (personal, runs locally)';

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

const str = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const url = (v) => { try { const u = new URL(v); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; } };
const time = (v, d) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d);
function cleanStay(id, b) {
  const lat = Number(b.lat), lon = Number(b.lon), price = Number(b.price);
  if (!str(b.name)) throw new Error('Add a hotel name.');
  if (!isDate(b.checkIn) || !isDate(b.checkOut) || b.checkOut <= b.checkIn) throw new Error('Check-out has to be after check-in.');
  if (Date.parse(b.checkOut) - Date.parse(b.checkIn) > 366 * 864e5) throw new Error('A stay can be at most a year long.');
  if (b.lat == null || b.lon == null || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) throw new Error('This stay has no location.');
  return {
    id, name: str(b.name), address: str(b.address), city: str(b.city), country: str(b.country), countryCode: str(b.countryCode, 2),
    lat, lon, tz: validTz(b.tz) ? b.tz : 'UTC', phone: str(b.phone, 60), website: url(b.website), brand: str(b.brand, 80), stars: str(b.stars, 4), osm: str(b.osm, 20),
    checkIn: b.checkIn, checkOut: b.checkOut, inTime: time(b.inTime, '15:00'), outTime: time(b.outTime, '11:00'), typicalTimes: Boolean(b.typicalTimes),
    conf: str(b.conf, 60), room: str(b.room, 120), price: price > 0 ? price : null, currency: /^[A-Z]{3}$/.test(b.currency) ? b.currency : 'USD',
    cancelBy: isDate(b.cancelBy) ? b.cancelBy : '', notes: str(b.notes, 4000), sample: Boolean(b.sample),
  };
}

// ---------- lookups
const cache = new Map();
async function getJSON(u) {
  if (cache.has(u)) return cache.get(u);
  const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`${new URL(u).host} answered ${r.status}`);
  const j = await r.json();
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  cache.set(u, j);
  return j;
}
const TAGS = ['tourism:hotel', 'tourism:motel', 'tourism:hostel', 'tourism:guest_house', 'tourism:apartment', 'tourism:chalet', 'leisure:resort'];
const photon = (q, tags) => getJSON(`https://photon.komoot.io/api/?${new URLSearchParams([['q', q], ['limit', '8'], ['lang', 'en'], ...tags.map((t) => ['osm_tag', t])])}`);
function place(f) {
  const p = f.properties, [lon, lat] = f.geometry.coordinates;
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const city = p.city || p.town || p.village || (p.type === 'city' ? p.name : '') || p.county || p.state || '';
  return {
    name: p.name || street, city, country: p.country || '', countryCode: (p.countrycode || '').toLowerCase(), lat, lon, osm: `${p.osm_type}${p.osm_id}`,
    address: [...new Set([street, p.district, city, p.state, p.postcode, p.country].filter(Boolean))].join(', '),
  };
}
async function search(q) {
  let hotels = (await photon(q, TAGS)).features.map(place).filter((h) => h.name);
  let kind = 'hotel';
  if (!hotels.length) { hotels = (await photon(q, [])).features.map(place).filter((h) => h.name); kind = 'place'; }
  const seen = new Set();
  return { kind, results: hotels.filter((h) => { const k = `${h.name}|${h.city}`; return !seen.has(k) && seen.add(k); }).slice(0, 6) };
}

const CHAINS = ['Four Seasons', 'Ritz-Carlton', 'Mandarin Oriental', 'Park Hyatt', 'Grand Hyatt', 'Andaz', 'Hyatt', 'Hilton', 'DoubleTree', 'Hampton', 'Conrad', 'Waldorf Astoria', 'Marriott', 'Sheraton', 'Westin', 'Courtyard', 'Moxy', 'Holiday Inn', 'InterContinental', 'Kimpton', 'Novotel', 'Sofitel', 'ibis', 'Mercure', 'citizenM', 'Hoxton', 'Ace Hotel', 'Aman', 'Best Western', 'Radisson', 'Premier Inn', 'Motel 6'];
let lastNominatim = 0, queue = Promise.resolve();
function details(osm) {
  // Nominatim's usage policy allows at most one request a second.
  const job = queue.then(async () => {
    const u = `https://nominatim.openstreetmap.org/lookup?osm_ids=${osm}&format=jsonv2&extratags=1&accept-language=en`;
    if (!cache.has(u)) {
      await new Promise((r) => setTimeout(r, Math.max(0, lastNominatim + 1100 - Date.now())));
      lastNominatim = Date.now();
    }
    return (await getJSON(u))[0]?.extratags || {};
  });
  queue = job.catch(() => {});
  return job;
}
async function hotel({ osm, lat, lon, name }) {
  const [tags, zone] = await Promise.all([
    /^[NWR]\d+$/.test(osm) ? details(osm).catch(() => ({})) : {},
    getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${Number(lat).toFixed(2)}&longitude=${Number(lon).toFixed(2)}&timezone=auto&forecast_days=1`).catch(() => ({})),
  ]);
  const clock = (v) => { const m = /(\d{1,2}):(\d\d)/.exec(v || ''); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null; };
  const inTime = clock(tags.check_in), outTime = clock(tags.check_out);
  return {
    phone: (tags.phone || tags['contact:phone'] || '').split(';')[0], website: url(tags.website || tags['contact:website'] || ''), stars: tags.stars || '',
    brand: CHAINS.find((c) => name.toLowerCase().includes(c.toLowerCase())) || tags.brand || '',
    tz: validTz(zone.timezone) ? zone.timezone : '', inTime: inTime || '15:00', outTime: outTime || '11:00', typicalTimes: !(inTime && outTime),
  };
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
