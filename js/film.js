// The shareable film: a pure function of time, so playback and export are identical.
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';

export function makeFilm(spreads) {
  const trips = spreads.filter(s => s.type === 'trip').length;
  const COVER = 1.3, OPEN = 1.5, ID = 2, FINAL = 5;
  // Long lists play faster so the film stays shareable
  const per = Math.max(1.55, Math.min(3.9, 34 / trips)), FLIP = Math.min(.95, per * .3), TRIP = per - FLIP;
  const firstFlip = COVER + OPEN + ID, duration = firstFlip + trips * per + FLIP + FINAL;
  const startOf = k => firstFlip + (k - 1) * per + FLIP; // when spread k is flat
  const state = t => {
    const open = (t - COVER) / OPEN;
    let spread = 0;
    for (let k = 1; k < spreads.length; k++) spread += Math.min(1, Math.max(0, (t - (startOf(k) - FLIP)) / FLIP));
    return {
      open: Math.min(1, Math.max(0, open)), spread, time: t + 2,
      reveal: k => k === 0 ? 1 : Math.min(1, Math.max(0, (t - startOf(k)) / (k === spreads.length - 1 ? 3.2 : TRIP * .86))),
    };
  };
  return { duration, state };
}

async function pickCodec(width, height, fps) {
  if (!('VideoEncoder' in window)) return null;
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
    const c = { codec, width, height, framerate: fps, bitrate: 6.5e6 };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch { /* try next */ }
  }
  return null;
}

export async function exportFilm(scene, spreads, { width, height, onProgress, signal }) {
  const film = makeFilm(spreads), el = scene.r.domElement, fps = 30, total = Math.ceil(film.duration * fps);
  const draw = t => { scene.apply({ ...film.state(t), pad: 1.05 }); scene.render(); };
  const check = () => { if (signal.aborted) throw new DOMException('Cancelled', 'AbortError'); };
  scene.resize(width, height, 1);
  const config = await pickCodec(width, height, fps);
  if (config) {
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({ target, video: { codec: 'avc', width, height, frameRate: fps }, fastStart: 'in-memory' });
    let failed = null;
    const enc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: e => { failed = e; } });
    try {
      enc.configure(config);
      for (let i = 0; i < total; i++) {
        check(); if (failed) throw failed;
        draw(i / fps);
        const f = new VideoFrame(el, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
        enc.encode(f, { keyFrame: i % 60 === 0 }); f.close();
        onProgress((i + 1) / total);
        do { await new Promise(r => setTimeout(r)); } while (enc.encodeQueueSize > 6 && !failed);
      }
      await enc.flush(); if (failed) throw failed;
    } finally { if (enc.state !== 'closed') enc.close(); }
    muxer.finalize();
    return new File([target.buffer], 'travel-passport.mp4', { type: 'video/mp4' });
  }
  // Older browsers: record in real time
  const type = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => window.MediaRecorder?.isTypeSupported(t));
  if (!type) throw new Error('unsupported');
  draw(0);
  const stream = el.captureStream(fps), rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 9e6 }), parts = [];
  rec.ondataavailable = e => parts.push(e.data);
  const stopped = new Promise(r => { rec.onstop = r; });
  rec.start();
  const t0 = performance.now();
  try {
    await new Promise((res, rej) => {
      const step = () => {
        const t = (performance.now() - t0) / 1000;
        if (signal.aborted) return rej(new DOMException('Cancelled', 'AbortError'));
        draw(Math.min(t, film.duration)); onProgress(Math.min(1, t / film.duration));
        t < film.duration ? requestAnimationFrame(step) : res();
      };
      step();
    });
  } finally { rec.stop(); await stopped; stream.getTracks().forEach(t => t.stop()); }
  const mime = type.split(';')[0];
  return new File([new Blob(parts, { type: mime })], `travel-passport.${mime.split('/')[1]}`, { type: mime });
}
