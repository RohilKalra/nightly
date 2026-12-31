import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { status, trips, byDate } from '../lib/stays.js';

const INK = { land: '#2a3365', water: '#151a36', line: '#4a5596', text: '#a3add9', park: '#2c386a', road: '#3a4582' };

/** Repaint OpenFreeMap's black style in the app's night blues. */
async function nightStyle() {
  const r = await fetch('https://tiles.openfreemap.org/styles/dark');
  if (!r.ok) throw new Error('map style');
  const s = await r.json();
  s.projection = { type: 'globe' };
  for (const l of s.layers) {
    const p = (l.paint ||= {});
    if (l.type === 'background') p['background-color'] = INK.land;
    else if (l.id === 'water') p['fill-color'] = INK.water;
    else if (l.type === 'fill') { p['fill-color'] = /wood|park/.test(l.id) ? INK.park : /building/.test(l.id) ? '#323c73' : INK.land; if (p['fill-outline-color']) p['fill-outline-color'] = INK.line; }
    else if (l.type === 'line') p['line-color'] = /waterway/.test(l.id) ? INK.water : /boundary/.test(l.id) ? INK.line : INK.road;
    else if (l.type === 'symbol' && p['text-color']) { p['text-color'] = INK.text; p['text-halo-color'] = INK.water; }
  }
  return s;
}

/** Two-by-two windows, lit according to status. */
function pin(kind) {
  const S = 52, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const [wall, on, off, edge] = { current: ['#ffcb66', '#7a4b00', '#7a4b00', '#fff2d2'], upcoming: ['#2a3266', '#ffcb66', '#ffcb66', '#ffcb66'], past: ['#2a3266', '#8d97c9', '#4c5796', '#8d97c9'] }[kind];
  g.fillStyle = wall; g.strokeStyle = edge; g.lineWidth = 3;
  g.beginPath(); g.roundRect(5, 5, S - 10, S - 10, 9); g.fill(); g.stroke();
  [[15, 14, on], [29, 14, off], [15, 28, off], [29, 28, on]].forEach(([x, y, f]) => { g.fillStyle = f; g.fillRect(x, y, 9, 10); });
  return g.getImageData(0, 0, S, S);
}

/** Great-circle path, with longitudes unwrapped so it can cross the date line. */
function arc(a, b) {
  const r = Math.PI / 180, v = (p) => [Math.cos(p.lat * r) * Math.cos(p.lon * r), Math.cos(p.lat * r) * Math.sin(p.lon * r), Math.sin(p.lat * r)];
  const A = v(a), B = v(b), w = Math.acos(Math.min(1, Math.max(-1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])));
  if (w < 1e-6) return [[a.lon, a.lat], [b.lon, b.lat]];
  const out = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48, k = Math.sin((1 - t) * w) / Math.sin(w), l = Math.sin(t * w) / Math.sin(w);
    const [x, y, z] = [0, 1, 2].map((n) => k * A[n] + l * B[n]);
    let lon = Math.atan2(y, x) / r;
    if (out.length) lon += 360 * Math.round((out.at(-1)[0] - lon) / 360);
    out.push([lon, Math.atan2(z, Math.hypot(x, y)) / r]);
  }
  return out;
}
const fc = (features) => ({ type: 'FeatureCollection', features });

export default function StayMap({ stays, now, selected, onSelect }) {
  const el = useRef(), map = useRef(), pick = useRef(onSelect), fitted = useRef(false);
  const [ready, setReady] = useState(false), [failed, setFailed] = useState(false);
  pick.current = onSelect;

  useEffect(() => {
    let dead = false, m;
    (async () => {
      const style = await nightStyle();
      if (dead) return;
      m = map.current = new maplibregl.Map({ container: el.current, style, center: [10, 25], zoom: 1.6, attributionControl: { compact: true } });
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      m.on('styleimagemissing', (e) => m.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) }));
      m.on('load', () => {
        for (const k of ['current', 'upcoming', 'past']) m.addImage(`pin-${k}`, pin(k), { pixelRatio: 2 });
        m.addSource('routes', { type: 'geojson', data: fc([]) });
        m.addSource('stays', { type: 'geojson', data: fc([]) });
        m.addLayer({ id: 'routes', type: 'line', source: 'routes', layout: { 'line-cap': 'round' }, paint: { 'line-color': ['case', ['get', 'past'], '#6470b3', '#ffcb66'], 'line-width': 1.6, 'line-opacity': 0.75, 'line-dasharray': [0.5, 2.5] } });
        m.addLayer({ id: 'stays', type: 'symbol', source: 'stays',
          layout: { 'icon-image': ['concat', 'pin-', ['get', 'status']], 'icon-allow-overlap': true, 'icon-size': ['case', ['get', 'selected'], 1.35, 1], 'symbol-sort-key': ['get', 'order'],
            'text-field': ['step', ['zoom'], ['get', 'city'], 10, ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 13, 'text-anchor': 'top', 'text-offset': [0, 1.2], 'text-optional': true },
          paint: { 'text-color': '#f3f4ff', 'text-halo-color': '#10142a', 'text-halo-width': 1.6 } });
        m.on('click', 'stays', (e) => pick.current(e.features[0].properties.id));
        m.on('mouseenter', 'stays', () => { m.getCanvas().style.cursor = 'pointer'; });
        m.on('mouseleave', 'stays', () => { m.getCanvas().style.cursor = ''; });
        setReady(true);
      });
    })().catch(() => !dead && setFailed(true));
    return () => { dead = true; m?.remove(); };
  }, []);

  // Rebuild only when something visible changes, not on every clock tick.
  const key = stays.map((s) => [s.id, s.name, s.city, s.lat, s.lon, s.checkIn, s.checkOut, status(s, now)].join()).join('|') + selected;
  useEffect(() => {
    if (!ready) return;
    const rank = { past: 0, upcoming: 1, current: 2 };
    map.current.getSource('stays').setData(fc([...stays].sort(byDate).map((s) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
      properties: { id: s.id, city: s.city || s.name, name: s.name, status: status(s, now), selected: s.id === selected, order: rank[status(s, now)] + (s.id === selected ? 5 : 0) },
    }))));
    map.current.getSource('routes').setData(fc(trips(stays).flatMap((t) => t.stays.slice(1).map((s, i) => ({
      type: 'Feature', properties: { past: status(s, now) === 'past' }, geometry: { type: 'LineString', coordinates: arc(t.stays[i], s) },
    })))));
  }, [ready, key]);

  useEffect(() => {
    if (!ready) return;
    const m = map.current, wide = innerWidth > 820;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const padding = wide ? { left: 460, right: 40, top: 40, bottom: 40 } : { left: 20, right: 20, top: 20, bottom: 20 };
    const s = stays.find((x) => x.id === selected);
    if (s) m.flyTo({ center: [s.lon, s.lat], zoom: 12.5, padding, duration: calm ? 0 : 2200 });
    else {
      // Frame what's ahead; the whole history is a globe spin away.
      const live = stays.filter((x) => status(x, now) !== 'past');
      const next = live.sort(byDate)[0] || stays.at(-1);
      m.flyTo({ center: next ? [next.lon, Math.max(-35, Math.min(35, next.lat))] : [10, 25], zoom: wide ? 2.1 : 0.9, padding, duration: calm || !fitted.current ? 0 : 1800 });
    }
    fitted.current = true;
  }, [ready, selected, stays.length > 0]);

  return (
    <div className="map">
      <div ref={el} className="map-canvas" />
      {failed && <p className="map-failed">The map couldn’t load. Your stays still work; reload when you’re back online.</p>}
    </div>
  );
}
