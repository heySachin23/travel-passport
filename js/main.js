import { loadPlaces, search, describe, countryName, countries, summarise, MONTHS, YEAR } from './places.js';
import { PassportScene } from './scene.js';
import { makeFilm, exportFilm } from './film.js';
import { loadDraft, saveDraft, clearDraft, readPhoto } from './store.js';

const $ = s => document.querySelector(s);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const S = { me: { name: '', age: '', home: null, extras: [], img: null, blob: null }, trips: [] };
let view = 'intro', editing = null, draft = {}, scene, film = null, exporting = null, videoFile = null, videoUrl = '';
const cam = { open: 0, spread: 0 };
const reveals = new Map(); // spread index -> progress; missing means fully revealed
let spreads = [{ type: 'id' }];

document.querySelectorAll('.year').forEach(e => { e.textContent = YEAR; });

/* ---------- Passport state ---------- */

function sync() {
  spreads = [{ type: 'id' }, ...S.trips.map((trip, order) => ({ type: 'trip', trip, order }))];
  if (view === 'finish') spreads.push({ type: 'final' });
  else if (view === 'trips') spreads.push({ type: 'blank', order: S.trips.length });
  cam.spread = Math.min(cam.spread, spreads.length - 1);
  scene.setData({ me: S.me, trips: S.trips, spreads });
  pager();
}
let saveTimer;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const { img, ...me } = S.me;
    saveDraft({ me, trips: S.trips.map(({ img: _, ...t }) => t) });
  }, 400);
}
function dropVideo() { videoFile = null; if (videoUrl) URL.revokeObjectURL(videoUrl); videoUrl = ''; }
function changed() { dropVideo(); sync(); persist(); }

/* ---------- Animation ---------- */

function tween(ms, step) {
  if (calm) { step(1); return Promise.resolve(); }
  return new Promise(res => {
    const t0 = performance.now();
    const f = () => { const t = Math.min(1, (performance.now() - t0) / ms); step(t); t < 1 ? requestAnimationFrame(f) : res(); };
    f();
  });
}
let queue = Promise.resolve(), pending = 0;
function run(fn) {
  pending++;
  queue = queue.then(fn).catch(e => console.error(e)).finally(() => { pending--; pager(); });
  return queue;
}
const openBook = to => run(async () => { const a = cam.open; if (a !== to) await tween(1500, t => { cam.open = a + (to - a) * t; }); });
const goTo = k => run(async () => {
  k = Math.max(0, Math.min(k, spreads.length - 1));
  while (cam.spread !== k) {
    const a = cam.spread, far = Math.abs(k - a), b = a + Math.sign(k - a);
    await tween(far > 2 ? 260 : 850, t => { cam.spread = a + (b - a) * t; });
    cam.spread = b; pager();
  }
});
const reveal = (k, ms = 3300) => run(async () => { await tween(ms, t => { reveals.set(k, t); }); reveals.delete(k); });

function pager() {
  const show = !film && !exporting && cam.open > .5 && spreads.length > 1 && view !== 'me';
  $('#pager').hidden = !show;
  const k = Math.round(cam.spread);
  $('#prev').disabled = k <= 0; $('#next').disabled = k >= spreads.length - 1;
  $('#pageLabel').textContent = `${k + 1}/${spreads.length}`;
  document.querySelectorAll('.trips li').forEach((li, i) => li.classList.toggle('current', i + 1 === k));
}

let lastW = 0, frameNo = 0, clock = 0, prevT = 0;
function stageRect() {
  const b = $('#stage').getBoundingClientRect(), W = innerWidth, H = innerHeight;
  return [b.left / W, b.top / H, b.width / W, b.height / H];
}
function size() { scene.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, 2)); lastW = `${innerWidth}x${innerHeight}`; }
function loop(now) {
  requestAnimationFrame(loop);
  if (exporting || document.hidden) { prevT = now; return; }
  const dt = Math.min(.1, (now - prevT) / 1000); prevT = now;
  if (!calm) clock += dt;
  if (lastW !== `${innerWidth}x${innerHeight}`) size();
  frameNo++;
  if (!film && !pending && frameNo % 2) return; // idle: only the light moves
  const rect = stageRect();
  if (film) {
    film.t += dt;
    if (film.t >= film.duration) { cam.open = 1; cam.spread = spreads.length - 1; film = null; pager(); }
    else { scene.apply({ ...film.state(film.t), rect }); scene.render(); return; }
  }
  scene.apply({ open: cam.open, spread: cam.spread, reveal: k => reveals.get(k) ?? 1, time: clock + 2, rect });
  scene.render();
}
function play() {
  if (calm) { cam.open = 1; cam.spread = spreads.length - 1; pager(); return; }
  run(async () => { film = { ...makeFilm(spreads), t: 0 }; pager(); });
}
function stopFilm() {
  if (!film) return;
  cam.open = 1; cam.spread = Math.round(film.state(film.t).spread); film = null; pager();
}

