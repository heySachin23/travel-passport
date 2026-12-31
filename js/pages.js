// Everything printed in the passport. A spread is drawn in one coordinate space,
// PW wide and 2*PH tall with the spine at y = PH, then split over two page canvases.
import { canvas, rng, fit, plane, stampFor, alpha3, DISPLAY, TEXT, MONO } from './stamps.js';
import { countryName, localName, coords, summarise, world, MONTHS, YEAR } from './places.js';

export const PW = 1500, PH = 1056;
const INK = '#16223a', BLUE = '#1d2fbf', RED = '#e4412b';
const TINTS = [['#e3f0ea', '#4fa386'], ['#f8e4e6', '#d27286'], ['#e1eaf8', '#5f89d2'], ['#ebe5f6', '#9176cb'], ['#fcebdd', '#e08c58']];
// Moments within a trip page's reveal (0..1)
export const PHOTO_LANDS = .28, NAME_FROM = .28, NAME_TO = .5, STAMP_HITS = .66;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const paperCache = new Map();

function paper(tint) {
  if (paperCache.has(tint)) return paperCache.get(tint);
  const [bg, line] = TINTS[tint], c = canvas(PW, PH * 2), x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, PW, PH * 2);
  x.strokeStyle = line; x.lineWidth = 1.6;
  x.globalAlpha = .28;
  for (let k = 0; k < 74; k++) {
    x.beginPath();
    for (let i = 0; i <= PW; i += 12) {
      const y = k * 29 + 34 * Math.sin(i / 118 + k * .21 + tint) * Math.cos(i / 430 - k * .05);
      i ? x.lineTo(i, y) : x.moveTo(i, y);
    }
    x.stroke();
  }
  x.globalAlpha = .34;
  for (const [cx, cy, R] of [[PW * .74, PH * 1.62, 330], [PW * .2, PH * .42, 260]]) {
    for (let k = 0; k < 16; k++) {
      x.beginPath();
      for (let i = 0; i <= 240; i++) {
        const a = i / 240 * Math.PI * 2, r = R * (.62 + .3 * Math.sin(a * 9 + k * .39) * Math.cos(k * .2)) + k * 4;
        x.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
      }
      x.stroke();
    }
  }
  paperCache.set(tint, c);
  return c;
}

function coverCrop(x, img, dx, dy, dw, dh, bias = .5) {
  const s = Math.max(dw / img.width, dh / img.height), sw = dw / s, sh = dh / s;
  x.drawImage(img, (img.width - sw) / 2, (img.height - sh) * bias, sw, sh, dx, dy, dw, dh);
}

/** Stand-in picture for trips without a photo: a small generated landscape. */
function scenery(trip) {
  const c = canvas(1200, 860), x = c.getContext('2d'), r = rng(trip.place.name);
  const sets = [['#ffd9a0', '#f2704f', '#8d2b52', '#36184a'], ['#bfe6ee', '#56a9c0', '#1f6480', '#0f3348'], ['#ffe8b8', '#7dbb8a', '#2f7a66', '#123f45'], ['#f7c9dc', '#a56cc1', '#5a3a94', '#241a52']];
  const p = sets[Math.floor(r() * 4)];
  x.fillStyle = p[0]; x.fillRect(0, 0, 1200, 860);
  x.fillStyle = '#fffaf0'; x.beginPath(); x.arc(250 + r() * 700, 260 + r() * 120, 90 + r() * 40, 0, 7); x.fill();
  for (let k = 1; k < 4; k++) {
    x.fillStyle = p[k]; x.beginPath(); x.moveTo(0, 860);
    const f = 150 + r() * 170, o = r() * 9;
    for (let i = 0; i <= 1200; i += 10) x.lineTo(i, 330 + k * 120 + 75 * Math.sin(i / f + o) + 28 * Math.sin(i / f * 2.7 + o));
    x.lineTo(1200, 860); x.fill();
  }
  return c;
}

