import { useState } from 'react';
import { money } from './Detail.jsx';
import { fmtDate, localToday } from '../lib/dates.js';
import { nights, yearStats } from '../lib/stays.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const plural = (n, w, p = w + 's') => `${n === 1 ? w : p}`;

export default function Year({ stays, onOpen }) {
  const today = localToday(), thisYear = Number(today.slice(0, 4));
  const years = [...new Set([thisYear, ...stays.flatMap((s) => [Number(s.checkIn.slice(0, 4)), Number(s.checkOut.slice(0, 4))])])].sort();
  const [year, setYear] = useState(thisYear);
  const [tip, setTip] = useState(null);
  const y = yearStats(stays, year, today);
  const booked = y.total - y.slept;
  return (
    <div className="year">
      <div className="years" role="group" aria-label="Year">{[...years, 'all'].map((v) => <button key={v} aria-pressed={v === year} onClick={() => { setYear(v); setTip(null); }}>{v === 'all' ? 'All time' : v}</button>)}</div>
      <p className="big">{y.slept || booked}<span> {plural(y.slept || booked, 'night')} {!y.slept && booked ? 'booked' : 'in hotels'}{year === 'all' ? '' : ` in ${year}`}{y.slept > 0 && booked > 0 && `, ${booked} more booked`}</span></p>

      {year !== 'all' && (
        <figure onMouseLeave={() => setTip(null)}>
          <div className="building">
            <div className="sign">{year}</div>
            {MONTHS.map((m, mi) => (
              <div className="floor" key={m}><span>{m}</span>
                {Array.from({ length: new Date(year, mi + 1, 0).getDate() }, (_, i) => {
                  const d = `${year}-${String(mi + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`, list = y.cells.get(d);
                  if (!list) return <i key={d} />;
                  const s = list.at(-1), show = () => setTip({ d, list });
                  return <button key={d} className={d < today ? 'lit' : d === today ? 'tonight' : 'booked'} aria-label={`${fmtDate(d)}, ${list.map((x) => x.name).join(' and ')}`} onMouseEnter={show} onFocus={show} onClick={() => onOpen(s.id)} />;
                })}
              </div>
            ))}
            <div className="street"><b /></div>
          </div>
          <figcaption>{tip ? <><b>{fmtDate(tip.d, { weekday: 'short', month: 'long', day: 'numeric' })}</b> {tip.list.map((x) => x.name).join(' and ')}</>
            : <><span className="key lit" /> slept <span className="key booked" /> booked. Each floor is a month, each window a night.</>}</figcaption>
        </figure>
      )}

      {y.total === 0 ? <p className="note">No hotel nights {year === 'all' ? 'yet' : `in ${year}`}.</p> : <>
        <div className="tiles">
          <div><b>{y.hotels}</b>{plural(y.hotels, 'hotel')}</div>
          <div><b>{y.cities.length}</b>{plural(y.cities.length, 'city', 'cities')}</div>
          <div><b>{y.countries.length}</b>{plural(y.countries.length, 'country', 'countries')}</div>
          {y.longest && <div><b>{nights(y.longest)}</b>{plural(nights(y.longest), 'night')}, longest stay</div>}
        </div>
        <Bars title="Nights by city" rows={y.cities} />
        <Bars title="Nights by chain" rows={y.brands} />
        {y.spend.length > 0 && <section><h3>Spent on hotels</h3><p className="spend">{y.spend.map(([c, n]) => <b key={c}>{money(n, c)}</b>)}</p><p className="note">Counts stays with a price, in the year they start.</p></section>}
      </>}
    </div>
  );
}
function Bars({ title, rows }) {
  if (!rows.length) return null;
  const max = rows[0][1], top = rows.slice(0, 6);
  return <section><h3>{title}</h3><ul className="bars">{top.map(([k, n]) => <li key={k}><span>{k}</span><div><i style={{ width: `${(n / max) * 100}%` }} /></div><b>{n}</b></li>)}</ul>
    {rows.length > 6 && <p className="note">and {rows.length - 6} more</p>}</section>;
}
