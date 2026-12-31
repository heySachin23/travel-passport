// Rebuilds data/places.txt, data/countries.json and data/world.json.
// Usage: node scripts/build-data.mjs <geonames-dir> <node_modules-dir>
// geonames-dir needs cities5000.txt, countryInfo.txt, admin1CodesASCII.txt (download.geonames.org, CC BY 4.0)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const [geo, mods] = process.argv.slice(2);
const require = createRequire(path.resolve(mods, 'x.js'));
const { feature } = require('topojson-client');
const read = f => fs.readFileSync(path.join(geo, f), 'utf8').split(/\r?\n/).filter(l => l && !l.startsWith('#'));

const countries = {}, byNumeric = {}, capitals = {};
for (const l of read('countryInfo.txt')) {
  const c = l.split('\t');
  const [cc, a3, num, , name, capital] = c;
  countries[cc] = { n: name, a3, k: c[8], l: (c[15] || 'en').split(',')[0] };
  byNumeric[num] = cc;
  capitals[cc] = capital;
}
const regions = {};
for (const l of read('admin1CodesASCII.txt')) {
  const [code, name] = l.split('\t');
  regions[code] = { name, pop: 0, best: -1 };
}
const rows = [];
for (const l of read('cities5000.txt')) {
  const c = l.split('\t');
  const [, name, ascii, , lat, lon, , code] = c;
  const cc = c[8], pop = +c[14];
  const country = countries[cc];
  if (!country) continue;
  const r = regions[`${cc}.${c[10]}`];
  if (r) { r.pop += pop; if (pop > r.best) { r.best = pop; r.lat = +lat; r.lon = +lon; } }
  if (code === 'PPLC' || (country.lat === undefined && (name === capitals[cc] || ascii === capitals[cc]))) {
    country.lat = +lat; country.lon = +lon;
  }
  if (code === 'PPLX') continue;
  rows.push(['c', name, cc, r?.name && r.name !== name ? r.name : '', (+lat).toFixed(2), (+lon).toFixed(2), Math.round(pop / 1000)]);
}
for (const [code, r] of Object.entries(regions)) {
  if (r.lat !== undefined) rows.push(['r', r.name, code.slice(0, 2), '', r.lat.toFixed(2), r.lon.toFixed(2), Math.round(r.pop / 4000)]);
}
// Small or informally named places that travellers actually type.
const extra = `Santorini,GR,36.39,25.46|Mykonos,GR,37.45,25.33|Hallstatt,AT,47.56,13.65|Machu Picchu,PE,-13.16,-72.55|Cappadocia,TR,38.64,34.83|Positano,IT,40.63,14.48|Amalfi,IT,40.63,14.60|Amalfi Coast,IT,40.63,14.60|Cinque Terre,IT,44.13,9.71|Lake Como,IT,46.00,9.26|Tuscany,IT,43.77,11.25|Dolomites,IT,46.41,11.84|Sicily,IT,38.12,13.36|Zermatt,CH,46.02,7.75|Grindelwald,CH,46.62,8.04|Lauterbrunnen,CH,46.59,7.91|Bangalore,IN,12.97,77.59|Kasol,IN,32.01,77.31|Spiti Valley,IN,32.25,78.03|Andaman Islands,IN,11.62,92.73|Hampi,IN,15.33,76.46|Coorg,IN,12.42,75.74|Khajuraho,IN,24.85,79.93|Banff,CA,51.18,-115.57|Yosemite,US,37.87,-119.54|Grand Canyon,US,36.11,-112.11|Yellowstone,US,44.43,-110.59|Zion,US,37.30,-113.03|Maui,US,20.80,-156.33|New York,US,40.71,-74.01|Petra,JO,30.33,35.44|Wadi Rum,JO,29.58,35.42|Uluru,AU,-25.34,131.04|Great Barrier Reef,AU,-16.92,145.77|Patagonia,AR,-50.34,-72.26|Torres del Paine,CL,-50.94,-73.41|Atacama Desert,CL,-22.91,-68.20|Lofoten,NO,68.23,14.56|Tromso,NO,69.65,18.96|Galápagos Islands,EC,-0.74,-90.31|Angkor Wat,KH,13.41,103.87|Ha Long Bay,VN,20.91,107.18|Saigon,VN,10.82,106.63|El Nido,PH,11.18,119.39|Siargao,PH,9.86,126.05|Boracay,PH,11.97,121.92|Ubud,ID,-8.51,115.26|Nusa Penida,ID,-8.73,115.54|Gili Islands,ID,-8.35,116.04|Komodo,ID,-8.55,119.49|Phi Phi Islands,TH,7.74,98.77|Koh Samui,TH,9.51,100.01|Koh Phangan,TH,9.73,100.01|Serengeti,TZ,-2.33,34.83|Kilimanjaro,TZ,-3.07,37.36|Zanzibar,TZ,-6.16,39.20|Masai Mara,KE,-1.49,35.14|Merzouga,MA,31.10,-4.01|Vik,IS,63.42,-19.01|Blue Lagoon,IS,63.88,-22.45|Queenstown,NZ,-45.03,168.66|Milford Sound,NZ,-44.67,167.93|Hobbiton,NZ,-37.87,175.68|Mount Fuji,JP,35.36,138.73|Hakone,JP,35.23,139.11|Okinawa,JP,26.21,127.68|Everest Base Camp,NP,28.00,86.85|Scottish Highlands,GB,57.48,-4.22|Isle of Skye,GB,57.41,-6.19|Lake District,GB,54.43,-2.96|Mallorca,ES,39.57,2.65|Ibiza,ES,38.91,1.43|Algarve,PT,37.02,-7.93|Madeira,PT,32.65,-16.91|French Riviera,FR,43.70,7.27|Provence,FR,43.53,5.45|Plitvice Lakes,HR,44.88,15.62|Lake Bled,SI,46.37,14.11|Bora Bora,PF,-16.50,-151.74|Antarctica,AQ,-64.82,-63.50|Tulum,MX,20.21,-87.47|Kiev,UA,50.45,30.52`;
for (const e of extra.split('|')) {
  const [name, cc, lat, lon] = e.split(',');
  const i = rows.findIndex(r => r[1] === name && r[2] === cc);
  if (i >= 0) rows.splice(i, 1);
  rows.push(['c', name, cc, '', lat, lon, 900]);
}
Object.assign(countries.AQ, { lat: -64.82, lon: -63.5 });
rows.sort((a, b) => b[6] - a[6]);

const topo = JSON.parse(fs.readFileSync(path.join(mods, 'world-atlas/countries-110m.json'), 'utf8'));
const world = feature(topo, topo.objects.countries).features.map(f => {
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  const flat = polys.map(p => {
    let prev = null, off = 0;
    return p[0].map(([x, y]) => { // unwrap rings that cross the antimeridian
      if (prev !== null) { if (x + off - prev > 180) off -= 360; else if (x + off - prev < -180) off += 360; }
      prev = x + off;
      return [+(x + off).toFixed(1), +y.toFixed(1)];
    }).flat();
  });
  return { cc: byNumeric[String(f.id).padStart(3, '0')] || '', p: flat };
});
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/places.txt', rows.map(r => r.join('|')).join('\n'));
fs.writeFileSync('data/countries.json', JSON.stringify(countries));
fs.writeFileSync('data/world.json', JSON.stringify(world));
console.log(rows.length, 'places;', Object.values(countries).filter(c => c.lat === undefined).map(c => c.n));