const prints = new WeakMap();
/** The glued-in photo: a bordered print, plus where it sits on the spread. */
export function printFor(trip) {
  const cached = prints.get(trip);
  if (cached && cached.src === trip.img && cached.name === trip.place.name) return cached;
  const img = trip.img || scenery(trip), ar = img.width / img.height, tall = ar < 1;
  const b = 26, r = rng(trip.id + 'print');
  let w, h, cx, cy;
  if (tall) { h = 1230; w = h * clamp(ar, .7, .82); cx = 70 + w / 2; cy = 66 + h / 2; }
  else { w = 1300; h = w / clamp(ar, 1.38, 1.6); cx = PW / 2; cy = 44 + h / 2 + (945 - h) / 2; }
  const c = canvas(Math.round(w), Math.round(h)), x = c.getContext('2d');
  x.fillStyle = '#fdfdfb'; x.fillRect(0, 0, w, h);
  coverCrop(x, img, b, b, w - 2 * b, h - 2 * b, tall ? .4 : .5);
  // Brightness of the corner that the stamp overlaps
  const probe = canvas(8, 8).getContext('2d', { willReadFrequently: true });
  probe.drawImage(c, w * .55, h * .65, w * .4, h * .3, 0, 0, 8, 8);
  const d = probe.getImageData(0, 0, 8, 8).data;
  let l = 0; for (let i = 0; i < d.length; i += 4) l += (d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11) / 64;
  const out = { canvas: c, w, h, cx, cy, tall, b, angle: (r() - .5) * (tall ? .03 : .045), dark: l < 150, src: trip.img, name: trip.place.name,
    stamp: tall ? [1130, 1110] : [1090, 1010] };
  prints.set(trip, out);
  return out;
}

function wrap(x, text, max, lines) {
  const out = []; let cur = '';
  for (const w of text.split(/\s+/)) {
    if (cur && x.measureText(cur + ' ' + w).width > max) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
  }
  if (cur) out.push(cur);
  if (out.length > lines) { out.length = lines; out[lines - 1] += '…'; }
  return out;
}

function field(x, label, value, px, py, max, size = 58) {
  x.fillStyle = INK; x.globalAlpha = .72; x.font = `400 32px ${TEXT}`; x.fillText(label, px, py);
  x.globalAlpha = 1; fit(x, value, max, size, 700); x.fillText(value, px, py + size + 4);
}

function drawTrip(x, trip, order, r) {
  x.drawImage(paper((order + 1) % TINTS.length), 0, 0);
  const p = trip.place, pr = printFor(trip);
  if (r >= PHOTO_LANDS) {
    x.save();
    x.translate(pr.cx, pr.cy); x.rotate(pr.angle);
    x.shadowColor = 'rgba(20,30,50,.35)'; x.shadowBlur = 16; x.shadowOffsetY = 6;
    x.drawImage(pr.canvas, -pr.w / 2, -pr.h / 2);
    x.restore();
  }
  const text = p.name.toUpperCase(), shown = Math.ceil(clamp((r - NAME_FROM) / (NAME_TO - NAME_FROM)) * [...text].length);
  if (shown > 0) {
    x.fillStyle = INK; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    const size = fit(x, text, 1350, 350);
    x.fillText([...text].slice(0, shown).join(''), 72, 1655 - (350 - size) * .22);
    if (shown === [...text].length) {
      const local = localName(p.cc), c = p.kind === 'country' ? '' : countryName(p.cc);
      const line = [c, local].filter(Boolean).join('   ') || countryName(p.cc);
      x.fillStyle = TINTS[(order + 1) % TINTS.length][1]; fit(x, line, 1350, 92, 700);
      x.fillStyle = BLUE; x.fillText(line, 76, 1775);
      field(x, 'When', trip.month != null ? `${MONTHS[trip.month]} ${YEAR}` : String(YEAR), 78, 1880, 300);
      field(x, 'Where', coords(p), 430, 1880, 560);
      field(x, 'Stop', `No. ${order + 1}`, 1130, 1880, 300);
      if (trip.note) {
        x.fillStyle = BLUE; x.font = `400 104px "Reenie Beanie", cursive`;
        const nx = pr.tall ? 1085 : 80, ny = pr.tall ? 190 : 1160;
        wrap(x, trip.note, pr.tall ? 360 : 660, pr.tall ? 5 : 2).forEach((l, i) => x.fillText(l, nx, ny + i * 92));
      }
    }
  }
  if (r >= STAMP_HITS) {
    const s = stampFor(trip, order), [sx, sy] = pr.stamp;
    const put = img => { x.save(); x.translate(sx, sy); x.rotate(s.angle); x.globalAlpha = .93; x.drawImage(img, -350, -350, 700, 700); x.restore(); };
    const photoPath = () => {
      x.beginPath();
      const w = pr.w / 2 - pr.b, h = pr.h / 2 - pr.b, c = Math.cos(pr.angle), n = Math.sin(pr.angle);
      [[-w, -h], [w, -h], [w, h], [-w, h]].forEach(([a, b]) => x.lineTo(pr.cx + a * c - b * n, pr.cy + a * n + b * c));
      x.closePath();
    };
    if (pr.dark) {
      x.save(); photoPath(); x.rect(PW, 0, -PW, PH * 2); x.clip('evenodd'); put(s.canvas); x.restore();
      x.save(); photoPath(); x.clip(); put(s.pale); x.restore();
    } else put(s.canvas);
  }
}

