export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const now = new Date();
// In early January people are still recapping the year that just ended.
export const YEAR = now.getMonth() < 3 ? now.getFullYear() - 1 : now.getFullYear();

export let countries = {};
export let world = [];
let index = [];

const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/['’.]/g, '');

export async function loadPlaces() {
  const get = async (f, kind) => {
    const r = await fetch(f);
    if (!r.ok) throw new Error(`${f}: ${r.status}`);
    return r[kind]();
  };
  const [c, w, txt] = await Promise.all([get('data/countries.json', 'json'), get('data/world.json', 'json'), get('data/places.txt', 'text')]);
  countries = c;
  world = w;
  index = Object.entries(c).filter(([, v]) => v.lat !== undefined).map(([cc, v]) => ({
    kind: 'country', name: v.n, cc, region: '', lat: v.lat, lon: v.lon, pop: 6000, key: fold(v.n),
  }));
  for (const line of txt.split('\n')) {
    const [k, name, cc, region, lat, lon, pop] = line.split('|');
    index.push({ kind: k === 'r' ? 'region' : 'city', name, cc, region, lat: +lat, lon: +lon, pop: +pop, key: fold(name) });
  }
}

const NICKNAMES = { usa: 'US', us: 'US', america: 'US', uk: 'GB', britain: 'GB', 'great britain': 'GB', uae: 'AE', emirates: 'AE', holland: 'NL', turkiye: 'TR', 'czech republic': 'CZ', burma: 'MM', korea: 'KR', nz: 'NZ', bharat: 'IN' };

export function search(q, limit = 7) {
  const [head, ...rest] = fold(q.trim()).split(/\s*,\s*/);
  const tail = rest.filter(Boolean).join(' ');
  if (!head) return [];
  const hits = [];
  for (const p of index) {
    let s = -1;
    if (p.key === head) s = 3e5;
    else if (p.key.startsWith(head)) s = 1e5;
    else if (head.length > 2 && p.key.includes(' ' + head)) s = 0;
    if (s < 0) continue;
    if (tail && !fold(`${p.region} ${countries[p.cc].n}`).includes(tail)) continue;
    // Exact matches still rank by size, so a big partial match can beat a tiny exact one.
    hits.push([s === 3e5 ? 1e5 + p.pop * 4 + 1500 : s + p.pop, p]);
  }
  hits.sort((a, b) => b[0] - a[0]);
  const cities = new Set(hits.filter(h => h[1].kind === 'city').map(h => h[1].key + h[1].cc));
  const seen = new Set(), out = [];
  const nick = !tail && index.find(p => p.kind === 'country' && p.cc === NICKNAMES[head]);
  if (nick) hits.unshift([Infinity, nick]);
  for (const [, p] of hits) {
    if (p.kind === 'region' && cities.has(p.key + p.cc)) continue; // Dubai the city is enough
    const id = p.key + p.cc + (p.kind === 'city' ? p.region : p.kind);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(p);
    if (out.length === limit) break;
  }
  return out;
}

export const countryName = cc => countries[cc]?.n || '';

export function describe(p) {
  if (p.kind === 'country') return 'Country';
  return (p.kind === 'region' ? 'Region of ' : '') + [p.region, countryName(p.cc)].filter(Boolean).join(', ');
}

const plain = s => fold(s).replace(/&/g, 'and');
/** The country's name in its own main language, e.g. JP -> 日本. */
export function localName(cc) {
  try {
    const n = new Intl.DisplayNames([countries[cc].l], { type: 'region' }).of(cc);
    return n && n !== cc && plain(n) !== plain(countries[cc].n) ? n : '';
  } catch { return ''; }
}

export function coords(p) {
  const f = (v, a, b) => `${Math.abs(v).toFixed(2)}° ${v >= 0 ? a : b}`;
  return `${f(p.lat, 'N', 'S')}  ${f(p.lon, 'E', 'W')}`;
}

export function km(a, b) {
  const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2
    + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function summarise(me, trips) {
  const places = trips.map(t => t.place);
  const stops = me.home ? [me.home, ...places, me.home] : places;
  let dist = 0;
  for (let i = 1; i < stops.length; i++) dist += km(stops[i - 1], stops[i]);
  dist = Math.round(dist);
  const cc = new Set(places.map(p => p.cc)), continents = new Set(places.map(p => countries[p.cc]?.k));
  const legs = Math.max(1, stops.length - 1), n = trips.length;
  let type = ['The Wanderer', 'No fixed route, no regrets.'];
  if (continents.size >= 4) type = ['The Globe-Trotter', 'Most of the map, in a single year.'];
  else if (n >= 8) type = ['Never Unpacked', 'The suitcase lives by the door now.'];
  else if (dist / legs > 5000) type = ['The Long-Hauler', 'Window seat, eye mask, no complaints.'];
  else if (cc.size === 1 && n > 1) type = ['The Local Legend', `Went deep on ${countryName([...cc][0])}.`];
  else if (n <= 2) type = ['The One That Counted', 'Fewer trips. Better stories.'];
  else if (dist / legs < 900) type = ['The Weekender', 'Short hops, full camera roll.'];
  return { dist, stops, countries: cc.size, continents: continents.size, places: n, type };
}
