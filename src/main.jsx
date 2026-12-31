import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/figtree';
import './style.css';
import StayMap from './Map.jsx';
import AddBox from './AddBox.jsx';
import StayForm from './StayForm.jsx';
import Detail from './Detail.jsx';
import Year from './Year.jsx';
import { Windows } from './bits.jsx';
import { api, HOSTED } from './api.js';
import { addDays, fmtDate, fmtRange, localToday } from '../lib/dates.js';
import { byDate, headline, nights, status, toICS, trips } from '../lib/stays.js';
import samples from '../lib/samples.json';

export function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function App() {
  const [stays, setStays] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [view, setView] = useState('stays');
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState(null);
  const [toast, setToast] = useState(null);
  const [loadError, setLoadError] = useState('');
  const panel = useRef();

  const load = () => api.list().then((l) => { setStays(l); setLoadError(''); }, (e) => setLoadError(e.message));
  useEffect(() => { load(); const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 7000); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { panel.current?.scrollTo(0, 0); }, [selected, view, draft]);

  const say = (text, undo) => setToast({ text, undo });
  const open = (id) => { setSelected(id); setDraft(null); setView('stays'); };
  async function save(s) {
    const saved = await api.put(s);
    setStays((l) => [...l.filter((x) => x.id !== s.id), saved]);
    return saved;
  }
  async function remove(s) {
    try {
      await api.del(s.id);
      setStays((l) => l.filter((x) => x.id !== s.id));
      setSelected(null); setDraft(null);
      say(`Deleted ${s.name}.`, () => save(s).then(() => open(s.id)));
    } catch (e) { say(e.message); }
  }
  /** Hotel + dates known: log it straight away. Otherwise ask for what's missing. */
  async function add(hotel, extra = {}) {
    const info = await api.hotel(hotel);
    const s = { ...info, ...hotel, ...extra, id: crypto.randomUUID() };
    if (extra.inTime && extra.outTime) s.typicalTimes = false;
    if (!s.checkIn || !s.checkOut) { setSelected(null); setDraft(s); return; }
    const dup = stays.find((x) => x.checkIn === s.checkIn && x.checkOut === s.checkOut && (x.osm ? x.osm === s.osm : x.name === s.name));
    if (dup) { open(dup.id); say('You already logged this stay.'); return; }
    const saved = await save(s);
    open(saved.id);
    say(`Logged ${saved.name}.`, () => remove(saved));
  }
  async function loadSamples() {
    const today = localToday();
    try {
      for (const { from, nights: n, cancel, ...h } of samples)
        await save({ ...h, id: crypto.randomUUID(), checkIn: addDays(today, from), checkOut: addDays(today, from + n), cancelBy: cancel ? addDays(today, from - cancel) : '', sample: true });
    } catch (e) { say(e.message); }
  }
  async function clearSamples() {
    try {
      for (const s of stays.filter((x) => x.sample)) await api.del(s.id);
      setSelected(null);
    } catch (e) { say(e.message); }
    load();
  }

  const current = stays?.find((s) => s.id === selected);
  const wide = view === 'year' && !draft;
  return (
    <>
      <StayMap stays={stays || []} now={now} selected={selected} onSelect={open} />
      <main className={`panel${wide ? ' wide' : ''}`} ref={panel}>
        <header>
          <button className="logo" onClick={() => { setSelected(null); setDraft(null); setView('stays'); }}>Nightly</button>
          <nav>
            <button aria-current={view === 'stays' ? 'page' : undefined} onClick={() => { setView('stays'); setSelected(null); setDraft(null); }}>Stays</button>
            <button aria-current={view === 'year' ? 'page' : undefined} onClick={() => { setView('year'); setSelected(null); setDraft(null); }}>Year</button>
          </nav>
        </header>
        {loadError ? <div className="empty"><p>{loadError}</p><button className="btn" onClick={load}>Try again</button></div>
          : !stays ? null
          : draft ? <StayForm key={draft.id} stay={draft} isNew={!stays.some((s) => s.id === draft.id)} onCancel={() => setDraft(null)}
              onSave={async (s) => { await save(s); open(s.id); say('Saved.'); }} />
          : view === 'year' ? <Year stays={stays} now={now} onOpen={open} />
          : current ? <Detail key={current.id} stay={current} now={now} onBack={() => setSelected(null)} onEdit={() => setDraft(current)} onDelete={() => remove(current)} onSave={save} say={say} />
          : <>
              <AddBox onAdd={add} />
              {stays.some((s) => s.sample) && <p className="note">Some of these are sample stays. <button className="link" onClick={clearSamples}>Clear the samples</button></p>}
              {stays.length ? <List stays={stays} now={now} onOpen={open} />
                : <div className="empty">
                    <h2>No stays yet</h2>
                    <p>Type a hotel and your dates above. Nightly finds the address, phone number, local time zone and spot on the map.</p>
                    <button className="btn" onClick={loadSamples}>Look around with sample stays</button>
                  </div>}
            </>}
      </main>
      <div className="toast-area" role="status">
        {toast && <div className="toast">{toast.text}{toast.undo && <button className="link" onClick={() => { const u = toast.undo; setToast(null); Promise.resolve(u()).catch((e) => say(e.message)); }}>Undo</button>}</div>}
      </div>
    </>
  );
}

