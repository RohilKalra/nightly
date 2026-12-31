import { cleanStay, hotel, search } from '../lib/lookup.js';

async function call(path, opts) {
  let r;
  try { r = await fetch(path, opts); }
  catch (e) { if (e.name === 'AbortError') throw e; throw new Error("Nightly's server isn't running. Start it with npm start."); }
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j;
}
const local = {
  list: () => call('/api/stays'),
  put: (s) => call(`/api/stays/${s.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(s) }),
  del: (id) => call(`/api/stays/${id}`, { method: 'DELETE' }),
  search: (q, signal) => call(`/api/search?q=${encodeURIComponent(q)}`, { signal }),
  hotel: (h) => call(`/api/hotel?${new URLSearchParams({ osm: h.osm || '', lat: h.lat, lon: h.lon, name: h.name })}`),
};

// Hosted build: no server, so stays live in this browser and lookups go straight to the services.
const KEY = 'nightly.stays';
const read = () => JSON.parse(localStorage.getItem(KEY) || '[]');
const write = (l) => {
  try { localStorage.setItem(KEY, JSON.stringify(l)); }
  catch { throw new Error('Your browser blocked saving. Turn off private browsing or free up space.'); }
};
const hosted = {
  list: async () => read(),
  put: async (s) => { const c = cleanStay(s.id, s); write([...read().filter((x) => x.id !== c.id), c]); return c; },
  del: async (id) => write(read().filter((x) => x.id !== id)),
  search: async (q, signal) => {
    let r;
    try { r = await search(q); } catch { r = null; }
    if (signal?.aborted) throw new DOMException('', 'AbortError');
    if (!r) throw new Error('Hotel search is unreachable. Check your connection and try again.');
    return r;
  },
  hotel: (h) => hotel({ osm: h.osm || '', lat: h.lat, lon: h.lon, name: h.name }),
};
export const HOSTED = import.meta.env.MODE === 'pages';
export const api = HOSTED ? hosted : local;