function drawBlank(x, order) {
  x.drawImage(paper((order + 1) % TINTS.length), 0, 0);
  x.strokeStyle = INK; x.globalAlpha = .4; x.lineWidth = 4; x.setLineDash([18, 16]);
  x.strokeRect(110, 80, 1280, 880); x.setLineDash([]);
  x.globalAlpha = .62; x.fillStyle = INK; x.textAlign = 'center'; x.font = `700 92px ${DISPLAY}`;
  x.fillText('Your photo goes here', PW / 2, 550);
  x.textAlign = 'left'; x.globalAlpha = .4; x.fillRect(76, 1655, 1350, 4);
  x.globalAlpha = .62; x.font = `400 34px ${TEXT}`; x.fillText('Where did you go?', 76, 1715);
  x.globalAlpha = 1;
}

const mrz = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '<');

function drawIdentity(x, me, trips) {
  x.drawImage(paper(2), 0, 0);
  x.textBaseline = 'alphabetic';
  // Inside cover
  x.fillStyle = BLUE; x.textAlign = 'center';
  x.font = `800 520px ${DISPLAY}`; x.fillText(String(YEAR), PW / 2, 545);
  x.font = `400 41px ${TEXT}`; x.fillStyle = INK;
  ['All whom it may concern are kindly asked', 'to let the bearer pass freely, eat well,', 'and miss no more than one train.'].forEach((l, i) => x.fillText(l, PW / 2, 700 + i * 66));
  // Data page
  x.textAlign = 'left';
  const T = PH;
  x.fillStyle = BLUE; x.font = `700 62px ${DISPLAY}`; x.fillText('Travel passport', 76, T + 96);
  x.font = `400 27px ${TEXT}`; x.globalAlpha = .8; x.textAlign = 'right'; x.fillText('Passeport   Pasaporte   पासपोर्ट   旅券', PW - 76, T + 92);
  x.globalAlpha = 1; x.textAlign = 'left';
  const px = 76, py = T + 140, pw = 470, ph = 600;
  x.fillStyle = '#c9d6ea'; x.fillRect(px, py, pw, ph);
  if (me.img) {
    coverCrop(x, me.img, px, py, pw, ph, .3);
    if (me.extras.length < 2) { x.save(); x.globalAlpha = .2; x.globalCompositeOperation = 'luminosity'; coverCrop(x, me.img, 1200, T + 580, 205, 250, .3); x.restore(); }
  } else {
    x.fillStyle = '#8fa6c9'; x.beginPath(); x.arc(px + pw / 2, py + 230, 108, 0, 7); x.fill();
    x.beginPath(); x.ellipse(px + pw / 2, py + ph, 200, 215, 0, Math.PI, 0); x.fill();
  }
  const fx = 610, name = me.name || 'Your name';
  field(x, 'Name', name, fx, T + 170, 810, 104);
  const items = [];
  if (me.age) items.push(['Age', String(me.age)]);
  if (me.home) items.push(['Home base', me.home.name]);
  for (const [l, v] of me.extras) if (l && v) items.push([l, v]);
  items.push(['Valid for', 'The whole world']);
  items.slice(0, 6).forEach(([l, v], i) => field(x, l, v, fx + (i % 2) * 420, T + 345 + Math.floor(i / 2) * 134, 385, 62));
  x.fillStyle = BLUE; x.font = `400 125px "Reenie Beanie", cursive`;
  if (me.name) { fit(x, me.name, 560, 125, 400, '"Reenie Beanie", cursive'); x.save(); x.translate(fx, T + 800); x.rotate(-.04); x.fillText(me.name, 0, 0); x.restore(); }
  const words = name.trim().split(/\s+/), last = words.length > 1 ? words.pop() : '';
  const pad = s => s.slice(0, 40).padEnd(40, '<');
  const l1 = pad(`P<${YEAR}${mrz(last || words.join(' '))}<<${last ? mrz(words.join(' ')) : ''}`);
  const l2 = pad(trips.length ? trips.map(t => alpha3(t.place.cc)).join('<') : 'NOWHERE<YET');
  x.fillStyle = 'rgba(255,255,255,.72)'; x.fillRect(0, T + 850, PW, 206);
  x.fillStyle = INK; fit(x, l1, PW - 152, 60, 400, MONO);
  x.fillText(l1, 76, T + 925); x.fillText(l2, 76, T + 1000);
}