function List({ stays, now, onOpen }) {
  const all = useMemo(() => trips(stays), [stays]);
  const isPast = (t) => t.stays.every((s) => status(s, now) === 'past');
  const ahead = all.filter((t) => !isPast(t)), past = all.filter(isPast).reverse();
  const upcoming = stays.filter((s) => status(s, now) !== 'past').sort(byDate);
  const hero = upcoming.find((s) => status(s, now) === 'current') || upcoming[0];
  return (
    <>
      {hero && (
        <button className={`hero ${status(hero, now)}`} onClick={() => onOpen(hero.id)}>
          <span className="hero-when">{headline(hero, now)}</span>
          <strong>{hero.name}</strong>
          <span>{[hero.city, fmtRange(hero.checkIn, hero.checkOut)].filter(Boolean).join(', ')}</span>
          <Windows stay={hero} now={now} big />
        </button>
      )}
      {ahead.map((t) => <Trip key={t.id} t={t} now={now} onOpen={onOpen} />)}
      {past.length > 0 && <h2 className="section">Past stays</h2>}
      {past.map((t) => <Trip key={t.id} t={t} now={now} onOpen={onOpen} past />)}
      {HOSTED && <p className="note">Your stays are saved only in this browser. Clearing its data erases them.</p>}
      <p className="note"><button className="link" onClick={() => download('nightly.ics', toICS(stays))}>Export all stays to your calendar</button></p>
    </>
  );
}

function Trip({ t, now, onOpen, past }) {
  return (
    <section className={`trip${past ? ' past' : ''}`}>
      <h3>{t.name}<span>{fmtRange(t.start, t.end, true)}</span></h3>
      {t.stays.map((s, i) => {
        const link = t.links[i - 1];
        return (
          <div key={s.id}>
            {link && !past && link.gap > 0 && <p className="warn">No hotel {link.gap === 1 ? `on the night of ${fmtDate(link.from)}` : `for ${link.gap} nights, ${fmtRange(link.from, link.to)}`}</p>}
            {link && !past && link.gap < 0 && <p className="warn">Two hotels booked from {fmtDate(link.to)}</p>}
            <button className="row" onClick={() => onOpen(s.id)}>
              <strong>{s.name}</strong>
              <span className="row-dates">{fmtRange(s.checkIn, s.checkOut)}</span>
              <span className="row-sub">{[s.city !== t.name && s.city, `${nights(s)} night${nights(s) > 1 ? 's' : ''}`].filter(Boolean).join(', ')}</span>
              <Windows stay={s} now={now} />
            </button>
          </div>
        );
      })}
    </section>
  );
}

createRoot(document.getElementById('root')).render(<App />);
