// Stay validation and hotel lookups, shared by the local server and the hosted browser-only build.
import { isDate, validTz } from './dates.js';

// Browsers identify themselves by Referer and may not set User-Agent; Node should say what it is.
const headers = typeof window === 'undefined' ? { 'User-Agent': 'hotel-stay-tracker/1.0 (personal, runs locally)' } : {};

export const str = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const url = (v) => { try { const u = new URL(v); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; } };
const time = (v, d) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d);
export function cleanStay(id, b) {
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
  const r = await fetch(u, { headers, signal: AbortSignal.timeout(9000) });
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
export async function search(q) {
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
export async function hotel({ osm, lat, lon, name }) {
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