function drawFinal(x, me, trips, r) {
  const s = summarise(me, trips);
  // Route map
  x.fillStyle = '#cfdff2'; x.fillRect(0, 0, PW, PH);
  if (s.stops.length) {
    const lons = s.stops.map(p => p.lon).sort((a, b) => a - b);
    let gap = 360 - (lons.at(-1) - lons[0]), start = lons[0];
    for (let i = 1; i < lons.length; i++) if (lons[i] - lons[i - 1] > gap) { gap = lons[i] - lons[i - 1]; start = lons[i]; }
    const span = 360 - gap, mid = start + span / 2;
    const lats = s.stops.map(p => p.lat), la0 = Math.min(...lats), la1 = Math.max(...lats), lat = (la0 + la1) / 2;
    const sq = Math.max(.45, Math.cos(lat * Math.PI / 180));
    const k = Math.min(1140 / Math.max(span * sq, 26), 640 / Math.max(la1 - la0, 16));
    const X = lon => { const d = ((lon - mid) % 360 + 540) % 360 - 180; return PW / 2 + d * sq * k; }, Y = v => 560 - (v - lat) * k;
    const been = new Set(trips.map(t => t.place.cc));
    x.save(); x.beginPath(); x.rect(0, 0, PW, PH); x.clip(); x.lineWidth = 2; x.strokeStyle = '#cfdff2';
    for (const c of world) {
      x.fillStyle = been.has(c.cc) ? '#f2b84b' : '#f7faf9';
      x.beginPath();
      for (const ring of c.p) for (const off of [-720, -360, 0, 360, 720]) {
        const base = PW / 2 + (off - mid) * sq * k;
        if (base + 200 * sq * k < 0 && base + 560 * sq * k < 0) continue;
        for (let i = 0; i < ring.length; i += 2) { const a = base + ring[i] * sq * k, b = Y(ring[i + 1]); i ? x.lineTo(a, b) : x.moveTo(a, b); }
        x.closePath();
      }
      x.fill(); x.stroke();
    }
    const pts = s.stops.map(p => [X(p.lon), Y(p.lat)]), legs = pts.length - 1, prog = clamp(r / .62) * legs;
    let head = null;
    x.lineCap = 'round'; x.lineWidth = 9; x.strokeStyle = RED; x.setLineDash([1, 19]);
    for (let i = 0; i < legs; i++) {
      const t = clamp(prog - i); if (t <= 0) break;
      const [a, b] = pts[i], [c, d] = pts[i + 1], len = Math.hypot(c - a, d - b), mx = (a + c) / 2, my = (b + d) / 2 - Math.min(150, len * .24);
      const at = u => [(1 - u) ** 2 * a + 2 * u * (1 - u) * mx + u * u * c, (1 - u) ** 2 * b + 2 * u * (1 - u) * my + u * u * d];
      x.beginPath(); x.moveTo(a, b);
      for (let u = 0; u < t; u += .02) x.lineTo(...at(u));
      const e = at(t); x.lineTo(...e); x.stroke();
      const q = at(Math.max(0, t - .03)); head = [...e, Math.atan2(e[1] - q[1], e[0] - q[0])];
    }
    x.setLineDash([]);
    const boxes = [], named = new Set();
    s.stops.forEach((p, i) => {
      if (legs && prog < i - .02) return;
      const [a, b] = pts[i];
      x.fillStyle = '#fff'; x.beginPath(); x.arc(a, b, 17, 0, 7); x.fill();
      x.fillStyle = INK; x.beginPath(); x.arc(a, b, 11, 0, 7); x.fill();
      if (named.has(p.name)) return;
      x.font = `700 58px ${DISPLAY}`; const w = x.measureText(p.name).width;
      const tries = [[a + 26, b + 17], [a - 26 - w, b + 17], [a - w / 2, b + 66], [a - w / 2, b - 32]];
      const spot = tries.find(([l, t]) => l > 20 && l + w < PW - 20 && t > 50 && t < PH - 30 && !boxes.some(o => l < o[2] && l + w > o[0] && t - 44 < o[3] && t + 8 > o[1])
        && !pts.some(([m, n], j) => s.stops[j].name !== p.name && m > l - 14 && m < l + w + 14 && n > t - 50 && n < t + 14));
      if (!spot) return;
      named.add(p.name);
      boxes.push([spot[0], spot[1] - 44, spot[0] + w, spot[1] + 8]);
      x.lineWidth = 12; x.lineJoin = 'round'; x.strokeStyle = 'rgba(247,250,249,.92)'; x.strokeText(p.name, ...spot); x.fillText(p.name, ...spot);
    });
    if (head && prog < legs) { x.fillStyle = INK; plane(x, head[0], head[1], 92, head[2]); }
    x.restore();
  }
  // Totals
  const P = '#f4f7ff';
  x.fillStyle = BLUE; x.fillRect(0, PH, PW, PH);
  x.fillStyle = P; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  const e = 1 - (1 - clamp(r / .62)) ** 3, isKm = s.dist > 0;
  const full = (isKm ? s.dist : s.places).toLocaleString('en-US'), num = Math.round((isKm ? s.dist : s.places) * e).toLocaleString('en-US');
  const size = fit(x, full, 1130, 500); x.fillText(num, 66, PH + 100 + size * .72);
  const nw = x.measureText(full).width, now = x.measureText(num).width, y = PH + 100 + size * .72;
  x.font = `700 130px ${DISPLAY}`; x.fillText(isKm ? 'km' : s.places === 1 ? 'place' : 'places', 66 + Math.max(nw, now) + 26, y);
  const cells = [[s.places, 'place', 'places'], [s.countries, 'country', 'countries'], [s.continents, 'continent', 'continents']];
  if (!isKm) cells.shift();
  if (s.dist > 4000) cells.push([(s.dist / 40075).toFixed(1) + '×', 'around the Earth', 'around the Earth']);
  let cx = 72;
  for (const [v, one, many] of cells) {
    x.font = `700 118px ${DISPLAY}`; x.fillText(v, cx, PH + 640); const a = x.measureText(v).width;
    x.font = `400 34px ${TEXT}`; const label = v === 1 ? one : many; x.fillText(label, cx, PH + 696);
    cx += Math.max(a, x.measureText(label).width) + 78;
  }
  if (r > .7) {
    x.globalAlpha = clamp((r - .7) / .1);
    x.fillStyle = '#f2b84b'; fit(x, s.type[0], 1340, 165); x.fillText(s.type[0], 68, PH + 885);
    x.fillStyle = P; x.font = `400 42px ${TEXT}`; x.fillText(s.type[1], 74, PH + 965);
    x.globalAlpha = 1;
  }
}

