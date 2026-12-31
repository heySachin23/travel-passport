import * as THREE from 'three';
import { canvas, rng } from './stamps.js';
import { PW, PH, drawPage, drawKey, drawCover, drawBoardingPass, printFor, PHOTO_LANDS, STAMP_HITS } from './pages.js';

const W = 1.25, H = .88, SEG = 44, BLOCK = .035;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
export const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const outCubic = t => 1 - (1 - clamp(t)) ** 3;

// Cabin-window light: soft rounded panes that slide over everything on the tray.
const light = { uTime: { value: 0 } };
function sunlit(mat) {
  mat.onBeforeCompile = s => {
    s.uniforms.uTime = light.uTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWp; uniform float uTime;
      float pane(vec2 p) {
        vec2 q = abs(p) - vec2(.36, .62) + .34;
        float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .34;
        return smoothstep(.045, -.035, d);
      }`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        vec2 lp = vWp.xy + vWp.z * vec2(.5, -.35);
        lp = mat2(.94, .34, -.34, .94) * lp;
        lp.x += lp.y * .18 + uTime * .06 + .1; lp.y += sin(uTime * .22) * .16 - .08;
        lp.x = mod(lp.x + .56, 1.12) - .56;
        gl_FragColor.rgb *= mix(vec3(.83, .86, .91), vec3(1.13, 1.075, 1.03), pane(lp));`);
  };
  mat.customProgramCacheKey = () => 'sunlit';
  return mat;
}
const paperMat = (o = {}) => sunlit(new THREE.MeshStandardMaterial({ roughness: .92, ...o }));

function tex(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function roundedBoard(w, h, r, depth, color) {
  // Spans y -h..0, square at the spine
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, -h + r); s.quadraticCurveTo(w / 2, -h, w / 2 - r, -h);
  s.lineTo(-w / 2 + r, -h); s.quadraticCurveTo(-w / 2, -h, -w / 2, -h + r); s.closePath();
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }), paperMat({ color, roughness: .7 }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** A page that bends. Front and back share positions but have their own UVs. */
function leafGeometry() {
  const n = (SEG + 1) * 2, pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3), nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
  const f = new Float32Array(n * 2), b = new Float32Array(n * 2), idx = [];
  for (let i = 0; i <= SEG; i++) for (let j = 0; j < 2; j++) {
    const k = i * 2 + j; f[k * 2] = b[k * 2] = j; f[k * 2 + 1] = 1 - i / SEG; b[k * 2 + 1] = i / SEG;
  }
  for (let i = 0; i < SEG; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const make = uv => { const g = new THREE.BufferGeometry(); g.setAttribute('position', pos); g.setAttribute('normal', nor); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); return g; };
  const bend = (p, lag) => {
    let y = 0, z = 0;
    for (let i = 0; i <= SEG; i++) {
      const d = i / SEG, a = Math.PI * smooth(p * (1 + lag) - lag * (1 - d));
      if (i) { y -= Math.cos(a) * H / SEG; z += Math.sin(a) * H / SEG; }
      for (let j = 0; j < 2; j++) { pos.setXYZ(i * 2 + j, (j - .5) * W, y, z); nor.setXYZ(i * 2 + j, 0, Math.sin(a), Math.cos(a)); }
    }
    pos.needsUpdate = nor.needsUpdate = true;
  };
  bend(0, 0);
  return { front: make(f), back: make(b), bend };
}

