import { useState } from 'react';
import { addDays } from '../lib/dates.js';

const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'INR', 'SGD', 'MXN', 'THB', 'AED'];

export default function StayForm({ stay, isNew, onSave, onCancel }) {
  const { askIn, askOut, ...base } = stay;
  const [s, set] = useState({ ...base, checkIn: base.checkIn || askIn || '', checkOut: base.checkOut || askOut || '' });
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const up = (k) => (e) => {
    const v = e.target.value;
    set((o) => {
      const n = { ...o, [k]: v };
      if (k === 'checkIn' && v && (!n.checkOut || n.checkOut <= v)) n.checkOut = addDays(v, 1);
      if (k === 'inTime' || k === 'outTime') n.typicalTimes = false;
      return n;
    });
  };
  const field = (k, label, props = {}) => <div className="field"><label htmlFor={k}>{label}</label><input id={k} value={s[k] ?? ''} onChange={up(k)} {...props} /></div>;
  const currencies = CURRENCIES.includes(s.currency || 'USD') ? CURRENCIES : [s.currency, ...CURRENCIES];
  return (
    <form className="form" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError('');
      try { await onSave(s); } catch (err) { setError(err.message); setBusy(false); }
    }}>
      <h2>{isNew ? 'When are you staying?' : 'Edit stay'}</h2>
      {field('name', 'Hotel', { required: true })}
      <p className="note">{s.address}</p>
      <div className="pair">{field('checkIn', 'Check-in', { type: 'date', required: true })}{field('checkOut', 'Check-out', { type: 'date', required: true, min: s.checkIn ? addDays(s.checkIn, 1) : undefined })}</div>
      <div className="pair">{field('inTime', 'Check-in from', { type: 'time', required: true })}{field('outTime', 'Check-out by', { type: 'time', required: true })}</div>
      {field('conf', 'Confirmation number', { autoComplete: 'off' })}
      {field('room', 'Room')}
      <div className="pair">{field('price', 'Total price', { type: 'number', min: 0, step: 'any' })}
        <div className="field"><label htmlFor="currency">Currency</label><select id="currency" value={s.currency || 'USD'} onChange={up('currency')}>{currencies.map((c) => <option key={c}>{c}</option>)}</select></div></div>
      {field('cancelBy', 'Free cancellation until', { type: 'date' })}
      {field('phone', 'Phone', { type: 'tel' })}
      <div className="field"><label htmlFor="notes">Notes</label><textarea id="notes" rows="3" value={s.notes || ''} onChange={up('notes')} /></div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions sticky"><button className="btn" disabled={busy}>{isNew ? 'Log stay' : 'Save changes'}</button><button type="button" className="link" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
