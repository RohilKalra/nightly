import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { parseEmail, parseQuery } from '../lib/parse.js';
import { fmtDate, fmtRange, nightsBetween } from '../lib/dates.js';

export default function AddBox({ onAdd }) {
  const [text, setText] = useState('');
  const [mail, setMail] = useState(null); // details read from a pasted confirmation
  const [found, setFound] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [active, setActive] = useState(0);
  const [pasting, setPasting] = useState(false);
  const [email, setEmail] = useState('');
  const input = useRef();

  const q = parseQuery(text);
  const dates = q.checkIn ? { checkIn: q.checkIn, checkOut: q.checkOut } : { checkIn: mail?.checkIn, checkOut: mail?.checkOut };

  useEffect(() => {
    setFound(null); setError(''); setActive(0);
    if (q.name.length < 3) return;
    const ctl = new AbortController();
    const t = setTimeout(() => api.search(q.name, ctl.signal).then((r) => setFound({ ...r, q: q.name }), (e) => e.name !== 'AbortError' && setError(e.message)), 350);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q.name]);

  function readEmail(raw) {
    const r = parseEmail(raw);
    if (!r.name && !r.checkIn) { setError('No hotel or dates found in that text. Type the hotel and dates instead.'); return; }
    setMail(r); setText(r.name || ''); setPasting(false); setEmail(''); input.current?.focus();
    if (!r.name) setError('Found the dates but not the hotel. Type its name to finish.');
  }
  async function choose(h) {
    if (busy) return;
    setBusy(true); setError('');
    const { name, ...extra } = mail || {};
    try {
      // An address match isn't a hotel, so keep what was typed as the name and let them check it.
      if (found.kind === 'place') await onAdd({ ...h, name: q.name, osm: '' }, { ...extra, checkIn: null, checkOut: null, askIn: dates.checkIn, askOut: dates.checkOut });
      else await onAdd(h, { ...extra, ...dates });
    } catch (e) { setError(e.message); setBusy(false); return; }
    setBusy(false);
  }
  const list = found?.results || [];
  const key = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, list.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    if (e.key === 'Enter' && list[active]) choose(list[active]);
    if (e.key === 'Escape') { setText(''); setMail(null); }
  };

  return (
    <div className="add">
      <label htmlFor="q">Add a stay</label>
      <input id="q" ref={input} value={text} autoComplete="off" spellCheck="false" placeholder="Ace Hotel Brooklyn, Mar 3–6"
        role="combobox" aria-expanded={list.length > 0} aria-controls="results" aria-activedescendant={list[active] ? `r${active}` : undefined}
        onChange={(e) => setText(e.target.value)} onKeyDown={key}
        onPaste={(e) => { const t = e.clipboardData.getData('text'); if (t.trim().split('\n').length > 2) { e.preventDefault(); readEmail(t); } }} />
      {text && (
        <p className="read">
          {dates.checkIn && dates.checkOut ? <><b>{fmtRange(dates.checkIn, dates.checkOut, true)}</b>, {nightsBetween(dates.checkIn, dates.checkOut)} nights. Pick your hotel to log it.</>
            : dates.checkIn ? <>Arriving <b>{fmtDate(dates.checkIn, { month: 'short', day: 'numeric', year: 'numeric' })}</b>. You’ll set check-out next.</>
            : 'Add dates like “Mar 3–6”, or set them next.'}
          {mail?.conf && <> Confirmation {mail.conf}.</>}
        </p>
      )}
      {found?.kind === 'place' && list.length > 0 && <p className="read">No hotel by that name. Use one of these places instead?</p>}
      {list.length > 0 && (
        <ul id="results" role="listbox" className={busy ? 'busy' : ''}>
          {list.map((h, i) => (
            <li key={h.osm} id={`r${i}`} role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onClick={() => choose(h)}>
              <strong>{h.name}</strong><span>{h.address}</span>
            </li>
          ))}
        </ul>
      )}
      {found && !list.length && <p className="read">Nothing found for “{found.q}”. Try adding the city, or search for the street address.</p>}
      {busy && <p className="read">Looking up the hotel…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {!text && !pasting && <button className="link" onClick={() => setPasting(true)}>Paste a confirmation email instead</button>}
      {pasting && (
        <div className="paste">
          <label htmlFor="mail">Confirmation email</label>
          <textarea id="mail" autoFocus rows="7" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Paste the whole message. It’s read on this computer; only the hotel name is searched online." />
          <div className="actions"><button className="btn" disabled={!email.trim()} onClick={() => readEmail(email)}>Read email</button><button className="link" onClick={() => { setPasting(false); setError(''); }}>Cancel</button></div>
        </div>
      )}
    </div>
  );
}
