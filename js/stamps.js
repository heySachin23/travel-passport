import { countryName, countries, MONTHS, YEAR } from './places.js';

export const DISPLAY = '"Barlow Condensed", "Arial Narrow", sans-serif';
export const TEXT = 'B612, Verdana, sans-serif';
export const MONO = '"B612 Mono", monospace';

export function rng(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

export const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

export function fit(ctx, text, max, size, weight = 800, family = DISPLAY) {
  ctx.font = `${weight} ${size}px ${family}`;
  const w = ctx.measureText(text).width;
  if (w > max) { size *= max / w; ctx.font = `${weight} ${size}px ${family}`; }
  return size;
}

export function plane(ctx, x, y, s, a = 0) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(a); ctx.scale(s, s);
  ctx.beginPath(); // points right, unit length about 1
  ctx.moveTo(.5, 0); ctx.quadraticCurveTo(.46, -.06, .34, -.06); ctx.lineTo(.12, -.06); ctx.lineTo(-.1, -.44); ctx.lineTo(-.2, -.44);
  ctx.lineTo(-.09, -.06); ctx.lineTo(-.32, -.05); ctx.lineTo(-.42, -.18); ctx.lineTo(-.5, -.18); ctx.lineTo(-.44, 0);
  ctx.lineTo(-.5, .18); ctx.lineTo(-.42, .18); ctx.lineTo(-.32, .05); ctx.lineTo(-.09, .06); ctx.lineTo(-.2, .44); ctx.lineTo(-.1, .44);
  ctx.lineTo(.12, .06); ctx.lineTo(.34, .06); ctx.quadraticCurveTo(.46, .06, .5, 0);
  ctx.fill();
  ctx.restore();
}

function arcText(ctx, text, r, mid, flip) {
  const gap = 6, widths = [...text].map(c => ctx.measureText(c).width + gap);
  const total = widths.reduce((a, b) => a + b, 0) / r;
  let a = flip ? mid + total / 2 : mid - total / 2;
  [...text].forEach((c, i) => {
    const w = widths[i] / r;
    a += (flip ? -1 : 1) * w / 2;
    ctx.save();
    ctx.rotate(a); ctx.translate(r, 0); ctx.rotate(flip ? -Math.PI / 2 : Math.PI / 2);
    ctx.fillText(c, 0, 0);
    ctx.restore();
    a += (flip ? -1 : 1) * w / 2;
  });
}

const INKS = ['#1c3fd0', '#d3301c', '#007a58', '#7424b8', '#c01468', '#0a6d94'];
const SIZE = 760;
const cache = new Map();

