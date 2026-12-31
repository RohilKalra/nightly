import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery, parseEmail } from '../lib/parse.js';
import { zoned } from '../lib/dates.js';
import { trips, yearStats, toICS, nightsDone, status } from '../lib/stays.js';

const T = '2026-12-30';
const cases = [
  ['Ace Hotel Brooklyn, Mar 3-6', 'Ace Hotel Brooklyn', '2027-03-03', '2027-03-06'],
  ['Motel 6 Mar 3–6', 'Motel 6', '2027-03-03', '2027-03-06'],
  ['Park Hyatt Tokyo Mar 30 to Apr 2 2027', 'Park Hyatt Tokyo', '2027-03-30', '2027-04-02'],
  ['Hotel 1000 3-6 March', 'Hotel 1000', '2027-03-03', '2027-03-06'],
  ['The Hoxton Dec 30 - Jan 2', 'The Hoxton', '2026-12-30', '2027-01-02'],
  ['The Hoxton Dec 20-23', 'The Hoxton', '2026-12-20', '2026-12-23'],
  ['The Hoxton Dec 30 - Jan 2 2025', 'The Hoxton', '2024-12-30', '2025-01-02'],
  ['May Fair Hotel London May 4 for 2 nights', 'May Fair Hotel London', '2027-05-04', '2027-05-06'],
  ['Ritz Paris tomorrow 3 nights', 'Ritz Paris', '2026-12-31', '2027-01-03'],
  ['Ritz Paris 2027-02-01 to 2027-02-04', 'Ritz Paris', '2027-02-01', '2027-02-04'],
  ['Ritz Paris 2/1-2/4', 'Ritz Paris', '2027-02-01', '2027-02-04'],
  ['Ritz Paris', 'Ritz Paris', null, null],
  ['Ritz Paris Feb 1', 'Ritz Paris', '2027-02-01', null],
  ['citizenM Feb 30-31', 'citizenM Feb 30-31', null, null],
  ['25hours Hotel Berlin next friday 2 nights', '25hours Hotel Berlin', '2027-01-01', '2027-01-03'],
];
for (const [q, name, checkIn, checkOut] of cases)
  test(`query: ${q}`, () => assert.deepEqual(parseQuery(q, T), { name, checkIn, checkOut }));

test('email: labelled', () => {
  assert.deepEqual(parseEmail(`Hi Sam,
Your reservation at The Hoxton Williamsburg is confirmed!
Confirmation number: HX-88213
Check-in: Thu, Mar 4, 2027 after 3:00 PM
Check-out: Sun, Mar 7, 2027 by 12:00 PM
Room type: Cosy Queen
Free cancellation until Mar 2, 2027.
Total: $812.40`, T), {
    checkIn: '2027-03-04', inTime: '15:00', checkOut: '2027-03-07', outTime: '12:00', conf: 'HX-88213',
    price: 812.4, currency: 'USD', room: 'Cosy Queen', cancelBy: '2027-03-02', name: 'Hoxton Williamsburg',
  });
});
test('email: stacked lines, day-first, euros', () => {
  const r = parseEmail(`Booking number 4821.\nBooking reference: 482199731\nHotel Pulitzer Amsterdam\nArrival\n14 May 2027\n15:00\nDeparture\n17 May 2027\n11:00\nTotal price EUR 1,240.00`, T);
  assert.equal(r.name, 'Hotel Pulitzer Amsterdam');
  assert.equal(r.checkIn, '2027-05-14'); assert.equal(r.checkOut, '2027-05-17');
  assert.equal(r.conf, '482199731'); assert.equal(r.price, 1240); assert.equal(r.currency, 'EUR'); assert.equal(r.outTime, '11:00');
});
test('zoned handles offsets and DST', () => {
  assert.equal(new Date(zoned('2027-03-03', '15:00', 'Asia/Tokyo')).toISOString(), '2027-03-03T06:00:00.000Z');
  assert.equal(new Date(zoned('2027-03-14', '15:00', 'America/New_York')).toISOString(), '2027-03-14T19:00:00.000Z');
});
const s = (id, checkIn, checkOut, extra = {}) => ({ id, name: id, city: id, country: 'X', lat: 0, lon: 0, tz: 'UTC', inTime: '15:00', outTime: '11:00', checkIn, checkOut, ...extra });
test('trips split, gaps and overlaps', () => {
  const t = trips([s('a', '2027-01-01', '2027-01-04'), s('b', '2027-01-05', '2027-01-07'), s('c', '2027-01-06', '2027-01-08'), s('d', '2027-02-01', '2027-02-02')]);
  assert.equal(t.length, 2);
  assert.deepEqual(t[0].links.map((l) => l.gap), [1, -1]);
});
test('year stats split New Year and do not double count overlaps', () => {
  const list = [s('a', '2026-12-30', '2027-01-02'), s('b', '2027-01-01', '2027-01-03')];
  assert.equal(yearStats(list, 2026, T).total, 2);
  assert.equal(yearStats(list, 2027, T).total, 2);
  assert.equal(yearStats(list, 'all', '2026-12-31').slept, 1);
});
test('progress and status', () => {
  const a = s('a', '2027-01-01', '2027-01-04');
  assert.equal(nightsDone(a, Date.parse('2027-01-02T09:00Z')), 1);
  assert.equal(nightsDone(a, Date.parse('2027-01-02T01:00Z')), 0);
  assert.equal(status(a, Date.parse('2027-01-04T10:59Z')), 'current');
  assert.equal(status(a, Date.parse('2027-01-04T11:01Z')), 'past');
});
test('ics escapes and folds', () => {
  const ics = toICS([s('a', '2027-01-01', '2027-01-04', { address: '1 Main St, Town; ' + 'é'.repeat(80) })]);
  assert.match(ics, /LOCATION:1 Main St\\, Town\\;/);
  assert.ok(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75));
});
