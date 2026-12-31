import { addDays, isDate, localToday, nightsBetween, toMs } from './dates.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const DOW = '(?:(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:day)?\\.?,?\\s+)?';
const D = '(\\d{1,2})(?:st|nd|rd|th)?';
const YR = "(?:,?\\s*(20\\d\\d))?";
const TO = '\\s*(?:-|–|—|to|until|till|through|thru)\\s*';

const month = (s) => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;
const make = (y, m, d) => {
  const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isDate(s) ? s : null;
};
/** With no year given: the next occurrence, unless it was within the last 30 days. */
function guessYear(m, d, today) {
  const y = Number(today.slice(0, 4));
  for (const yr of [y - 1, y, y + 1, y + 2]) {
    const s = make(yr, m, d);
    if (s && nightsBetween(today, s) >= -30) return yr;
  }
  return y;
}
function range(m1, d1, y1, m2, d2, y2, today) {
  let ya = Number(y1 || y2 || guessYear(m1, d1, today));
  if (!y1 && y2 && (m1 > m2 || (m1 === m2 && d1 > d2))) ya -= 1;
  let yb = Number(y2 || ya);
  if (!y2 && (m2 < m1 || (m2 === m1 && d2 <= d1))) yb += 1;
  const a = make(ya, m1, d1), b = make(yb, m2, d2);
  return a && b ? [a, b] : null;
}

/** Pull stay dates out of free text. Returns the leftover text as the hotel name. */
export function parseQuery(text, today = localToday()) {
  const t = text.replace(/\s+/g, ' ').trim();
  const n = t.match(/\b(?:for\s+)?(\d{1,3})\s*(?:nights?|nts?)\b/i);
  const nights = n && Number(n[1]) > 0 ? Number(n[1]) : null;
  const rules = [
    // 2027-03-03 to 2027-03-06
    [`\\b(20\\d\\d-\\d\\d-\\d\\d)(?:${TO}|\\s+)(20\\d\\d-\\d\\d-\\d\\d)\\b`, (m) => isDate(m[1]) && isDate(m[2]) && [m[1], m[2]]],
    // Mar 30 - Apr 2
    [`\\b${DOW}${MON}\\s*${D}${YR}${TO}${DOW}${MON}\\s*${D}${YR}\\b`, (m) => range(month(m[1]), +m[2], m[3], month(m[4]), +m[5], m[6], today)],
    // Mar 3-6
    [`\\b${DOW}${MON}\\s*${D}${TO}${D}${YR}\\b`, (m) => +m[3] > +m[2] && range(month(m[1]), +m[2], m[4], month(m[1]), +m[3], m[4], today)],
    // 30 Mar - 2 Apr
    [`\\b${DOW}${D}\\s*${MON}${YR}${TO}${DOW}${D}\\s*${MON}${YR}(?!\\w)`, (m) => range(month(m[2]), +m[1], m[3], month(m[5]), +m[4], m[6], today)],
    // 3-6 Mar
    [`\\b${D}${TO}${D}\\s*${MON}${YR}(?!\\w)`, (m) => +m[2] > +m[1] && range(month(m[3]), +m[1], m[4], month(m[3]), +m[2], m[4], today)],
    // 3/3-3/6 (month first)
    [`\\b(\\d{1,2})/(\\d{1,2})(?:/(20\\d\\d))?${TO}(\\d{1,2})/(\\d{1,2})(?:/(20\\d\\d))?\\b`, (m) => range(+m[1], +m[2], m[3], +m[4], +m[5], m[6], today)],
    // single dates
    [`\\b(20\\d\\d-\\d\\d-\\d\\d)\\b`, (m) => isDate(m[1]) && [m[1]]],
    [`\\b${DOW}${MON}\\s*${D}${YR}\\b`, (m) => single(month(m[1]), +m[2], m[3], today)],
    [`\\b${DOW}${D}\\s*${MON}${YR}(?!\\w)`, (m) => single(month(m[2]), +m[1], m[3], today)],
    ['\\b(tonight|today|tomorrow)\\b', (m) => [addDays(today, m[1].toLowerCase() === 'tomorrow' ? 1 : 0)]],
    [`\\b(?:next|this|on)\\s+(${DAYS.join('|')})\\b`, (m) => {
      const diff = (DAYS.indexOf(m[1].toLowerCase()) - new Date(toMs(today)).getUTCDay() + 7) % 7 || 7;
      return [addDays(today, diff)];
    }],
  ];
  let dates = null, rest = t;
  for (const [src, fn] of rules) {
    const m = t.match(new RegExp(src, 'i'));
    const hit = m && fn(m);
    if (hit) { dates = hit; rest = t.replace(m[0], ' '); break; }
  }
  if (n && dates) rest = rest.replace(n[0], ' ');
  rest = rest.replace(/\s+/g, ' ').replace(/(?:[\s,;@]|\b(?:from|on|for|at)\b)+$/i, '').replace(/^[\s,;]+/, '').replace(/\s+,/g, ',').trim();
  const checkIn = dates?.[0] ?? null;
  let checkOut = dates?.[1] ?? null;
  if (checkIn && !checkOut && nights) checkOut = addDays(checkIn, nights);
  if (checkIn && checkOut && checkOut <= checkIn) checkOut = null;
  return { name: rest, checkIn, checkOut };
}
function single(m, d, y, today) {
  const s = make(y || guessYear(m, d, today), m, d);
  return s && [s];
}