export function stampFor(trip, order) {
  const p = trip.place, key = [p.name, p.cc, trip.month, order].join('|');
  if (cache.has(key)) return cache.get(key);
  const rand = rng(p.name + p.cc);
  const c = canvas(SIZE, SIZE), x = c.getContext('2d');
  const ink = INKS[(Math.floor(rand() * 6) + order) % 6];
  const shape = (Math.floor(rand() * 6) + order) % 6;
  const date = (trip.month != null ? MONTHS[trip.month] + ' ' : '') + YEAR;
  const country = countryName(p.cc).toUpperCase();
  const place = p.name.toUpperCase();
  x.translate(SIZE / 2, SIZE / 2);
  x.fillStyle = x.strokeStyle = ink;
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';

  if (shape < 3) {
    const R = 330;
    x.lineWidth = 15; x.beginPath();
    if (shape === 1) {
      for (let i = 0; i <= 360; i++) { const a = i * Math.PI / 180, r = R + 9 * Math.cos(a * 26); x.lineTo(r * Math.cos(a), r * Math.sin(a)); }
    } else x.arc(0, 0, R, 0, 7);
    x.stroke();
    x.lineWidth = 5; x.beginPath(); x.arc(0, 0, 222, 0, 7); x.stroke();
    let s = 66; x.font = `700 ${s}px ${DISPLAY}`;
    const len = x.measureText(country).width + country.length * 6;
    if (len > 640) { s *= 640 / len; x.font = `700 ${s}px ${DISPLAY}`; }
    arcText(x, country, 272, -Math.PI / 2, false);
    x.font = `700 48px ${DISPLAY}`;
    arcText(x, shape === 2 ? 'ARRIVAL' : 'ENTRY', 272, Math.PI / 2, true);
    for (const a of [.32, Math.PI - .32]) plane(x, 272 * Math.cos(a), 272 * Math.sin(a), 48, a - Math.PI / 2);
    x.fillRect(-372, -72, 744, 144);
    x.globalCompositeOperation = 'destination-out';
    fit(x, place, 690, 128); x.fillText(place, 0, 8);
    x.globalCompositeOperation = 'source-over';
    x.font = `700 74px ${DISPLAY}`; x.fillText(date.toUpperCase(), 0, 124);
    plane(x, 0, -134, 104, -.35);
  } else {
    const w = 700, h = shape === 4 ? 520 : 470, t = -h / 2;
    const path = (i) => {
      const a = w / 2 - i, b = h / 2 - i;
      x.beginPath();
      if (shape === 3) x.roundRect(-a, -b, 2 * a, 2 * b, 34 - i / 2);
      else if (shape === 4) { const k = 120 - i * .4; [[-a + k, -b], [a - k, -b], [a, 0], [a - k, b], [-a + k, b], [-a, 0]].forEach(q => x.lineTo(...q)); x.closePath(); }
      else { const k = 70 - i * .5; [[-a + k, -b], [a - k, -b], [a, -b + k], [a, b - k], [a - k, b], [-a + k, b], [-a, b - k], [-a, -b + k]].forEach(q => x.lineTo(...q)); x.closePath(); }
    };
    x.lineWidth = 15; path(8); x.stroke();
    x.lineWidth = 4; path(28); x.stroke();
    x.save(); path(28); x.clip(); x.fillRect(-w / 2, t + 28, w, 104); x.restore();
    x.globalCompositeOperation = 'destination-out';
    fit(x, country, shape === 4 ? 400 : 560, 76, 700); x.fillText(country, 0, t + 85);
    x.globalCompositeOperation = 'source-over';
    fit(x, place, shape === 4 ? 560 : 600, 176); x.fillText(place, 0, shape === 4 ? 4 : 12);
    x.font = `700 72px ${DISPLAY}`;
    x.fillText(date.toUpperCase(), 42, h / 2 - 88);
    plane(x, 42 - x.measureText(date.toUpperCase()).width / 2 - 62, h / 2 - 92, 74, -.3);
  }

  // Uneven ink: small voids plus one side that did not press fully.
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 2600; i++) {
    x.globalAlpha = .25 + rand() * .6;
    x.beginPath(); x.arc(rand() * SIZE, rand() * SIZE, rand() ** 3 * 4.2 + .4, 0, 7); x.fill();
  }
  x.globalAlpha = 1;
  const a = rand() * 6.28, g = x.createLinearGradient(380 + 380 * Math.cos(a), 380 + 380 * Math.sin(a), 380, 380);
  g.addColorStop(0, 'rgba(0,0,0,.42)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, SIZE, SIZE);

  // A paler copy for the part that lands on a dark photo, so it stays readable.
  const pale = canvas(SIZE, SIZE), y = pale.getContext('2d');
  y.drawImage(c, 0, 0); y.globalCompositeOperation = 'source-in';
  y.fillStyle = '#fff6e6'; y.fillRect(0, 0, SIZE, SIZE);
  const out = { canvas: c, pale, ink, angle: (rand() - .5) * .42, size: SIZE };
  if (cache.size > 80) cache.clear();
  cache.set(key, out);
  return out;
}

export const alpha3 = cc => countries[cc]?.a3 || 'XXX';