export class PassportScene {
  constructor(el) {
    this.r = new THREE.WebGLRenderer({ canvas: el, antialias: true });
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#8fa3ad');
    this.cam = new THREE.PerspectiveCamera(26, 1, .1, 40);
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#dfe6ea', 1.75));
    const sun = new THREE.DirectionalLight('#fff4e2', 1.75);
    sun.position.set(-1.7, 2, 4.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -1.7, right: 1.7, top: 1.7, bottom: -1.7, near: 1, far: 9 });
    sun.shadow.radius = 5; sun.shadow.bias = -.0006; sun.shadow.normalBias = .012;
    this.scene.add(sun);
    this.data = { me: { extras: [] }, trips: [], spreads: [{ type: 'id' }] };
    this.version = 0;
    this.faces = Array.from({ length: 6 }, () => { const c = canvas(PW, PH); return { c, t: tex(c), id: '', key: '', used: 0 }; });
    this.tick = 0;
    this.buildTray(); this.buildBook(); this.buildStamp();
  }

  buildTray() {
    const c = canvas(2048, 2048), x = c.getContext('2d'), r = rng('tray');
    x.fillStyle = '#a9bac2'; x.fillRect(0, 0, 2048, 2048);
    const inset = (a, b, w, h, q, fill) => {
      x.save(); x.shadowColor = 'rgba(255,255,255,.75)'; x.shadowOffsetY = 7; x.shadowBlur = 5; x.fillStyle = '#8499a3'; x.beginPath(); x.roundRect(a, b, w, h, q); x.fill(); x.restore();
      x.fillStyle = fill; x.beginPath(); x.roundRect(a + 7, b + 9, w - 14, h - 14, q - 8); x.fill();
    };
    inset(190, 420, 1668, 1230, 120, '#b3c3ca');
    inset(1540, 500, 236, 236, 118, '#a5b6be');
    for (let i = 0; i < 26000; i++) { x.fillStyle = r() > .5 ? 'rgba(255,255,255,.16)' : 'rgba(50,70,85,.12)'; x.fillRect(r() * 2048, r() * 2048, 2, 2); }
    const tray = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), paperMat({ map: tex(c), roughness: .6 }));
    tray.receiveShadow = true; this.scene.add(tray);
    const far = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), paperMat({ color: '#a9bac2' })); far.position.z = -.01; this.scene.add(far);
    this.passC = canvas(1000, 420); this.passT = tex(this.passC);
    const pass = new THREE.Mesh(new THREE.PlaneGeometry(1.16, .487), paperMat({ map: this.passT }));
    pass.position.set(.06, .8, .006); pass.rotation.z = -.11; pass.castShadow = pass.receiveShadow = true; this.scene.add(pass);
  }

  buildBook() {
    const B = .028, red = '#5c1222', book = this.book = new THREE.Group();
    const back = roundedBoard(W + B * 2, H + B, .05, .014, red); back.position.set(0, 0, .002);
    const block = roundedBoard(W, H, .037, BLOCK - .004, '#e9edf0'); block.position.z = .016;
    book.add(back, block);
    this.leaf = leafGeometry();
    const flat = leafGeometry();
    const face = (geo, side) => { const m = new THREE.Mesh(geo, paperMat({ side, alphaTest: .5, map: this.faces[0].t, shadowSide: THREE.DoubleSide })); m.receiveShadow = true; return m; };
    this.bottom = face(flat.front, THREE.FrontSide); this.bottom.position.z = BLOCK + .014;
    this.turnF = face(this.leaf.front, THREE.FrontSide); this.turnB = face(this.leaf.back, THREE.BackSide);
    this.turnF.castShadow = true;
    this.turn = new THREE.Group(); this.turn.add(this.turnF, this.turnB); this.turn.position.z = BLOCK + .018;
    this.turnF.frustumCulled = this.turnB.frustumCulled = false;
    // Cover swings around the spine; the page on its inside is the top half of the open spread.
    this.cover = new THREE.Group(); this.cover.position.z = BLOCK + .02;
    const board = roundedBoard(W + B * 2, H + B, .05, .014, red); this.cover.add(board);
    this.coverC = canvas(PW, PH); this.coverT = tex(this.coverC);
    const art = new THREE.Mesh(new THREE.PlaneGeometry(W + B * 2, H + B), paperMat({ map: this.coverT, alphaTest: .5, roughness: .58 }));
    art.position.set(0, -(H + B) / 2, .0155); art.receiveShadow = true; this.cover.add(art);
    this.top = face(flat.back, THREE.BackSide); this.top.position.z = -.004; this.cover.add(this.top);
    book.add(this.bottom, this.turn, this.cover);
    this.print = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), paperMat({ side: THREE.DoubleSide })); this.print.castShadow = true;
    this.printT = null; book.add(this.print);
    this.pivot = new THREE.Group(); this.pivot.add(book); this.scene.add(this.pivot);
  }

  buildStamp() {
    const g = this.tool = new THREE.Group();
    const lathe = (pts, color, rough) => { const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), 48), paperMat({ color, roughness: rough })); m.rotation.x = Math.PI / 2; m.castShadow = true; g.add(m); };
    lathe([[0, 0], [.235, 0], [.235, .03], [0, .03]], '#23262e', .9);
    lathe([[0, .03], [.25, .03], [.255, .045], [.25, .085], [.2, .105], [.07, .14], [.048, .2], [.05, .28], [.085, .33], [.1, .385], [.088, .435], [.05, .465], [0, .472]], '#b8793f', .45);
    lathe([[.2505, .05], [.2575, .053], [.2575, .068], [.2505, .071]], '#e4412b', .5);
    g.scale.set(1.2, 1.2, 1.05); this.book.add(g);
  }

  /** Call after any edit to the traveller, trips or list of spreads. */
  setData(data) {
    this.data = data; this.version++;
    drawCover(this.coverC, data.me); this.coverT.needsUpdate = true;
    drawBoardingPass(this.passC, data.me, data.trips); this.passT.needsUpdate = true;
  }

  face(k, half, r) {
    const s = this.data.spreads[k]; if (!s) return this.faces[0].t;
    const id = `${k}:${half}`, key = `${this.version}|${drawKey(s, r)}`;
    let f = this.faces.find(q => q.id === id) || this.faces.reduce((a, b) => a.used <= b.used ? a : b);
    f.used = ++this.tick;
    if (f.id !== id || f.key !== key) {
      drawPage(f.c, half, s, this.data.me, this.data.trips, r);
      f.id = id; f.key = key; f.t.needsUpdate = true;
    }
    return f.t;
  }

  /** st: { open 0..1, spread float, reveal(k) -> 0..1, time, rect?, close? } */
  apply(st) {
    const last = this.data.spreads.length - 1, pos = clamp(st.spread, 0, last), k = Math.min(Math.floor(pos + 1e-6), last), p = clamp(pos - k);
    light.uTime.value = st.time;
    const open = smooth(st.open), swing = smooth((st.open - .12) / .88);
    this.cover.rotation.x = -Math.PI * swing;
    this.cover.position.z = mix(BLOCK + .02, .02, swing);
    this.top.material.map = this.face(k, 0, st.reveal(k));
    this.top.position.z = mix(-.002, -(BLOCK * .8 * clamp(k / 6, .2, 1)), swing);
    if (p > .0005) {
      this.turn.visible = true;
      this.leaf.bend(p, .55);
      this.turnF.material.map = this.face(k, 1, st.reveal(k));
      this.turnB.material.map = this.face(k + 1, 0, st.reveal(k + 1));
      this.bottom.material.map = this.face(k + 1, 1, st.reveal(k + 1));
    } else {
      this.turn.visible = false;
      this.bottom.material.map = this.face(k, 1, st.reveal(k));
    }
    // Reading position has the spine on top; the closed book lies upright with the spine on the left.
    const turn = 1 - smooth(st.open / .8);
    this.pivot.rotation.z = Math.PI / 2 * turn;
    this.book.position.y = H / 2 * (1 - open);

    const s = this.data.spreads[k], r = st.reveal(k), live = s?.type === 'trip' && p < .001 && st.open > .99;
    let kick = 0;
    this.print.visible = live && r > .001 && r < PHOTO_LANDS;
    this.tool.visible = live && r > .5 && r < .88;
    if (live) {
      const pr = printFor(s.trip), wx = q => (q / PW - .5) * W, wy = q => (PH - q) / PH * H;
      if (this.print.visible) {
        if (this.printSrc !== pr) {
          this.printT?.dispose(); this.printT = tex(pr.canvas); this.print.material.map = this.printT; this.print.material.needsUpdate = true; this.printSrc = pr;
        }
        const t = outCubic(r / PHOTO_LANDS), q = 1 - t;
        this.print.scale.set(pr.w / PW * W, pr.h / PH * H, 1);
        this.print.position.set(wx(pr.cx) + q * .5, wy(pr.cy) - q * 1.5, .06 + q * .75);
        this.print.rotation.set(-q * .7, q * .35, -pr.angle - q * .7);
      }
      if (this.tool.visible) {
        const down = clamp((r - .5) / (STAMP_HITS - .5)) ** 2.4, up = smooth((r - STAMP_HITS - .035) / .17), z = 1 - down + up;
        const zz = r < STAMP_HITS ? 1 - down : up;
        this.tool.position.set(wx(pr.stamp[0]) + zz * .55, wy(pr.stamp[1]) - zz * .75, BLOCK + .02 + zz * 1.35);
        this.tool.rotation.set(zz * .3, zz * .25, 0);
      }
      if (r >= STAMP_HITS && r < .86) kick = Math.exp(-(r - STAMP_HITS) * 34) * Math.cos((r - STAMP_HITS) * 130);
    }
    this.frame(st, open, kick, live ? r : 0);
  }

  frame(st, open, kick, r) {
    const size = this.r.getDrawingBufferSize(new THREE.Vector2()), R = st.rect || [0, 0, 1, 1];
    const rw = size.x * R[2], rh = size.y * R[3];
    const w = mix(.98, W + .06, open), h = mix(1.42, H * 2 + .1, open), tan = Math.tan(this.cam.fov * Math.PI / 360);
    const pad = st.pad || 1.07;
    let dist = Math.max(h * pad / 2 / (tan * R[3]), w * pad / 2 / (tan * rw / size.y));
    dist *= 1 - .035 * smooth((r - .3) / .3) * (1 - smooth((r - .78) / .2)) + kick * .012;
    const tilt = .2 - .06 * open, sway = Math.sin(st.time * .3) * .025;
    const cy = 0;
    this.cam.position.set(Math.sin(sway) * dist, cy - Math.sin(tilt) * dist, Math.cos(tilt) * dist);
    this.cam.up.set(0, 1, 0); this.cam.lookAt(kick * .006, cy + kick * .008, 0);
    this.cam.aspect = size.x / size.y;
    this.cam.setViewOffset(size.x, size.y, size.x / 2 - (R[0] * size.x + rw / 2), size.y / 2 - (R[1] * size.y + rh / 2), size.x, size.y);
  }

  resize(w, h, dpr) { this.r.setPixelRatio(dpr); this.r.setSize(w, h, false); }
  render() { this.r.render(this.scene, this.cam); }
}
