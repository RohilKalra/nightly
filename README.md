# Nightly

Type a hotel and dates; Nightly logs the stay and puts it on the map.

    npm install
    npm start        # http://localhost:4321
    npm test

Stays are saved in `data/stays.json` on this computer. Back up that file to back up your stays.

Online services, all free and without keys. Each receives only what is listed:
- Photon (photon.komoot.io): the hotel name you type
- Nominatim (nominatim.openstreetmap.org): the chosen hotel's map ID, for phone, website and hours.
  Its [usage policy](https://operations.osmfoundation.org/policies/nominatim/) allows at most one request a second
  and no autocomplete. The server enforces the rate and only calls it when a hotel is picked. Keep it that way,
  and use a paid or self-hosted geocoder if you publish this app.
- Open-Meteo: the hotel's rounded coordinates, for time zone and weather (free for non-commercial use)
- OpenFreeMap: map tiles

Map and hotel data © OpenStreetMap contributors.

## Hosted version

`npm run deploy` publishes a browser-only build to GitHub Pages. It has no server: each visitor's stays are kept in
their own browser, and the lookups above are made directly from it. `data/` is never published.