/** Changes only when the artwork for this spread would change. */
export function drawKey(spread, r) {
  if (spread.type === 'trip') return `${r >= PHOTO_LANDS}|${Math.ceil(clamp((r - NAME_FROM) / (NAME_TO - NAME_FROM)) * [...spread.trip.place.name].length)}|${r >= STAMP_HITS}`;
  return spread.type === 'final' ? Math.round(r * 120) : 0;
}

export function drawPage(c, half, spread, me, trips, r) {
  const x = c.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  x.clearRect(0, 0, PW, PH);
  x.save();
  x.beginPath(); x.roundRect(0, 0, PW, PH, half ? [0, 0, 44, 44] : [44, 44, 0, 0]); x.clip();
  x.save();
  x.translate(0, half ? -PH : 0); x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  if (spread.type === 'id') drawIdentity(x, me, trips);
  else if (spread.type === 'trip') drawTrip(x, spread.trip, spread.order, r);
  else if (spread.type === 'blank') drawBlank(x, spread.order);
  else drawFinal(x, me, trips, r);
  x.restore();
  const g = x.createLinearGradient(0, half ? 0 : PH, 0, half ? 90 : PH - 90);
  g.addColorStop(0, 'rgba(20,28,50,.34)'); g.addColorStop(.3, 'rgba(20,28,50,.1)'); g.addColorStop(1, 'rgba(20,28,50,0)');
  x.fillStyle = g; x.fillRect(0, 0, PW, PH);
  x.restore();
}

