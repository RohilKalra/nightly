import { nights, nightsDone, status } from '../lib/stays.js';

/** One window per night: lit once slept, glowing tonight, dark until then. */
export function Windows({ stay, now, big }) {
  const n = nights(stay), done = nightsDone(stay, now), st = status(stay, now), max = big ? 21 : 10;
  const shown = Math.min(n, max);
  return (
    <span className={`windows${big ? ' big' : ''}`} role="img" aria-label={`${done} of ${n} nights slept`}>
      {Array.from({ length: shown }, (_, i) => <i key={i} className={i < done || st === 'past' ? 'lit' : st === 'current' && i === done ? 'tonight' : ''} />)}
      {n > max && <em>+{n - max}</em>}
    </span>
  );
}