function firstDate(s, today) {
  const num = s.match(/\b(\d{1,2})[/.](\d{1,2})[/.](20\d\d)\b/);
  const q = parseQuery(s, today);
  if (num && (!q.checkIn || s.indexOf(num[0]) < 12)) {
    const [a, b] = [+num[1], +num[2]];
    return a > 12 ? make(num[3], b, a) : make(num[3], a, b);
  }
  return q.checkIn;
}
function firstTime(s) {
  const m = s.match(/\b(\d{1,2})(?::(\d\d))?\s*([ap])\.?m\b/i) || s.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (!m) return null;
  let h = +m[1];
  if (m[3]) { if (h > 12) return null; h = (h % 12) + (/p/i.test(m[3]) ? 12 : 0); }
  return `${String(h).padStart(2, '0')}:${m[2] || '00'}`;
}
const CUR = { $: 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY', '₹': 'INR' };

/** Best-effort read of a pasted confirmation email. Runs in the browser; the text goes nowhere. */
export function parseEmail(raw, today = localToday()) {
  const text = raw.replace(/\r/g, '').replace(/[ \t\u00a0]+/g, ' ');
  const out = {};
  // The date/time following a label, stopping before the other label begins.
  const near = (label, other) => {
    let date = null, time = null;
    for (const m of text.matchAll(new RegExp(label, 'gi'))) {
      let chunk = text.slice(m.index + m[0].length, m.index + m[0].length + 110);
      const cut = chunk.search(new RegExp(other, 'i'));
      if (cut >= 0) chunk = chunk.slice(0, cut);
      chunk = chunk.replace(/\n/g, ' ');
      date ||= firstDate(chunk, today);
      time ||= firstTime(chunk);
    }
    return [date, time];
  };
  const IN = '\\b(?:check(?:ing)?[- ]?in|arriv(?:al|ing|e))\\b', OUT = '\\b(?:check(?:ing)?[- ]?out|depart(?:ure|ing)?)\\b';
  [out.checkIn, out.inTime] = near(IN, OUT);
  [out.checkOut, out.outTime] = near(OUT, IN);
  if (!out.checkIn || !out.checkOut) {
    const q = parseQuery(text, today);
    if (q.checkIn && q.checkOut) { out.checkIn = q.checkIn; out.checkOut = q.checkOut; }
  }
  for (const m of text.matchAll(/\b(?:confirmation|booking|reservation|itinerary)(?: (?:number|no\.?|code|id|reference|ref\.?))?\s*(?:[:#]|is)*\s*#?\s*([A-Z0-9][A-Z0-9-]{4,})\b/gi)) {
    if (/\d/.test(m[1]) && !/^20\d\d-/.test(m[1])) { out.conf = m[1]; break; }
  }
  const price = text.match(/\b(?:grand total|total|amount)\b[^\d$€£¥₹]{0,40}?(?:([A-Z]{3}) ?)?([$€£¥₹])? ?(\d[\d,]*(?:\.\d\d)?)(?: ?([A-Z]{3})\b)?/i);
  if (price && (price[1] || price[2] || price[4])) {
    out.price = Number(price[3].replace(/,/g, ''));
    const code = [price[1], price[4]].find((c) => c && /^[A-Z]{3}$/.test(c));
    out.currency = code || CUR[price[2]] || 'USD';
  }
  const room = text.match(/\broom(?: type)?\s*:\s*([^\n]{3,60})/i);
  if (room) out.room = room[1].trim();
  const cancel = text.match(/\bcancel[^\n]{0,60}?\b(?:before|until|by|prior to)\b([^\n]{0,50})/i);
  if (cancel) out.cancelBy = firstDate(cancel[1], today);

  const clean = (s) => s.replace(/^the\s+(?=\S+ \S+)/i, '').replace(/[\s,.!*]+$/, '').trim();
  const phrase =
    text.match(/^\s*(?:hotel|property)(?: name)?\s*:\s*([^\n]{3,80})/im) ||
    text.match(/\b(?:stay|reservation|booking|visit) (?:at|with) ([A-Z][^\n.!]{2,70}?)(?= (?:is|has|on|from|for|starts|in \w+ is)\b|[.!,\n]|$)/) ||
    text.match(/\b(?:welcome to|thank you for (?:choosing|booking)(?: with)?|thanks for (?:choosing|booking)(?: with)?) ([A-Z][^\n.!]{2,70}?)(?=[.!,\n]|$)/i);
  const line = text.split('\n').map((l) => l.trim()).find(
    (l) => l.length > 5 && l.length < 70 && !/[:?@]/.test(l) && !/\b(your|confirmation|policy|thank)\b/i.test(l) &&
      /\b(hotel|inn|resort|suites?|hyatt|marriott|hilton|sheraton|westin|hostel|lodge|ryokan|motel|sofitel|novotel|ibis)\b/i.test(l),
  );
  const name = phrase?.[1] || line;
  if (name) out.name = clean(name);
  if (out.checkOut && out.checkIn && out.checkOut <= out.checkIn) out.checkOut = null;
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v != null && v !== ''));
}