/** Cover art is portrait; the texture is landscape because the spine ends up on top. */
export function drawCover(c, me) {
  const x = c.getContext('2d'), w = PH, h = PW, r = rng('leather');
  x.setTransform(0, 1, -1, 0, PW, 0);
  x.fillStyle = '#5c1222'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 15000; i++) {
    x.fillStyle = r() > .5 ? 'rgba(255,190,190,.05)' : 'rgba(20,0,5,.13)';
    x.beginPath(); x.ellipse(r() * w, r() * h, 2 + r() * 5, 1 + r() * 3, r() * 3, 0, 7); x.fill();
  }
  const g = x.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#f3d596'); g.addColorStop(.45, '#cf9f4e'); g.addColorStop(.6, '#f8e3b0'); g.addColorStop(1, '#c79544');
  x.fillStyle = x.strokeStyle = g; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  fit(x, 'PASSPORT', 800, 220, 700); x.fillText('PASSPORT', w / 2, 300);
  // Globe emblem
  const cx = w / 2, cy = 720, R = 262;
  x.lineWidth = 8; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.stroke();
  x.save(); x.beginPath(); x.arc(cx, cy, R, 0, 7); x.clip(); x.lineWidth = 4;
  for (const k of [.34, .7]) { x.beginPath(); x.ellipse(cx, cy, R * k, R, 0, 0, 7); x.stroke(); }
  for (const k of [-.62, -.32, 0, .32, .62]) { x.beginPath(); x.ellipse(cx, cy + R * k * 1.05, R * 1.05, 26, 0, 0, Math.PI); x.stroke(); }
  x.beginPath(); x.moveTo(cx, cy - R); x.lineTo(cx, cy + R); x.stroke(); x.restore();
  x.lineWidth = 7; x.setLineDash([2, 18]); x.lineCap = 'round';
  x.beginPath(); x.ellipse(cx, cy, 370, 128, -.42, .15, Math.PI * 1.87); x.stroke(); x.setLineDash([]);
  plane(x, cx + 330, cy - 188, 150, -.95);
  x.font = `800 210px ${DISPLAY}`; x.fillText(String(YEAR), w / 2, 1215);
  const name = me.name ? me.name.toUpperCase() : 'TRAVEL EDITION';
  fit(x, name, 800, 78, 600); x.fillText(name, w / 2, 1335);
  x.setTransform(1, 0, 0, 1, 0, 0);
  // Round the outer corners (spine is the top edge of the texture)
  x.globalCompositeOperation = 'destination-in'; x.beginPath(); x.roundRect(0, 0, PW, PH, [0, 0, 44, 44]); x.fill();
  x.globalCompositeOperation = 'source-over';
}

export function drawBoardingPass(c, me, trips) {
  const x = c.getContext('2d'), w = c.width, h = c.height;
  x.fillStyle = '#fbfcfc'; x.fillRect(0, 0, w, h);
  x.fillStyle = RED; x.fillRect(0, 0, w, 74);
  x.fillStyle = '#fff'; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.font = `700 50px ${DISPLAY}`; x.fillText('Boarding pass', 34, 55);
  plane(x, w - 60, 38, 50);
  x.fillStyle = INK;
  const from = me.home?.name || trips[0]?.place.name || 'Home', to = trips.at(-1)?.place.name || 'Anywhere';
  fit(x, from, 380, 110); x.fillText(from, 34, 205); fit(x, to, 380, 110); x.fillText(to, 520, 205);
  plane(x, 462, 172, 62);
  x.font = `400 26px ${TEXT}`; x.fillText(me.name || 'Passenger', 36, 275); x.fillText('Seat 1A, by the window', 520, 275);
  const r = rng('bar'); for (let i = 34; i < w - 40;) { const b = 2 + r() * 7; x.fillRect(i, 318, b, 80); i += b + 3 + r() * 6; }
}
