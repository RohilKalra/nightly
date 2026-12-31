import { addDays, nightsBetween, zoned, validTz, fmtTime, fmtRange } from './dates.js';

export const nights = (s) => nightsBetween(s.checkIn, s.checkOut);
export const tzOf = (s) => (validTz(s.tz) ? s.tz : Intl.DateTimeFormat().resolvedOptions().timeZone);
export const startMs = (s) => zoned(s.checkIn, s.inTime || '15:00', tzOf(s));
export const endMs = (s) => zoned(s.checkOut, s.outTime || '11:00', tzOf(s));
export const status = (s, now) => (now < startMs(s) ? 'upcoming' : now < endMs(s) ? 'current' : 'past');
export const byDate = (a, b) => a.checkIn.localeCompare(b.checkIn) || a.checkOut.localeCompare(b.checkOut);

export function span(ms) {
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h${min % 60 ? ` ${min % 60}m` : ''}`;
  const d = Math.floor(h / 24);
  return d < 3 && h % 24 ? `${d}d ${h % 24}h` : `${d} days`;
}
export function headline(s, now) {
  const st = status(s, now);
  if (st === 'upcoming') return `Check-in opens in ${span(startMs(s) - now)}`;
  if (st === 'current') return `Check out in ${span(endMs(s) - now)}`;
  return `Checked out ${span(now - endMs(s))} ago`;
}
/** How many of the stay's nights are behind us (counted from 6 AM at the hotel, so 1 AM is still tonight). */
export function nightsDone(s, now) {
  let n = 0;
  for (let i = 1; i <= nights(s); i++) if (now >= zoned(addDays(s.checkIn, i), '06:00', tzOf(s))) n++;
  return n;
}

const MAX_GAP = 3;
/** Stays no more than 3 nights apart belong to one trip. */
export function trips(stays) {
  const out = [];
  for (const s of [...stays].sort(byDate)) {
    const last = out.at(-1);
    if (last && nightsBetween(last.end, s.checkIn) <= MAX_GAP) {
      last.stays.push(s);
      if (s.checkOut > last.end) last.end = s.checkOut;
    } else out.push({ start: s.checkIn, end: s.checkOut, stays: [s] });
  }
  for (const t of out) {
    const uniq = (k) => [...new Set(t.stays.map((s) => s[k]).filter(Boolean))];
    const cities = uniq('city'), countries = uniq('country');
    t.id = t.stays[0].id;
    t.name = cities.length === 1 ? cities[0] : cities.length === 2 ? cities.join(' and ')
      : countries.length ? countries.slice(0, 3).join(', ') : t.stays[0].name;
    t.links = t.stays.slice(1).map((s, i) => {
      // Compare with the latest checkout so far, so nested stays don't look like gaps.
      const prev = t.stays.slice(0, i + 1).reduce((a, b) => (b.checkOut >= a.checkOut ? b : a));
      const gap = nightsBetween(prev.checkOut, s.checkIn);
      return { gap, km: distance(t.stays[i], s), from: prev.checkOut, to: s.checkIn };
    });
  }
  return out;
}

export function distance(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Night-by-night stats. A night belongs to the date it starts on, so New Year stays split correctly. */
export function yearStats(stays, year, today) {
  const cells = new Map();
  for (const s of [...stays].sort(byDate)) {
    for (let i = 0; i < nights(s); i++) {
      const d = addDays(s.checkIn, i);
      if (year !== 'all' && !d.startsWith(String(year))) continue;
      if (!cells.has(d)) cells.set(d, []);
      cells.get(d).push(s);
    }
  }
  const tally = (key) => {
    const m = new Map();
    for (const list of cells.values()) for (const k of new Set(list.map(key).filter(Boolean))) m.set(k, (m.get(k) || 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };
  const used = [...new Set([...cells.values()].flat())];
  const spend = {};
  for (const s of used) if (s.price > 0 && (year === 'all' || s.checkIn.startsWith(String(year)))) spend[s.currency || 'USD'] = (spend[s.currency || 'USD'] || 0) + s.price;
  return {
    cells,
    total: cells.size,
    slept: [...cells.keys()].filter((d) => d < today).length,
    hotels: new Set(used.map((s) => s.osm || s.name)).size,
    cities: tally((s) => s.city),
    countries: tally((s) => s.country),
    brands: tally((s) => s.brand),
    longest: used.reduce((a, s) => (!a || nights(s) > nights(a) ? s : a), null),
    spend: Object.entries(spend).sort((a, b) => b[1] - a[1]),
  };
}

const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
const fold = (l) => {
  // RFC 5545: lines are at most 75 octets.
  const out = []; let cur = '', size = 0;
  for (const ch of l) {
    const b = new TextEncoder().encode(ch).length;
    if (size + b > 73) { out.push(cur); cur = ''; size = 0; }
    cur += ch; size += b;
  }
  return [...out, cur].join('\r\n ');
};
export function toICS(stays, now = Date.now()) {
  const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nightly//EN'];
  for (const s of stays) {
    lines.push('BEGIN:VEVENT', `UID:${s.id}@nightly.local`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(startMs(s))}`, `DTEND:${stamp(endMs(s))}`,
      `SUMMARY:${esc(s.name)}`, `LOCATION:${esc(s.address || '')}`,
      `DESCRIPTION:${esc([s.conf && `Confirmation: ${s.conf}`, s.room, s.phone].filter(Boolean).join('\n'))}`, 'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
export function shareText(s) {
  return [s.name, s.address, `${fmtRange(s.checkIn, s.checkOut, true)}, ${nights(s)} night${nights(s) > 1 ? 's' : ''}`,
    `Check-in ${fmtTime(s.inTime)}, check-out ${fmtTime(s.outTime)}`, s.phone].filter(Boolean).join('\n');
}
