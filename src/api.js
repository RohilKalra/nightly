async function call(path, opts) {
  let r;
  try { r = await fetch(path, opts); }
  catch (e) { if (e.name === 'AbortError') throw e; throw new Error("Nightly's server isn't running. Start it with npm start."); }
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j;
}
export const api = {
  list: () => call('/api/stays'),
  put: (s) => call(`/api/stays/${s.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(s) }),
  del: (id) => call(`/api/stays/${id}`, { method: 'DELETE' }),
  search: (q, signal) => call(`/api/search?q=${encodeURIComponent(q)}`, { signal }),
  hotel: (h) => call(`/api/hotel?${new URLSearchParams({ osm: h.osm || '', lat: h.lat, lon: h.lon, name: h.name })}`),
};