/* ---------- Views ---------- */

function show(v) {
  stopFilm();
  view = v; document.body.dataset.view = v;
  document.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== v; });
  $('#card').scrollTop = 0;
  if (matchMedia('(min-width: 761px)').matches) $(`[data-panel=${v}] h2`)?.focus({ preventScroll: true });
  sync();
}

function combo(input, onPick, onType, allowCustom) {
  const list = document.createElement('ul'); let opts = [], at = -1;
  list.id = input.id + 'List'; list.role = 'listbox'; list.hidden = true; list.setAttribute('aria-label', 'Matching places');
  input.after(list);
  input.setAttribute('role', 'combobox'); input.setAttribute('aria-controls', list.id); input.setAttribute('aria-expanded', 'false'); input.setAttribute('aria-autocomplete', 'list');
  const close = () => { list.hidden = true; at = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const mark = i => {
    at = i;
    [...list.children].forEach((li, j) => { li.setAttribute('aria-selected', j === i); if (j === i) { li.scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', li.id); } });
  };
  const pick = i => { const p = opts[i]; if (!p) return; input.value = p.name; close(); onPick(p); };
  input.addEventListener('input', () => {
    onType();
    const q = input.value.trim();
    opts = search(q);
    if (allowCustom && q.length > 1 && !opts.some(o => o.name.toLowerCase() === q.toLowerCase())) opts.push({ kind: 'custom', name: q });
    list.replaceChildren(...opts.map((p, i) => {
      const li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('small');
      li.id = `${list.id}-${i}`; li.role = 'option';
      b.textContent = p.name; s.textContent = p.kind === 'custom' ? 'Not listed? Add it as typed' : describe(p);
      li.append(b, s);
      li.addEventListener('pointerdown', e => e.preventDefault());
      li.addEventListener('click', () => pick(i));
      return li;
    }));
    list.hidden = !opts.length; input.setAttribute('aria-expanded', String(!!opts.length));
    if (opts.length) mark(0);
  });
  input.addEventListener('keydown', e => {
    if (list.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mark((at + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(at); }
    else if (e.key === 'Escape') close();
  });
  // Leaving the field accepts an exact match, so nobody has to know the list exists.
  input.addEventListener('blur', () => {
    if (!list.hidden) { const i = opts.findIndex(o => o.kind !== 'custom' && o.name.toLowerCase() === input.value.trim().toLowerCase()); if (i >= 0) pick(i); }
    close();
  });
}

function photoInput(input, thumb, text, error, onPhoto) {
  const take = async file => {
    if (!file) return;
    error.textContent = '';
    try { onPhoto(await readPhoto(file)); } catch (e) { error.textContent = e.message; }
  };
  input.addEventListener('change', () => { take(input.files[0]); input.value = ''; });
  const cell = input.closest('.cell');
  cell.addEventListener('dragover', e => { e.preventDefault(); cell.classList.add('drag'); });
  cell.addEventListener('dragleave', () => cell.classList.remove('drag'));
  cell.addEventListener('drop', e => { e.preventDefault(); cell.classList.remove('drag'); take(e.dataTransfer.files[0]); });
}
function setThumb(thumb, text, blob, empty) {
  if (thumb.dataset.url) URL.revokeObjectURL(thumb.dataset.url);
  const url = blob ? URL.createObjectURL(blob) : '';
  thumb.dataset.url = url; thumb.style.backgroundImage = url ? `url(${url})` : ''; thumb.classList.toggle('on', !!url);
  text.textContent = blob ? 'Change photo' : empty;
}

/* ---------- Identity ---------- */

const meThumb = b => setThumb($('#meThumb'), $('#mePhotoText'), b, 'Add your photo');
photoInput($('#mePhoto'), null, null, $('#meError'), ({ img, blob }) => { S.me.img = img; S.me.blob = blob; meThumb(blob); changed(); });
$('#name').addEventListener('input', e => { S.me.name = e.target.value.trim(); $('#meError').textContent = ''; changed(); });
$('#age').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, ''); S.me.age = e.target.value; changed(); });
combo($('#home'), p => { S.me.home = p; changed(); }, () => { if (S.me.home) { S.me.home = null; changed(); } }, false);

const IDEAS = [['Travel style', 'Always lost'], ['Snack of the year', 'Mango sticky rice'], ['Travels with', 'Too many chargers']];
function renderExtras() {
  $('#extras').replaceChildren(...S.me.extras.map((pair, i) => {
    const row = document.createElement('div'); row.className = 'extra';
    ['Detail', 'Answer'].forEach((name, j) => {
      const cell = document.createElement('div'), l = document.createElement('label'), inp = document.createElement('input');
      cell.className = 'cell'; l.textContent = name; l.htmlFor = inp.id = `ex${i}${j}`; inp.maxLength = j ? 28 : 22; inp.value = pair[j]; inp.placeholder = IDEAS[i][j];
      inp.addEventListener('input', () => { pair[j] = inp.value.trim(); changed(); });
      cell.append(l, inp); row.append(cell);
    });
    const x = document.createElement('button'); x.type = 'button'; x.className = 'remove'; x.textContent = '×'; x.setAttribute('aria-label', 'Remove this detail');
    x.addEventListener('click', () => { S.me.extras.splice(i, 1); renderExtras(); changed(); $('#addExtra').focus(); });
    row.append(x); return row;
  }));
  $('#addExtra').hidden = S.me.extras.length >= 3;
}
$('#addExtra').addEventListener('click', () => { S.me.extras.push([IDEAS[S.me.extras.length][0], '']); renderExtras(); $(`#ex${S.me.extras.length - 1}1`).focus(); });
$('#meForm').addEventListener('submit', e => {
  e.preventDefault();
  if (!S.me.name) { $('#meError').textContent = 'Add your name so we can print the passport.'; $('#name').focus(); return; }
  if ($('#home').value.trim() && !S.me.home) { $('#meError').textContent = 'Pick your home base from the list, or clear it.'; $('#home').focus(); return; }
  $('#meError').textContent = '';
  show('trips'); newTrip();
});

/* ---------- Trips ---------- */

MONTHS.forEach((m, i) => $('#month').add(new Option(m, i)));
const tripThumb = b => setThumb($('#tripThumb'), $('#tripPhotoText'), b, 'Add a photo from the trip');

function fillTrip(t) {
  draft = t ? { ...t } : {};
  $('#place').value = t?.place.name || ''; $('#month').value = t?.month ?? ''; $('#note').value = t?.note || '';
  $('#ccCell').hidden = t?.place.kind !== 'custom'; $('#cc').value = t?.place.cc || '';
  tripThumb(t?.blob); $('#tripError').textContent = '';
}
function newTrip(turn = true) {
  editing = null; fillTrip(null);
  $('#tripTitle').textContent = S.trips.length ? 'Where to next?' : 'Where did you go first?';
  $('#stampIt').textContent = 'Stamp it'; $('#cancelEdit').hidden = true;
  $('#stampIt').hidden = false;
  renderTrips();
  if (turn) goTo(S.trips.length + 1);
}
function editTrip(t) {
  editing = t; fillTrip(t);
  $('#tripTitle').textContent = `Edit ${t.place.name}`; $('#stampIt').textContent = 'Stamp it again'; $('#cancelEdit').hidden = false;
  goTo(S.trips.indexOf(t) + 1);
}
combo($('#place'), p => {
  $('#tripError').textContent = '';
  if (p.kind === 'custom') { draft.place = { kind: 'custom', name: p.name, cc: '' }; $('#ccCell').hidden = false; $('#cc').value = ''; $('#cc').focus(); }
  else { draft.place = p; $('#ccCell').hidden = true; }
}, () => { draft.place = null; $('#ccCell').hidden = true; }, true);
$('#cc').addEventListener('change', e => {
  const c = countries[e.target.value]; // the capital stands in for a place we cannot locate
  if (c && draft.place) draft.place = { ...draft.place, cc: e.target.value, region: '', lat: c.lat, lon: c.lon };
});
photoInput($('#tripPhoto'), null, null, $('#tripError'), ({ img, blob }) => { draft.img = img; draft.blob = blob; tripThumb(blob); });

$('#tripForm').addEventListener('submit', e => {
  e.preventDefault();
  if (pending) return;
  if (!draft.place) { $('#tripError').textContent = 'Choose a city or country from the list.'; $('#place').focus(); return; }
  if (!draft.place.cc) { $('#tripError').textContent = 'Choose which country it is in.'; $('#cc').focus(); return; }
  if (!editing && S.trips.length >= 24) { $('#tripError').textContent = 'This passport is full at 24 trips. Remove one to add another.'; return; }
  const m = $('#month').value, t = { id: editing?.id || crypto.randomUUID?.() || String(Date.now()), place: draft.place, month: m === '' ? null : +m, note: $('#note').value.trim(), img: draft.img || null, blob: draft.blob || null };
  const at = editing ? S.trips.indexOf(editing) : S.trips.length;
  S.trips[at] = t;
  reveals.set(at + 1, 0);
  changed(); renderTrips();
  $('#stampIt').disabled = true;
  document.activeElement?.blur();
  goTo(at + 1); reveal(at + 1);
  run(() => tween(900, () => {})).then(() => { $('#stampIt').disabled = false; if (view === 'trips') newTrip(); });
});
$('#cancelEdit').addEventListener('click', () => newTrip());

function renderTrips() {
  $('#tripList').replaceChildren(...S.trips.map((t, i) => {
    const li = document.createElement('li'), open = document.createElement('button'), b = document.createElement('b');
    open.type = 'button'; open.className = 'open'; b.textContent = t.place.name;
    open.append(b, [t.month != null ? MONTHS[t.month] : '', t.place.kind === 'country' ? '' : countryName(t.place.cc)].filter(Boolean).join(', ') || 'Country');
    open.setAttribute('aria-label', `Edit ${t.place.name}`);
    open.addEventListener('click', () => { if (!pending) editTrip(t); });
    const mini = (txt, label, fn, off) => { const x = document.createElement('button'); x.type = 'button'; x.className = 'mini'; x.textContent = txt; x.setAttribute('aria-label', label); x.disabled = off; x.addEventListener('click', () => { if (!pending) fn(); }); return x; };
    li.append(open,
      mini('↑', `Move ${t.place.name} earlier`, () => { S.trips.splice(i - 1, 0, ...S.trips.splice(i, 1)); changed(); renderTrips(); }, i === 0),
      mini('×', `Remove ${t.place.name}`, () => { S.trips.splice(i, 1); changed(); newTrip(); }, false));
    return li;
  }));
  $('#finish').hidden = !S.trips.length;
  pager();
}
$('#backMe').addEventListener('click', () => { if (pending) return; show('me'); goTo(0); });
$('#finish').addEventListener('click', () => { if (!pending) { toFinish(); play(); } });

/* ---------- Finish ---------- */

function toFinish() {
  show('finish');
  const s = summarise(S.me, S.trips), n = (v, a, b) => `${v} ${v === 1 ? a : b}`;
  $('#summary').textContent = `${n(s.places, 'place', 'places')} in ${n(s.countries, 'country', 'countries')}${s.dist ? `, ${s.dist.toLocaleString('en-US')} km in a straight line` : ''}.`;
  videoUI('idle');
}
function videoUI(st) {
  $('#makeVideo').hidden = st !== 'idle'; $('#progress').hidden = st !== 'busy'; $('#ready').hidden = st !== 'ready';
  document.querySelectorAll('[data-panel=finish] .row button, #reset, .formats input').forEach(b => { b.disabled = st === 'busy'; });
}
document.querySelectorAll('[name=fmt]').forEach(r => r.addEventListener('change', () => { dropVideo(); videoUI('idle'); }));
$('#makeVideo').addEventListener('click', async () => {
  stopFilm(); await queue;
  const story = $('[name=fmt]:checked').value === 'story';
  $('#videoError').textContent = ''; exporting = new AbortController(); videoUI('busy'); pager();
  const progress = p => { $('.bar i').style.transform = `scaleX(${p})`; $('#pct').textContent = `Creating video, ${Math.round(p * 100)}%`; };
  progress(0);
  const el = $('#gl'); placeExport(el, story);
  try {
    dropVideo();
    videoFile = await exportFilm(scene, spreads, { width: 1080, height: story ? 1920 : 1080, onProgress: progress, signal: exporting.signal });
    videoUrl = URL.createObjectURL(videoFile);
    $('#saveVideo').href = videoUrl; $('#saveVideo').download = videoFile.name;
    $('#shareVideo').hidden = !navigator.canShare?.({ files: [videoFile] });
    videoUI('ready');
  } catch (e) {
    videoUI('idle');
    if (e.name !== 'AbortError') { console.error(e); $('#videoError').textContent = e.message === 'unsupported' ? "This browser can't create videos. Open this page in Chrome or Safari." : "The video couldn't be created. Close other tabs and try again."; }
  } finally {
    exporting = null; el.removeAttribute('style'); el.classList.remove('exporting');
    cam.open = 1; cam.spread = spreads.length - 1; size(); pager();
  }
});
function placeExport(el) {
  const b = $('#stage').getBoundingClientRect();
  el.classList.add('exporting');
  Object.assign(el.style, { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px', right: 'auto', bottom: 'auto' });
}
$('#cancelVideo').addEventListener('click', () => exporting?.abort());
$('#shareVideo').addEventListener('click', async () => {
  try { await navigator.share({ files: [videoFile], title: `My ${YEAR} travel passport` }); }
  catch (e) { if (e.name !== 'AbortError') $('#videoError').textContent = "Sharing didn't work here. Save the video and post it from your gallery."; }
});
$('#replay').addEventListener('click', () => { stopFilm(); play(); });
$('#saveImage').addEventListener('click', async () => {
  stopFilm(); await queue;
  scene.resize(1080, 1350, 1);
  scene.apply({ open: 1, spread: cam.spread, reveal: () => 1, time: clock + 2, pad: 1.05 }); scene.render();
  const done = new Promise(r => $('#gl').toBlob(r, 'image/png'));
  size();
  const url = URL.createObjectURL(await done), a = Object.assign(document.createElement('a'), { href: url, download: `travel-passport-${YEAR}.png` });
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
});
$('#addMore').addEventListener('click', () => { show('trips'); newTrip(); });
$('#reset').addEventListener('click', async () => {
  if (!confirm('Start a new passport? This deletes your trips and photos from this browser.')) return;
  clearTimeout(saveTimer); await clearDraft(); location.reload();
});

/* ---------- Page turning ---------- */

const step = d => { if (film) { stopFilm(); return; } if (!pending && !$('#pager').hidden) goTo(Math.round(cam.spread) + d); };
$('#prev').addEventListener('click', () => step(-1));
$('#next').addEventListener('click', () => step(1));
addEventListener('keydown', e => {
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') step(1);
  if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') step(-1);
});
let grab = null;
$('#stage').addEventListener('pointerdown', e => { if (!e.target.closest('button')) grab = [e.clientX, e.clientY]; });
addEventListener('pointerup', e => {
  if (!grab) return;
  const dx = e.clientX - grab[0], dy = e.clientY - grab[1]; grab = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 30) return;
  step((Math.abs(dy) > Math.abs(dx) ? dy : dx) < 0 ? 1 : -1);
});

/* ---------- Start ---------- */

$('#start').addEventListener('click', () => {
  openBook(1);
  if (S.trips.length) { show('trips'); newTrip(); } else show('me');
});

async function boot() {
  try { scene = new PassportScene($('#gl')); }
  catch (e) { console.error(e); return fatal("Your browser couldn't start 3D graphics. Try a recent version of Chrome, Safari or Firefox."); }
  try {
    await Promise.all([loadPlaces(), ...['600 40px "Barlow Condensed"', '700 40px "Barlow Condensed"', '800 40px "Barlow Condensed"', '400 40px B612', '400 40px "B612 Mono"', '400 40px "Reenie Beanie"'].map(f => document.fonts.load(f)),
      document.fonts.load('700 40px "Barlow Condensed"', 'ł'), document.fonts.load('800 40px "Barlow Condensed"', 'ł')]);
  } catch (e) { console.error(e); return fatal("The place list didn't load. Check your connection and refresh."); }
  $('#cc').append(new Option('Choose a country', ''), ...Object.entries(countries).filter(([, c]) => c.lat !== undefined).sort((a, b) => a[1].n.localeCompare(b[1].n)).map(([k, c]) => new Option(c.n, k)));
  const d = await loadDraft();
  if (d?.me) {
    const revive = async b => { try { return b ? (await readPhoto(b)).img : null; } catch { return null; } };
    Object.assign(S.me, d.me, { img: await revive(d.me.blob) });
    S.trips = await Promise.all(d.trips.map(async t => ({ ...t, img: await revive(t.blob) })));
    $('#name').value = S.me.name; $('#age').value = S.me.age; $('#home').value = S.me.home?.name || ''; meThumb(S.me.blob);
    if (S.me.name) $('#start').textContent = 'Continue my passport';
  }
  renderExtras(); renderTrips(); size(); sync();
  requestAnimationFrame(loop);
  document.body.dataset.ready = '1';
}
function fatal(msg) { const p = document.createElement('p'); p.className = 'fatal'; p.setAttribute('role', 'alert'); p.textContent = msg; document.body.append(p); }
boot();
