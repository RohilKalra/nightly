import { useEffect, useState } from 'react';
import { Windows } from './bits.jsx';
import { download } from './main.jsx';
import { fmtDate, fmtTime, localToday, nightsBetween } from '../lib/dates.js';
import { headline, nights, nightsDone, shareText, status, toICS, tzOf } from '../lib/stays.js';

const SKY = [[0, '☀️', 'Clear'], [2, '🌤️', 'Partly cloudy'], [3, '☁️', 'Cloudy'], [48, '🌫️', 'Fog'], [57, '🌦️', 'Drizzle'], [67, '🌧️', 'Rain'], [77, '🌨️', 'Snow'], [82, '🌧️', 'Showers'], [86, '🌨️', 'Snow showers'], [99, '⛈️', 'Thunderstorm']];
const FAHRENHEIT = /-(US|LR|BS|BZ|KY|PW)$/.test(navigator.language);

function useWeather(s) {
  const [days, setDays] = useState([]);
  useEffect(() => {
    const today = localToday();
    if (s.checkOut < today || nightsBetween(today, s.checkIn) > 15) return;
    const ctl = new AbortController();
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${s.lat.toFixed(2)}&longitude=${s.lon.toFixed(2)}&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto&forecast_days=16${FAHRENHEIT ? '&temperature_unit=fahrenheit' : ''}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(({ daily: d }) => setDays(d.time.map((date, i) => ({ date, hi: d.temperature_2m_max[i], lo: d.temperature_2m_min[i], sky: SKY.find(([c]) => d.weather_code[i] <= c) }))
        .filter((x) => x.date >= s.checkIn && x.date <= s.checkOut && x.hi != null && x.sky).slice(0, 7)))
      .catch(() => {});
    return () => ctl.abort();
  }, [s.lat, s.lon, s.checkIn, s.checkOut]);
  return days;
}

export default function Detail({ stay: s, now, onBack, onEdit, onDelete, onSave, say }) {
  const st = status(s, now), days = useWeather(s), today = localToday();
  const [conf, setConf] = useState('');
  const day = (d) => fmtDate(d, { weekday: 'short', month: 'short', day: 'numeric' });
  const copy = (text, what) => navigator.clipboard.writeText(text).then(() => say(`${what} copied.`), () => say('Your browser blocked copying.'));
  const localTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', weekday: 'short', timeZone: tzOf(s) }).format(now);
  const left = nights(s) - nightsDone(s, now);
  const steps = [
    s.cancelBy && { when: day(s.cancelBy), what: 'Free cancellation ends', done: today > s.cancelBy, soon: st === 'upcoming' && today <= s.cancelBy && nightsBetween(today, s.cancelBy) <= 3 },
    { when: day(s.checkIn), what: `Check in from ${fmtTime(s.inTime)}`, done: st !== 'upcoming' },
    { when: `${nights(s)} night${nights(s) > 1 ? 's' : ''}`, what: st === 'current' ? (left ? `${left} still to go` : 'Last morning') : s.room || 'In the room', done: st === 'past', here: st === 'current' },
    { when: day(s.checkOut), what: `Check out by ${fmtTime(s.outTime)}`, done: st === 'past' },
  ].filter(Boolean);
  return (
    <article className="detail">
      <button className="link back" onClick={onBack}>All stays</button>
      <div className={`hero ${st}`}>
        <span className="hero-when">{headline(s, now)}</span>
        <h2>{s.name}</h2>
        <span>{s.address}</span>
        <Windows stay={s} now={now} big />
      </div>
      <div className="quick">
        <a className="btn" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${s.name}, ${s.address}`)}`}>Directions</a>
        {s.phone && <a className="btn quiet" href={`tel:${s.phone.replace(/[^+\d]/g, '')}`}>Call</a>}
        {s.website && <a className="btn quiet" target="_blank" rel="noreferrer" href={s.website}>Website</a>}
      </div>

      {s.conf ? <button className="conf" onClick={() => copy(s.conf, 'Confirmation number')}><span>Confirmation number</span><b>{s.conf}</b><em>Copy</em></button>
        : st !== 'past' && <form className="conf-add" onSubmit={(e) => { e.preventDefault(); if (conf.trim()) onSave({ ...s, conf }).then(() => say('Saved.'), (x) => say(x.message)); }}>
            <label htmlFor="conf">Confirmation number</label><div><input id="conf" value={conf} onChange={(e) => setConf(e.target.value)} autoComplete="off" /><button className="btn quiet">Save</button></div></form>}

      <ol className="steps">{steps.map((x) => <li key={x.what} className={x.done ? 'done' : x.here ? 'here' : x.soon ? 'soon' : ''}><b>{x.when}</b><span>{x.what}{x.soon && ', coming up soon'}</span></li>)}</ol>
      {s.typicalTimes && st !== 'past' && <p className="note">3 PM and 11 AM are typical hotel times. This hotel’s weren’t listed, so check your booking.</p>}

      {days.length > 0 && <section><h3>Weather during your stay</h3><div className="weather">{days.map((d) => (
        <div key={d.date}><span>{fmtDate(d.date, { weekday: 'short', day: 'numeric' })}</span><i role="img" aria-label={d.sky[2]} title={d.sky[2]}>{d.sky[1]}</i><b>{Math.round(d.hi)}°</b><span>{Math.round(d.lo)}°</span></div>))}</div></section>}

      <dl>
        <div><dt>Local time</dt><dd>{localTime}</dd></div>
        {s.room && <div><dt>Room</dt><dd>{s.room}</dd></div>}
        {s.price > 0 && <div><dt>Total</dt><dd>{money(s.price, s.currency)} <small>{money(s.price / nights(s), s.currency)} a night</small></dd></div>}
        {s.phone && <div><dt>Phone</dt><dd>{s.phone}</dd></div>}
        {s.stars && <div><dt>Rating</dt><dd>{s.stars} star</dd></div>}
        {s.notes && <div><dt>Notes</dt><dd className="pre">{s.notes}</dd></div>}
      </dl>
      <div className="foot">
        <button className="link" onClick={onEdit}>Edit</button>
        <button className="link" onClick={() => copy(shareText(s), 'Stay details')}>Copy to share</button>
        <button className="link" onClick={() => download('stay.ics', toICS([s]))}>Add to calendar</button>
        <button className="link danger" onClick={onDelete}>Delete</button>
      </div>
    </article>
  );
}
export function money(n, currency) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD', maximumFractionDigits: 0 }).format(n);
}
