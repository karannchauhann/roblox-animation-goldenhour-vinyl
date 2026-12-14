import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORDS, CHUNKS, ENV, AUDIO_DUR } from './data.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
// film.html?look=toon -> the original flat toon look with outlines; default is the "Vinyl Golden Hour" look.
// film.html?scale=1 -> render at 720x1280 (fast previews); default 1.5 = 1080x1920.
const QS = new URLSearchParams(location.search), TOON = QS.get('look') === 'toon', RS = +(QS.get('scale') || 1.5);
let T = 0;

const W = 720, H = 1280, V3 = THREE.Vector3, PI = Math.PI;
const out = document.getElementById('out'), octx = out.getContext('2d');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W * RS, H * RS); renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, W / H, 0.1, 700);
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// ---------- look ----------
const grad = (() => { const t = new THREE.DataTexture(new Uint8Array([95, 165, 225, 255]), 4, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; })();
const mc = {}; const toonMat = c => mc[c] ??= new THREE.MeshToonMaterial({ color: c, gradientMap: grad });
// Vinyl Golden Hour: glossy clear-coated toy plastic with a warm sheen, lit by a real sun + a sky environment map
const vinylMat = c => mc['v' + c] ??= new THREE.MeshStandardMaterial({ color: c, roughness: 0.42, metalness: 0 });           // scenery: cheap, still reflects the sky
const glossMat = c => mc['g' + c] ??= new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.5, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.18 }); // characters: clear-coated toy plastic
const toon = c => TOON ? toonMat(c) : vinylMat(c);
const dbl = c => TOON ? new THREE.MeshToonMaterial({ color: c, gradientMap: grad, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, side: THREE.DoubleSide });
const txm = (map, rough = 0.9) => TOON ? new THREE.MeshToonMaterial({ color: 0xffffff, map, gradientMap: grad }) : new THREE.MeshStandardMaterial({ map, roughness: rough });
function stripeMat(a, b, n = 8) {
  const tex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'); for (let i = 0; i < n; i++) { g.fillStyle = hex(i % 2 ? b : a); g.fillRect(0, i * 128 / n, 64, 128 / n + 1); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; })();
  return TOON ? new THREE.MeshToonMaterial({ color: 0xffffff, map: tex, gradientMap: grad }) : new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: tex, roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.25 });
}
const oc = {};
function olMat(th) {
  if (oc[th]) return oc[th];
  const m = new THREE.MeshBasicMaterial({ color: 0x17181f, side: THREE.BackSide });
  m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${th.toFixed(4)};`); };
  m.customProgramCacheKey = () => 'ol' + th; return oc[th] = m;
}
function M(geo, c, th = 0.025, mat) {
  const m = new THREE.Mesh(geo, mat || toon(c)); m.castShadow = true; m.receiveShadow = true;
  if (TOON && th > 0) { const o = new THREE.Mesh(geo, olMat(th)); o.castShadow = false; o.userData.ol = true; m.add(o); }
  return m;
}
const RB = (w, h, d, r = 0.08) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.002, h / 2 - 0.002, d / 2 - 0.002));
const SPH = (r, s = 20) => new THREE.SphereGeometry(r, s, Math.round(s * 0.75));
const basic = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, ...o });
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function sign(text, w, h, bg, fg, px, dbl = false) {
  const tex = canvasTex(1024, Math.round(1024 * h / w), (g, cw, ch) => {
    g.fillStyle = bg; g.fillRect(0, 0, cw, ch); g.strokeStyle = '#2a1d12'; g.lineWidth = 18; g.strokeRect(9, 9, cw - 18, ch - 18);
    g.fillStyle = fg; g.font = `900 ${px}px InterB, Arial Black, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, cw / 2, ch / 2 + 6);
  });
  const mat = basic(0xc8c8c8, { map: tex, side: dbl ? THREE.DoubleSide : THREE.FrontSide });
  const grp = new THREE.Group(); const a = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); grp.add(a);
  if (dbl) { const b = new THREE.Mesh(new THREE.PlaneGeometry(w, h), basic(0xc8c8c8, { map: tex })); b.rotation.y = PI; b.position.z = -0.01; grp.add(b); a.material = basic(0xc8c8c8, { map: tex }); }
  return grp;
}

// ---------- faces ----------
// Roblox-style decal faces for the vinyl look: small dot eyes, a thin smile, optional blush / sweat / tears
function drawFaceV(g, o, lidCol) {
  g.clearRect(0, 0, 256, 256);
  const ey = o.ey ?? 112, ex = o.ex ?? 44, k = (o.k ?? 1) * 0.9, t = o.eyes ?? 'normal', ink = '#14141c';
  g.fillStyle = ink; g.strokeStyle = ink; g.lineCap = 'round'; g.lineJoin = 'round';
  const eye = (x) => {
    if (t === 'happy') { g.lineWidth = 9 * k; g.beginPath(); g.arc(x, ey + 12, 16 * k, PI * 1.12, PI * 1.88); g.stroke(); return; }
    if (t === 'closed') { g.lineWidth = 9 * k; g.beginPath(); g.moveTo(x - 15 * k, ey + 4); g.lineTo(x + 15 * k, ey + 4); g.stroke(); return; }
    if (t === 'wide') { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, ey, 24 * k, 28 * k, 0, 0, 2 * PI); g.fill(); g.lineWidth = 6; g.stroke(); g.fillStyle = ink; g.beginPath(); g.arc(x + (o.lx ?? 0) * 7, ey + (o.ly ?? 0) * 7, 8.5 * k, 0, 2 * PI); g.fill(); return; }
    g.beginPath(); g.ellipse(x + (o.lx ?? 0) * 4, ey + (o.ly ?? 0) * 4, 9.5 * k, 14 * k, 0, 0, 2 * PI); g.fill();
    if (t === 'half') { g.fillStyle = lidCol; g.fillRect(x - 22 * k, ey - 22 * k, 44 * k, 24 * k); g.fillStyle = ink; g.fillRect(x - 17 * k, ey + 1, 34 * k, 6 * k); }
  };
  eye(128 - ex); eye(128 + ex);
  const br = o.brow; g.lineWidth = 8 * k;
  if (br) for (const s of [-1, 1]) { const x = 128 + s * ex; let yi = 0, yo = 0; if (br === 'up') yi = yo = -10; if (br === 'angry') { yi = 12; yo = -5; } if (br === 'sad') { yi = -12; yo = 5; } if (br === 'flat') yi = yo = 5; const by = ey - 38 * k; g.beginPath(); g.moveTo(x - s * 19 * k, by + yi); g.lineTo(x + s * 19 * k, by + yo); g.stroke(); }
  if (o.blush) { g.fillStyle = 'rgba(255,110,130,0.42)'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(128 + s * 74, ey + 36, 17, 9, 0, 0, 2 * PI); g.fill(); } }
  const my = (o.my ?? 176) - 4, m = o.mouth ?? 'smile';
  g.lineWidth = 8 * k;
  if (m === 'smile') { g.beginPath(); g.arc(128, my - 20, 28 * k, PI * 0.2, PI * 0.8); g.stroke(); }
  if (m === 'frown') { g.beginPath(); g.arc(128, my + 26, 26 * k, PI * 1.2, PI * 1.8); g.stroke(); }
  if (m === 'flat') { g.beginPath(); g.moveTo(128 - 22 * k, my); g.lineTo(128 + 22 * k, my); g.stroke(); }
  if (m === 'wavy') { g.beginPath(); for (let i = 0; i <= 6; i++) { const x = 128 - 30 * k + i * 10 * k, y = my + (i % 2 ? -6 : 6); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
  if (m === 'o') { g.fillStyle = '#3a1418'; g.beginPath(); g.ellipse(128, my, 12 * k, 16 * k, 0, 0, 2 * PI); g.fill(); g.stroke(); }
  if (m === 'talk') { g.fillStyle = '#3a1418'; g.beginPath(); g.ellipse(128, my, 20 * k, 11 * k, 0, 0, 2 * PI); g.fill(); g.stroke(); }
  if (m === 'grin' || m === 'laugh' || m === 'open') {
    const hgt = m === 'grin' ? 22 : m === 'laugh' ? 42 : 30;
    g.fillStyle = '#3a1418'; g.beginPath(); g.moveTo(128 - 42 * k, my - 12); g.quadraticCurveTo(128, my - 20, 128 + 42 * k, my - 12); g.quadraticCurveTo(128 + 32 * k, my + hgt * k, 128, my + hgt * k); g.quadraticCurveTo(128 - 32 * k, my + hgt * k, 128 - 42 * k, my - 12); g.closePath(); g.fill(); g.lineWidth = 6; g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.roundRect(128 - 33 * k, my - 14, 66 * k, 12 * k, 4); g.fill();
    if (m !== 'grin') { g.fillStyle = '#e0606a'; g.beginPath(); g.ellipse(128, my + hgt * k - 8, 15 * k, 6 * k, 0, 0, 2 * PI); g.fill(); }
  }
  if (o.tear) { g.fillStyle = 'rgba(80,170,255,0.9)'; for (const s of [-1, 1]) g.fillRect(128 + s * ex - 6, ey + 16, 12, 80); }
  if (o.sweat) { g.fillStyle = '#8ad2ff'; g.strokeStyle = ink; g.lineWidth = 4; g.beginPath(); g.moveTo(206, 40); g.quadraticCurveTo(224, 74, 206, 84); g.quadraticCurveTo(188, 74, 206, 40); g.fill(); g.stroke(); }
}
function drawFace(g, o, lidCol) {
  if (!TOON) return drawFaceV(g, o, lidCol);
  g.clearRect(0, 0, 256, 256);
  const ey = o.ey ?? 104, ex = o.ex ?? 50, k = o.k ?? 1;
  const eye = (x, s) => {
    const t = o.eyes ?? 'normal';
    g.fillStyle = '#16161c'; g.strokeStyle = '#16161c'; g.lineCap = 'round';
    if (t === 'happy') { g.lineWidth = 11 * k; g.beginPath(); g.arc(x, ey + 10, 18 * k, PI * 1.1, PI * 1.9); g.stroke(); return; }
    if (t === 'closed') { g.lineWidth = 10 * k; g.beginPath(); g.moveTo(x - 18 * k, ey); g.lineTo(x + 18 * k, ey); g.stroke(); return; }
    if (t === 'wide') { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, ey, 27 * k, 31 * k, 0, 0, 2 * PI); g.fill(); g.lineWidth = 5; g.stroke(); g.fillStyle = '#16161c'; g.beginPath(); g.arc(x + (o.lx ?? 0) * 8, ey + (o.ly ?? 0) * 8, 11 * k, 0, 2 * PI); g.fill(); return; }
    g.beginPath(); g.ellipse(x + (o.lx ?? 0) * 5, ey + (o.ly ?? 0) * 5, 14 * k, 21 * k, 0, 0, 2 * PI); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x + (o.lx ?? 0) * 5 + 4 * k, ey - 8 * k, 5 * k, 0, 2 * PI); g.fill();
    if (t === 'half') { g.fillStyle = lidCol; g.fillRect(x - 24 * k, ey - 30 * k, 48 * k, 28 * k); g.fillStyle = '#16161c'; g.fillRect(x - 20 * k, ey - 4 * k, 40 * k, 7 * k); }
  };
  eye(128 - ex, -1); eye(128 + ex, 1);
  const br = o.brow; g.strokeStyle = '#16161c'; g.lineWidth = 10 * k; g.lineCap = 'round';
  const by = ey - 42 * k;
  if (br) {
    for (const s of [-1, 1]) {
      const x = 128 + s * ex; let yi = 0, yo = 0;
      if (br === 'up') yi = yo = -12; if (br === 'angry') { yi = 12; yo = -6; } if (br === 'sad') { yi = -12; yo = 6; } if (br === 'flat') yi = yo = 6;
      g.beginPath(); g.moveTo(x - s * 20 * k, by + yi); g.lineTo(x + s * 20 * k, by + yo); g.stroke();
    }
  }
  if (o.blush) { g.fillStyle = 'rgba(255,110,130,0.55)'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(128 + s * 72, ey + 40, 18, 10, 0, 0, 2 * PI); g.fill(); } }
  const my = o.my ?? 176, m = o.mouth ?? 'smile';
  g.fillStyle = '#3a1418'; g.strokeStyle = '#16161c'; g.lineWidth = 9 * k;
  if (m === 'smile') { g.beginPath(); g.arc(128, my - 22, 30 * k, PI * 0.2, PI * 0.8); g.stroke(); }
  if (m === 'frown') { g.beginPath(); g.arc(128, my + 24, 28 * k, PI * 1.2, PI * 1.8); g.stroke(); }
  if (m === 'flat') { g.beginPath(); g.moveTo(128 - 26 * k, my); g.lineTo(128 + 26 * k, my); g.stroke(); }
  if (m === 'wavy') { g.beginPath(); for (let i = 0; i <= 6; i++) { const x = 128 - 30 * k + i * 10 * k, y = my + (i % 2 ? -6 : 6); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
  if (m === 'o') { g.beginPath(); g.ellipse(128, my, 13 * k, 17 * k, 0, 0, 2 * PI); g.fill(); g.stroke(); }
  if (m === 'talk') { g.beginPath(); g.ellipse(128, my, 22 * k, 11 * k, 0, 0, 2 * PI); g.fill(); g.stroke(); }
  if (m === 'grin' || m === 'laugh' || m === 'open') {
    const hgt = m === 'grin' ? 20 : m === 'laugh' ? 40 : 30;
    g.beginPath(); g.moveTo(128 - 40 * k, my - 10); g.quadraticCurveTo(128, my - 16, 128 + 40 * k, my - 10); g.quadraticCurveTo(128 + 30 * k, my + hgt * k, 128, my + hgt * k); g.quadraticCurveTo(128 - 30 * k, my + hgt * k, 128 - 40 * k, my - 10); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.fillRect(128 - 30 * k, my - 10, 60 * k, 9 * k);
    if (m !== 'grin') { g.fillStyle = '#e0606a'; g.beginPath(); g.ellipse(128, my + hgt * k - 9, 16 * k, 7 * k, 0, 0, 2 * PI); g.fill(); }
  }
  if (o.tear) { g.fillStyle = 'rgba(80,170,255,0.95)'; for (const s of [-1, 1]) { g.fillRect(128 + s * ex - 7, ey + 16, 14, 90); } }
  if (o.sweat) { g.fillStyle = '#7cc8ff'; g.strokeStyle = '#16161c'; g.lineWidth = 4; g.beginPath(); g.moveTo(206, 40); g.quadraticCurveTo(222, 72, 206, 80); g.quadraticCurveTo(190, 72, 206, 40); g.fill(); g.stroke(); }
  if (o.bandage) { g.save(); g.translate(190, 56); g.rotate(0.6); g.fillStyle = '#f0c9a0'; g.strokeStyle = '#7a5a3a'; g.lineWidth = 4; for (const r of [0, PI / 2]) { g.save(); g.rotate(r); g.fillRect(-36, -11, 72, 22); g.strokeRect(-36, -11, 72, 22); g.restore(); } g.restore(); }
}
function faceSlot(size, z, y = 0, lid = '#f1c27d') {
  const c = document.createElement('canvas'); c.width = c.height = 256; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), basic(0xffffff, { map: tex, transparent: true, alphaTest: 0.05 }));
  mesh.position.set(0, y, z);
  const set = (o = {}) => { drawFace(c.getContext('2d'), o, lid); tex.needsUpdate = true; };
  set(); return { mesh, set };
}

// ---------- characters ----------
const hex = c => '#' + c.toString(16).padStart(6, '0');
const ACT = [];
const Mc = (geo, c, th, mat) => M(geo, c, th, mat || (TOON ? undefined : glossMat(c)));
function human(o) {
  const skin = o.skin ?? 0xf1c27d, root = new THREE.Group(); root.name = o.name;
  const sm = o.stripe ? stripeMat(o.stripe[0], o.stripe[1]) : undefined;
  const hips = new THREE.Group(); hips.position.y = 1.05; root.add(hips);
  const legs = [];
  for (const s of [1, -1]) {
    const p = new THREE.Group(); p.position.set(0.25 * s, 0, 0); hips.add(p);
    const leg = Mc(RB(0.46, 1.0, 0.48, 0.1), o.pants); leg.position.y = -0.46; p.add(leg);
    const sh = Mc(RB(0.5, 0.2, 0.64, 0.08), o.shoe ?? 0x2a2a2e); sh.position.set(0, -0.95, 0.07); p.add(sh); legs.push(p);
  }
  const torso = new THREE.Group(); hips.add(torso);
  const body = Mc(RB(1.02, 1.0, 0.58, 0.14), o.shirt, 0.025, sm); body.position.y = 0.5; torso.add(body);
  if (o.sash) { const sa = Mc(RB(0.16, 1.2, 0.62, 0.04), o.sash, 0.015); sa.position.set(0, 0.5, 0.01); sa.rotation.z = 0.7; torso.add(sa); }
  if (o.hoodie) { const hd = Mc(RB(0.9, 0.3, 0.4, 0.12), o.shirt); hd.position.set(0, 1.0, -0.22); torso.add(hd); const pk = Mc(RB(0.6, 0.26, 0.06, 0.04), o.hoodie, 0.012); pk.position.set(0, 0.24, 0.3); torso.add(pk); }
  if (o.jacket) for (const s of [1, -1]) { const jp = Mc(RB(0.36, 1.02, 0.62, 0.1), o.jacket); jp.position.set(0.33 * s, 0.5, 0.01); torso.add(jp); }
  if (o.tie) { const ti = Mc(RB(0.12, 0.55, 0.05, 0.02), o.tie, 0.012); ti.position.set(0, 0.55, 0.31); torso.add(ti); }
  const arms = [], hands = [];
  for (const s of [1, -1]) {
    const p = new THREE.Group(); p.position.set(0.74 * s, 0.9, 0); torso.add(p);
    const a = Mc(RB(0.42, 0.88, 0.44, 0.12), o.jacket ?? o.sleeve ?? o.shirt, 0.025, o.jacket ? undefined : sm); a.position.y = -0.36; p.add(a);
    const h = Mc(RB(0.38, 0.26, 0.4, 0.1), skin); h.position.y = -0.9; p.add(h);
    const mk = new THREE.Group(); mk.position.y = -1.0; p.add(mk); arms.push(p); hands.push(mk);
  }
  const head = new THREE.Group(); head.position.y = 1.0; torso.add(head);
  const hm = Mc(RB(0.86, 0.82, 0.82, 0.22), skin); hm.position.y = 0.43; head.add(hm);
  const face = faceSlot(0.78, 0.418, 0.42, hex(skin)); head.add(face.mesh);
  const hair = o.hair ?? 0x4a2e1a, hs = o.hairStyle ?? 'messy';
  if (hs !== 'none') {
    const top = Mc(RB(0.94, 0.26, 0.9, 0.12), hair); top.position.set(0, 0.88, -0.02); head.add(top);
    const back = Mc(RB(0.94, 0.56, 0.24, 0.1), hair); back.position.set(0, 0.62, -0.36); head.add(back);
    if (hs === 'messy') for (let i = 0; i < 4; i++) { const f = Mc(RB(0.26, 0.22, 0.22, 0.08), hair); f.position.set(-0.33 + i * 0.22, 0.8, 0.36); f.rotation.z = (i - 1.5) * 0.15; head.add(f); }
    if (hs === 'slick') { const f = Mc(RB(0.94, 0.14, 0.3, 0.06), hair); f.position.set(0, 0.84, 0.3); head.add(f); }
    if (hs === 'long') { for (const s of [1, -1]) { const l = Mc(RB(0.2, 1.0, 0.5, 0.08), hair); l.position.set(0.47 * s, 0.32, -0.12); head.add(l); } const bk = Mc(RB(0.94, 1.1, 0.24, 0.1), hair); bk.position.set(0, 0.28, -0.38); head.add(bk); const fr = Mc(RB(0.94, 0.16, 0.24, 0.06), hair); fr.position.set(0, 0.8, 0.34); head.add(fr); }
    if (hs === 'bun') { const b = Mc(SPH(0.24), hair); b.position.set(0, 1.0, -0.3); head.add(b); const fr = Mc(RB(0.94, 0.16, 0.24, 0.06), hair); fr.position.set(0, 0.8, 0.34); head.add(fr); }
  }
  let hat = null;
  if (o.hat === 'top') { hat = new THREE.Group(); const br = Mc(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 24), 0x1d1d26); hat.add(br); const cr = Mc(new THREE.CylinderGeometry(0.4, 0.42, 0.62, 24), 0x1d1d26); cr.position.y = 0.32; hat.add(cr); const bd = Mc(new THREE.CylinderGeometry(0.425, 0.425, 0.12, 24), 0xc0392b, 0); bd.position.y = 0.1; hat.add(bd); hat.position.y = 0.88; head.add(hat); }
  const party = new THREE.Group(); { const cone = Mc(new THREE.ConeGeometry(0.26, 0.62, 18), o.partyCol ?? 0xff4fa3, 0.02); cone.position.y = 0.31; party.add(cone); const pom = Mc(SPH(0.09), 0xffe14a, 0.015); pom.position.y = 0.64; party.add(pom); party.position.set(0.12, 1.0, 0); party.rotation.z = -0.2; party.visible = false; head.add(party); }
  const rig = { root, hips, torso, head, hm, arms, hands, legs, party, kind: 'human' };
  rig.pose = (p = {}) => {
    arms[0].rotation.set(p.aLx ?? 0, 0, p.aLz ?? 0.07); arms[1].rotation.set(p.aRx ?? 0, 0, -(p.aRz ?? 0.07));
    legs[0].rotation.set(p.lL ?? 0, 0, p.lLz ?? 0); legs[1].rotation.set(p.lR ?? 0, 0, -(p.lRz ?? 0));
    torso.rotation.set(p.tx ?? 0, p.ty ?? 0, p.tz ?? 0); head.rotation.set(p.hx ?? 0, p.hy ?? 0, p.hz ?? 0);
    hips.position.y = 1.05 + (p.y ?? 0);
  };
  const bs = hash(ACT.length + 11);
  rig.face = o2 => { o2 = { ...(o2 || {}) }; if ((!o2.eyes || o2.eyes === 'normal') && ((T * 0.45 + bs) % 1) < 0.045) o2.eyes = 'closed'; face.set(o2); }; rig.pose(); ACT.push(rig); return rig;
}
function rockGeo(r) {
  let g = new THREE.IcosahedronGeometry(r, 3); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
  const p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const n = v.clone().normalize();
    const f = 1 + 0.09 * Math.sin(n.x * 4 + 1) * Math.sin(n.y * 3.3 + 2) + 0.06 * Math.sin(n.z * 5 + n.x * 2) + 0.04 * Math.sin(n.y * 9);
    v.multiplyScalar(f); v.x *= 1.22; v.y *= 0.82; v.z *= 1.0; if (v.y < -r * 0.55) v.y = -r * 0.55 + (v.y + r * 0.55) * 0.2;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}
const ROCKC = 0x8d9097;
function makeRock(r = 0.32, withFace = true) {
  const root = new THREE.Group(); const m = M(rockGeo(r), ROCKC, r * 0.075); m.position.y = r * 0.5; root.add(m);
  const rig = { root, kind: 'rock', r };
  if (withFace) { const f = faceSlot(r * 1.5, r * 1.06, r * 0.56, hex(0x9a9ea5)); root.add(f.mesh); rig.face = o => f.set({ eyes: 'half', mouth: 'flat', ex: 46, ey: 112, my: 172, brow: null, ...o }); rig.face(); }
  ACT.push(rig); return rig;
}
function eyes3(parent, x, y, z, r, pupil = 0x111111) {
  for (const s of [1, -1]) { const w = M(SPH(r, 14), 0xffffff, r * 0.12); w.position.set(x * s, y, z); parent.add(w); const p = M(SPH(r * 0.55, 12), pupil, 0); p.position.set(x * s, y, z + r * 0.62); parent.add(p); }
}
function wingShape(len, h) { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(len * 0.45, h); s.lineTo(len, h * 0.85); s.lineTo(len * 0.8, h * 0.35); s.lineTo(len * 0.6, h * 0.45); s.lineTo(len * 0.45, 0.05); s.lineTo(0, -h * 0.15); return new THREE.ShapeGeometry(s); }
function makeDragon() {
  const root = new THREE.Group(), red = 0xd8443a, belly = 0xf3c46b;
  const body = M(SPH(0.36), red); body.scale.set(1, 0.95, 1.2); body.position.y = 0.5; root.add(body);
  const bl = M(SPH(0.27), belly, 0.015); bl.scale.set(1, 1.05, 0.7); bl.position.set(0, 0.48, 0.2); root.add(bl);
  const head = new THREE.Group(); head.position.set(0, 0.98, 0.22); root.add(head);
  const hm = M(RB(0.56, 0.48, 0.52, 0.18), red); head.add(hm);
  const sn = M(RB(0.4, 0.26, 0.32, 0.1), red); sn.position.set(0, -0.08, 0.34); head.add(sn);
  for (const s of [1, -1]) { const nh = M(SPH(0.03, 8), 0x3a1010, 0); nh.position.set(0.08 * s, -0.02, 0.5); head.add(nh); const hn = M(new THREE.ConeGeometry(0.07, 0.26, 10), 0xf8e8c0, 0.015); hn.position.set(0.17 * s, 0.32, -0.08); hn.rotation.x = -0.4; head.add(hn); }
  eyes3(head, 0.14, 0.08, 0.24, 0.085);
  const tears = new THREE.Group(); for (const s of [1, -1]) { const t = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.5, 4, 8), basic(0x6ab8ff)); t.position.set(0.32 * s, -0.05, 0.25); t.rotation.z = 1.2 * s; tears.add(t); const t2 = t.clone(); t2.position.set(0.5 * s, -0.25, 0.25); t2.rotation.z = 0.6 * s; tears.add(t2); } tears.visible = false; head.add(tears);
  const wings = [];
  for (const s of [1, -1]) { const p = new THREE.Group(); p.position.set(0.22 * s, 0.75, -0.1); const w = M(wingShape(0.85, 0.5), 0xb33228, 0.012, dbl(0xb33228)); w.scale.x = s; p.add(w); p.rotation.y = -0.3 * s; root.add(p); wings.push(p); }
  const tail = M(new THREE.ConeGeometry(0.13, 0.85, 12), red); tail.rotation.x = -PI / 2 - 0.4; tail.position.set(0, 0.32, -0.6); root.add(tail);
  for (const s of [1, -1]) { const l = M(RB(0.14, 0.3, 0.16, 0.05), red, 0.015); l.position.set(0.17 * s, 0.14, 0.05); root.add(l); }
  const fire = new THREE.Group(); { const a = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.8, 14), basic(0xff7a1a, { transparent: true, opacity: 0.95 })); a.rotation.x = PI / 2; a.position.z = 0.4; fire.add(a); const b = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.5, 12), basic(0xffe45a)); b.rotation.x = PI / 2; b.position.z = 0.3; fire.add(b); } fire.position.set(0, -0.08, 0.5); fire.rotation.x = 0.5; fire.visible = false; head.add(fire);
  const rig = { root, head, wings, fire, tears, kind: 'dragon' };
  rig.pose = (p = {}) => { wings.forEach((w, i) => { const s = i ? -1 : 1; w.rotation.set(0, -0.3 * s, (p.wing ?? 0.4) * s); }); head.rotation.set(p.hx ?? 0, p.hy ?? 0, 0); fire.visible = !!p.fire; tears.visible = !!p.tears; };
  rig.pose(); ACT.push(rig); return rig;
}
function makeGriffin() {
  const root = new THREE.Group(), tan = 0xc99a5b, white = 0xf4f1ea;
  const body = M(new THREE.CapsuleGeometry(0.55, 1.2, 8, 16), tan, 0.03); body.rotation.x = PI / 2; body.position.y = 1.35; root.add(body);
  const chest = M(SPH(0.55), white, 0.03); chest.position.set(0, 1.55, 0.75); root.add(chest);
  const legs = [];
  for (const [x, z] of [[0.35, 0.8], [-0.35, 0.8], [0.35, -0.75], [-0.35, -0.75]]) { const p = new THREE.Group(); p.position.set(x, 1.15, z); const l = M(new THREE.CapsuleGeometry(0.15, 0.85, 4, 10), z > 0 ? white : tan, 0.025); l.position.y = -0.6; p.add(l); const paw = M(RB(0.3, 0.16, 0.34, 0.07), z > 0 ? 0xe0a43a : tan, 0.02); paw.position.set(0, -1.1, 0.06); p.add(paw); root.add(p); legs.push(p); }
  const head = new THREE.Group(); head.position.set(0, 2.25, 1.05); root.add(head);
  const hm = M(SPH(0.42), white, 0.03); head.add(hm);
  const beak = M(new THREE.ConeGeometry(0.14, 0.42, 14), 0xf2b51c, 0.02); beak.rotation.x = PI / 2 + 0.35; beak.position.set(0, -0.08, 0.46); head.add(beak);
  eyes3(head, 0.16, 0.08, 0.32, 0.1);
  const crest = M(new THREE.ConeGeometry(0.12, 0.4, 10), white, 0.02); crest.position.set(0, 0.35, -0.25); crest.rotation.x = -0.9; head.add(crest);
  const wings = []; for (const s of [1, -1]) { const p = new THREE.Group(); p.position.set(0.4 * s, 1.75, 0.3); const w = M(wingShape(1.6, 0.9), 0x8a5a2e, 0.02, dbl(0x8a5a2e)); w.scale.x = s; p.add(w); p.rotation.y = -1.2 * s; root.add(p); wings.push(p); }
  const tail = M(new THREE.CylinderGeometry(0.05, 0.07, 1.0, 8), tan, 0.015); tail.position.set(0, 1.5, -1.3); tail.rotation.x = -0.8; root.add(tail);
  const tuft = M(SPH(0.14), 0x6a4422, 0.015); tuft.position.set(0, 1.85, -1.7); root.add(tuft);
  const rig = { root, head, legs, wings, kind: 'griffin' };
  rig.pose = (p = {}) => { const g = p.gallop ?? 0; legs[0].rotation.x = g; legs[1].rotation.x = g * 0.6; legs[2].rotation.x = -g; legs[3].rotation.x = -g * 0.6; wings.forEach((w, i) => { const s = i ? -1 : 1; w.rotation.set(0, -1.2 * s, (p.wing ?? 0.15) * s); }); head.rotation.set(p.hx ?? 0, p.hy ?? 0, 0); root.children[0].position.y = 1.35; };
  rig.pose(); ACT.push(rig); return rig;
}
function makeCritter(kind) {
  const root = new THREE.Group(); const C = { cat: [0x9aa0aa, 0xffffff], owl: [0x8a5a34, 0xe8d0a8], fox: [0xe8782a, 0xffffff], bunny: [0xf4f0f4, 0xffc2d2], hamster: [0xe9a24c, 0xfff2dc] }[kind];
  const sz = kind === 'hamster' ? 0.42 : 1;
  const body = M(SPH(0.3 * sz), C[0], 0.022 * sz); body.scale.set(1, 1, 1.1); body.position.y = 0.3 * sz; root.add(body);
  const head = new THREE.Group(); head.position.set(0, (kind === 'owl' || kind === 'hamster' ? 0.5 : 0.68) * sz, 0.12 * sz); root.add(head);
  const hm = M(SPH((kind === 'owl' ? 0.3 : 0.25) * sz), C[0], 0.022 * sz); head.add(hm);
  const bel = M(SPH(0.2 * sz), C[1], 0.012 * sz); bel.scale.set(1, 1, 0.6); bel.position.set(0, 0.26 * sz, 0.17 * sz); root.add(bel);
  const ear = (x, y, z, len, w, rx = 0) => { const e = M(new THREE.ConeGeometry(w * sz, len * sz, 10), C[0], 0.015 * sz); e.position.set(x * sz, y * sz, z * sz); e.rotation.set(rx, 0, -Math.sign(x) * 0.25); head.add(e); };
  if (kind === 'cat') { ear(0.15, 0.24, 0, 0.18, 0.09); ear(-0.15, 0.24, 0, 0.18, 0.09); }
  if (kind === 'fox') { ear(0.15, 0.26, 0, 0.26, 0.1); ear(-0.15, 0.26, 0, 0.26, 0.1); const t = M(SPH(0.2), C[0], 0.02); t.scale.set(0.8, 0.8, 2); t.position.set(0, 0.35, -0.45); root.add(t); const tt = M(SPH(0.12), 0xffffff, 0.015); tt.position.set(0, 0.42, -0.78); root.add(tt); const sn = M(new THREE.ConeGeometry(0.1, 0.22, 10), C[0], 0.015); sn.rotation.x = PI / 2; sn.position.set(0, -0.05, 0.28); head.add(sn); }
  if (kind === 'bunny') { for (const s of [1, -1]) { const e = M(new THREE.CapsuleGeometry(0.06, 0.4, 4, 10), C[0], 0.015); e.position.set(0.09 * s, 0.42, -0.02); e.rotation.z = -0.15 * s; head.add(e); } }
  if (kind === 'owl') { ear(0.2, 0.25, 0, 0.14, 0.07); ear(-0.2, 0.25, 0, 0.14, 0.07); const bk = M(new THREE.ConeGeometry(0.05, 0.12, 8), 0xf0a020, 0.01); bk.rotation.x = PI / 2 + 0.5; bk.position.set(0, -0.06, 0.29); head.add(bk); }
  if (kind === 'hamster') { for (const s of [1, -1]) { const e = M(SPH(0.04), C[0], 0.008); e.position.set(0.08 * s, 0.1, 0); head.add(e); } }
  const f = faceSlot((kind === 'owl' ? 0.5 : 0.42) * sz, (kind === 'owl' ? 0.27 : 0.235) * sz, 0.02 * sz, hex(C[0])); head.add(f.mesh);
  const wings = [];
  if (kind === 'cat' || kind === 'owl') for (const s of [1, -1]) { const p = new THREE.Group(); p.position.set(0.2 * s, 0.42, -0.05); const w = M(wingShape(0.5, 0.3), kind === 'cat' ? 0xffffff : 0x6a4426, 0.01, dbl(kind === 'cat' ? 0xffffff : 0x6a4426)); w.scale.x = s; p.add(w); p.rotation.y = -0.5 * s; root.add(p); wings.push(p); }
  const rig = { root, head, kind };
  rig.face = o => f.set({ ex: 46, ey: 112, my: 168, k: 1.25, mouth: 'o', ...o });
  rig.pose = (p = {}) => { wings.forEach((w, i) => { const s = i ? -1 : 1; w.rotation.set(0, -0.5 * s, (p.wing ?? 0.5) * s); }); head.rotation.set(p.hx ?? 0, p.hy ?? 0, p.hz ?? 0); };
  rig.face({ eyes: 'normal', mouth: 'smile' }); rig.pose(); ACT.push(rig); return rig;
}
function makeRobot() {
  const root = new THREE.Group(), metal = 0x8794aa, dark = 0x3c4558, acc = 0xe8a22a, T = 0.07;
  const hips = new THREE.Group(); hips.position.y = 6.6; root.add(hips);
  const pel = M(RB(3.2, 1.2, 2.2, 0.3), dark, T); hips.add(pel);
  const legs = [];
  for (const s of [1, -1]) { const p = new THREE.Group(); p.position.set(1.3 * s, -0.3, 0); hips.add(p); const th = M(RB(1.4, 3.0, 1.6, 0.3), metal, T); th.position.y = -1.6; p.add(th); const kn = M(SPH(0.75), dark, T); kn.position.y = -3.2; p.add(kn); const sh = M(RB(1.7, 2.8, 1.9, 0.3), metal, T); sh.position.y = -4.6; p.add(sh); const ft = M(RB(2.0, 0.7, 3.0, 0.25), dark, T); ft.position.set(0, -6.0, 0.4); p.add(ft); const st = M(RB(1.75, 0.3, 0.2, 0.05), acc, 0.04); st.position.set(0, -4.0, 0.96); p.add(st); legs.push(p); }
  const torso = new THREE.Group(); torso.position.y = 0.4; hips.add(torso);
  const ch = M(RB(4.4, 4.0, 2.7, 0.45), metal, T); ch.position.y = 2.2; torso.add(ch);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.2, 28), basic(0x6ff4ff)); core.rotation.x = PI / 2; core.position.set(0, 2.5, 1.36); torso.add(core);
  const plate = M(RB(3.4, 0.4, 0.3, 0.1), acc, 0.04); plate.position.set(0, 3.7, 1.3); torso.add(plate);
  const head = new THREE.Group(); head.position.y = 4.3; torso.add(head);
  const hm = M(RB(2.3, 1.7, 2.1, 0.35), metal, T); hm.position.y = 0.85; head.add(hm);
  const vis = new THREE.Mesh(RB(1.9, 0.5, 0.15, 0.07), basic(0xff3b3b)); vis.position.set(0, 0.95, 1.06); head.add(vis);
  const ant = M(new THREE.CylinderGeometry(0.06, 0.06, 1.0, 8), dark, 0.03); ant.position.set(0.7, 2.1, 0); head.add(ant); const tip = new THREE.Mesh(SPH(0.16), basic(0xff3b3b)); tip.position.set(0.7, 2.65, 0); head.add(tip);
  const arms = [];
  for (const s of [1, -1]) { const p = new THREE.Group(); p.position.set(2.75 * s, 3.6, 0); torso.add(p); const sp = M(SPH(0.85), dark, T); p.add(sp); const up = M(RB(1.1, 2.6, 1.2, 0.25), metal, T); up.position.y = -1.5; p.add(up); const lo = M(RB(1.35, 2.5, 1.45, 0.25), metal, T); lo.position.y = -3.9; p.add(lo); const cn = M(new THREE.CylinderGeometry(0.4, 0.5, 0.9, 16), dark, T); cn.position.y = -5.5; p.add(cn); arms.push(p); }
  const rig = { root, hips, legs, torso, head, arms, kind: 'robot' };
  rig.pose = (p = {}) => { legs[0].rotation.set(p.lL ?? 0, 0, 0); legs[1].rotation.set(p.lR ?? 0, 0, 0); arms[0].rotation.set(p.aLx ?? 0, 0, p.aLz ?? 0.1); arms[1].rotation.set(p.aRx ?? 0, 0, -(p.aRz ?? 0.1)); torso.rotation.set(p.tx ?? 0, p.ty ?? 0, 0); head.rotation.set(p.hx ?? 0, 0, 0); };
  rig.pose(); ACT.push(rig); return rig;
}

// ---------- town ----------
const town = new THREE.Group(); scene.add(town);
const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), basic(0xffffff, { side: THREE.BackSide, fog: false })); scene.add(sky);
const skyTex = {};
for (const [k, top, mid, bot] of [['day', '#3e98e6', '#8fcaf2', '#e4f4fb'], ['gold', '#e9774a', '#f6a865', '#ffe2b0'], ['atk', '#3a0c16', '#8c1e22', '#ef5a2e']]) {
  skyTex[k] = canvasTex(16, 512, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, top); gr.addColorStop(0.42, mid); gr.addColorStop(0.5, bot); gr.addColorStop(1, bot); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
}
const hemi = new THREE.HemisphereLight(0xffffff, 0x806a50, 1.0); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 120 }); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03; scene.add(sun); scene.add(sun.target);
const rim = new THREE.PointLight(0xffd9a0, 0, 12, 1.5); scene.add(rim);
function mood(k, fx = 0, fz = 0) {
  sky.material.map = skyTex[k]; sky.material.needsUpdate = true;
  const L = { day: [0xcfe9ff, 0x8a7a5a, 1.15, 0xffffff, 2.3, [18, 30, 16]], gold: [0xffd3a0, 0x6a4c36, 1.0, 0xffc07c, 2.2, [-22, 14, 14]], atk: [0xff8a70, 0x3a1c1c, 0.85, 0xff6a44, 1.9, [-14, 22, -12]], sun: [0xa6d3ff, 0x72804c, 0.75, 0xffe0b4, 2.5, [SUN_DIR.x * 60, SUN_DIR.y * 60, SUN_DIR.z * 60]] }[k];
  hemi.color.set(L[0]); hemi.groundColor.set(L[1]); hemi.intensity = L[2]; sun.color.set(L[3]); sun.intensity = L[4];
  sun.target.position.set(fx, 0, fz); sun.position.set(fx + L[5][0], L[5][1], fz + L[5][2]);
  const sb = k === 'sun' ? 24 : 32; Object.assign(sun.shadow.camera, { left: -sb, right: sb, top: sb, bottom: -sb }); sun.shadow.camera.updateProjectionMatrix();
  renderer.toneMappingExposure = k === 'atk' ? 1.05 : k === 'sun' ? 0.95 : 1.12;
  if (typeof street !== 'undefined') {
    street.visible = k === 'sun'; town.visible = k !== 'sun';
    scene.fog = (k === 'sun' && !TOON) ? streetFog : null;
    if (!TOON) { scene.environmentIntensity = k === 'sun' ? 0.6 : 0.35; sunDisc.visible = k === 'sun'; fillL.intensity = k === 'sun' ? 0.75 : 0; fillL.position.set(fx + 26, 13, fz + 8); fillL.target.position.set(fx, 2, fz); }
  }
}
const cob = canvasTex(512, 512, (g, w) => { g.fillStyle = '#b9a98f'; g.fillRect(0, 0, w, w); let n = 0; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { n++; const l = 62 + hash(n) * 12; g.fillStyle = `hsl(32,${18 + hash(n + 9) * 10}%,${l}%)`; g.beginPath(); g.roundRect(x * 64 + (y % 2) * 32 + 4 - 32, y * 64 + 4, 56, 56, 14); g.fill(); g.beginPath(); g.roundRect(x * 64 + (y % 2) * 32 + 4 + 480, y * 64 + 4, 56, 56, 14); g.fill(); } });
cob.wrapS = cob.wrapT = THREE.RepeatWrapping; cob.repeat.set(40, 40);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), txm(cob)); ground.rotation.x = -PI / 2; ground.receiveShadow = true; town.add(ground);
const plaza = new THREE.Mesh(new THREE.CircleGeometry(10, 48), toon(0xd8ccb4)); plaza.rotation.x = -PI / 2; plaza.position.y = 0.01; plaza.receiveShadow = true; town.add(plaza);
const lawn = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), toon(0x7cc35a)); lawn.rotation.x = -PI / 2; lawn.position.set(8.5, 0.02, 6); lawn.receiveShadow = true; town.add(lawn);
// academy
const acad = new THREE.Group(); acad.position.set(0, 0, -24); town.add(acad);
{ const b = M(RB(18, 9, 6, 0.3), 0xeadfc8, 0.06); b.position.y = 4.5; acad.add(b); const r = M(RB(19.4, 1.1, 7, 0.3), 0xb8473a, 0.06); r.position.y = 9.4; acad.add(r);
  for (let i = 0; i < 6; i++) { const c = M(new THREE.CylinderGeometry(0.38, 0.42, 7.2, 16), 0xffffff, 0.04); c.position.set(-7 + i * 2.8, 3.6, 3.4); acad.add(c); }
  const d = M(RB(3, 4.6, 0.4, 0.1), 0x2c4a7c, 0.04); d.position.set(0, 2.3, 3.05); acad.add(d);
  const s = sign('PET ACADEMY', 9, 1.5, '#2c4a7c', '#ffd34a', 150); s.position.set(0, 7.6, 3.08); acad.add(s);
  const tw = M(RB(4.2, 4.2, 4.2, 0.3), 0xeadfc8, 0.06); tw.position.set(0, 11.9, 0); acad.add(tw); const tr = M(new THREE.ConeGeometry(3.3, 2.6, 4), 0xb8473a, 0.06); tr.rotation.y = PI / 4; tr.position.set(0, 15.3, 0); acad.add(tr);
}
const clockCanvas = document.createElement('canvas'); clockCanvas.width = clockCanvas.height = 256; const clockTex = new THREE.CanvasTexture(clockCanvas); clockTex.colorSpace = THREE.SRGBColorSpace;
function drawClock(h, m) { const g = clockCanvas.getContext('2d'); g.clearRect(0, 0, 256, 256); g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(128, 128, 120, 0, 2 * PI); g.fill(); g.lineWidth = 12; g.strokeStyle = '#2a2a33'; g.stroke(); for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * PI; g.fillStyle = '#2a2a33'; g.fillRect(128 + Math.sin(a) * 96 - 5, 128 - Math.cos(a) * 96 - 5, 10, 10); } const hand = (a, l, w) => { g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.sin(a) * l, 128 - Math.cos(a) * l); g.stroke(); }; hand(h / 12 * 2 * PI, 58, 12); hand(m / 60 * 2 * PI, 88, 8); clockTex.needsUpdate = true; }
drawClock(9, 0);
const clock = new THREE.Mesh(new THREE.CircleGeometry(1.6, 40), basic(0xcfcfcf, { map: clockTex })); clock.position.set(0, 11.9, -21.85); town.add(clock);
// shops
const shopCols = [0xf08a7a, 0x8ec5e8, 0xf6d36b, 0xa4d98a, 0xd7a6e8, 0xf4b07a];
let sn = 0;
function shop(x, z, ry) { sn++; const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; const h = 5 + hash(sn) * 3; const b = M(RB(6, h, 5.4, 0.25), shopCols[sn % 6], 0.05); b.position.y = h / 2; g.add(b); const rf = M(RB(6.4, 0.6, 5.8, 0.2), 0x6b4a3a, 0.05); rf.position.y = h + 0.2; g.add(rf); const aw = M(RB(5.2, 0.25, 1.4, 0.08), [0xe84a4a, 0x2f8f5a, 0x3a6fd0][sn % 3], 0.03); aw.position.set(0, 3.2, 3.2); aw.rotation.x = 0.35; g.add(aw); const win = M(RB(3.6, 1.8, 0.1, 0.05), 0x3a5878, 0.02); win.position.set(0, 1.6, 2.72); g.add(win); const dr = M(RB(1.1, 2.4, 0.1, 0.05), 0x5a3a28, 0.02); dr.position.set(2.2, 1.2, 2.73); g.add(dr); town.add(g); }
for (let i = 0; i < 6; i++) { shop(-17, -16 + i * 6.6, PI / 2); shop(17, -16 + i * 6.6, -PI / 2); }
for (let i = 0; i < 6; i++) shop(-16 + i * 6.6, 28, PI);
function tree(x, z, s = 1) { const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); const t = M(new THREE.CylinderGeometry(0.3, 0.4, 2.4, 10), 0x7a5232, 0.04); t.position.y = 1.2; g.add(t); const a = M(SPH(1.5), 0x5aa84a, 0.05); a.position.y = 3.2; g.add(a); const b = M(SPH(1.1), 0x6cbc54, 0.045); b.position.set(0.6, 4.1, 0.3); g.add(b); town.add(g); return g; }
tree(14, 12);tree(-12, 11); tree(-12, -13); tree(12, -13);
for (const [x, z] of [[-9, 8], [9, -9], [-9, -9]]) { const p = M(new THREE.CylinderGeometry(0.1, 0.14, 4.2, 8), 0x2a2a33, 0.03); p.position.set(x, 2.1, z); town.add(p); const l = new THREE.Mesh(SPH(0.32, 14), basic(0xfff2c4)); l.position.set(x, 4.4, z); town.add(l); }
// fountain
const fountain = new THREE.Group(); fountain.position.set(0, 0, -6); town.add(fountain);
{ const b = M(new THREE.CylinderGeometry(2.4, 2.6, 0.7, 36), 0xbdb6a8, 0.05); b.position.y = 0.35; fountain.add(b); const w = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.15, 0.1, 36), toon(0x7cc8f0)); w.position.y = 0.66; fountain.add(w); const p = M(new THREE.CylinderGeometry(0.3, 0.42, 1.8, 16), 0xbdb6a8, 0.04); p.position.y = 1.3; fountain.add(p); const bw = M(new THREE.CylinderGeometry(1.0, 0.45, 0.4, 24), 0xbdb6a8, 0.04); bw.position.y = 2.3; fountain.add(bw); }
const drops = new THREE.Group(); for (let i = 0; i < 18; i++) { const d = new THREE.Mesh(SPH(0.09, 8), basic(0xa8dcff)); const a = i / 18 * 2 * PI; d.position.set(Math.cos(a) * (0.6 + hash(i) * 0.9), 2.6 + hash(i + 3) * 0.6, Math.sin(a) * (0.6 + hash(i) * 0.9)); drops.add(d); } fountain.add(drops);
// PET DAY banner
const banner = new THREE.Group(); banner.position.set(0, 0, -11); town.add(banner);
{ for (const s of [1, -1]) { const p = M(new THREE.CylinderGeometry(0.12, 0.14, 6.6, 10), 0x6b4a3a, 0.03); p.position.set(4.6 * s, 3.3, 0); banner.add(p); } const sg = sign('PET DAY!', 8.6, 1.6, '#ff5b8a', '#ffffff', 220); sg.position.y = 5.6; banner.add(sg);
  for (let i = 0; i < 12; i++) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.5, 3), toon(shopCols[i % 6])); f.rotation.x = PI; f.position.set(-4.4 + i * 0.8, 4.45 - Math.sin(i / 11 * PI) * 0.35, 0); banner.add(f); } }
// race
const race = new THREE.Group(); town.add(race);
{ const ln = new THREE.Mesh(new THREE.PlaneGeometry(11, 0.5), basic(0xffffff)); ln.rotation.x = -PI / 2; ln.position.set(0, 0.03, 2); race.add(ln); for (const s of [1, -1]) { const p = M(new THREE.CylinderGeometry(0.14, 0.16, 5.6, 10), 0xffffff, 0.03); p.position.set(5.8 * s, 2.8, 2); race.add(p); } const sg = sign('PET RACE', 11.2, 1.4, '#1f7a4a', '#ffffff', 170, true); sg.position.set(0, 5.1, 2); sg.rotation.y = PI; race.add(sg); }
// park bench(es)
function bench(x, z, ry = 0, s = 1) { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; g.scale.setScalar(s); const seat = M(RB(2.6, 0.16, 0.75, 0.05), 0xa66a3a, 0.025); seat.position.y = 0.86; g.add(seat); const bk = M(RB(2.6, 0.6, 0.12, 0.05), 0xa66a3a, 0.025); bk.position.set(0, 1.4, -0.34); g.add(bk); for (const sx of [1, -1]) for (const sz of [1, -1]) { const l = M(RB(0.12, 0.86, 0.12, 0.03), 0x2a2a33, 0.015); l.position.set(1.1 * sx, 0.43, 0.28 * sz); g.add(l); } town.add(g); return g; }
const bench1 = bench(8, 4.2); const bench2 = bench(-7, 5, 0, 0.8);
const ROCK_ON_BENCH = new V3(7.6, 0.95, 4.25);
// podium
const podium = new THREE.Group(); podium.position.set(-6, 0, -1); town.add(podium);
{ const pf = M(RB(3, 0.4, 2.4, 0.08), 0x6b4a3a, 0.03); pf.position.y = 0.2; podium.add(pf); const lc = M(RB(1.4, 1.35, 0.7, 0.1), 0x2f5fa8, 0.03); lc.position.set(0, 1.07, 0.7); podium.add(lc); const st = sign('MAYOR', 1.2, 0.36, '#ffd34a', '#2f5fa8', 220); st.position.set(0, 1.2, 1.06); podium.add(st); }
// pedestal / statue
const ped = new THREE.Group(); ped.position.set(0, 0, -6); town.add(ped);
{ const b = M(RB(3.2, 2.0, 3.2, 0.12), 0xd2cbbd, 0.05); b.position.y = 1.0; ped.add(b); const t = M(RB(3.7, 0.3, 3.7, 0.08), 0xc0b8a8, 0.05); t.position.y = 2.15; ped.add(t); const pl = sign('DWAYNE', 2.0, 0.6, '#c9952a', '#3a2408', 230); pl.position.set(0, 1.1, 1.62); ped.add(pl); }
const statue = M(rockGeo(1.5), ROCKC, 0.1); statue.position.set(0, 2.3 + 0.75, -6); town.add(statue);
const drape = M(new THREE.ConeGeometry(2.0, 3.8, 24, 1, true), 0xc0392b, 0.06, dbl(0xc0392b)); drape.position.set(0, 2.3 + 1.9, -6); town.add(drape);
// props
const PROPS = [];
const prop = o => { PROPS.push(o); return o; };
const gift = prop(new THREE.Group()); { const b = M(RB(0.72, 0.55, 0.72, 0.05), 0xe84a7a, 0.02); b.position.y = 0.27; gift.add(b); const r1 = M(RB(0.14, 0.56, 0.74, 0.02), 0xffd34a, 0.01); r1.position.y = 0.27; gift.add(r1); const lid = new THREE.Group(); lid.position.set(0, 0.56, -0.36); const lm = M(RB(0.78, 0.14, 0.78, 0.04), 0xe84a7a, 0.02); lm.position.z = 0.36; lid.add(lm); gift.add(lid); gift.userData.lid = lid; const gl = new THREE.Mesh(SPH(0.5, 16), basic(0xfff3a0, { transparent: true, opacity: 0.35 })); gl.position.y = 0.75; gift.add(gl); gift.userData.glow = gl; }
const debris = prop(new THREE.Group()); for (let i = 0; i < 46; i++) { const s = 0.5 + hash(i) * 1.6; const m = M(RB(s, s * (0.5 + hash(i + 1)), s * (0.6 + hash(i + 2) * 0.8), 0.15), [0x8794aa, 0x3c4558, 0xe8a22a][i % 3], 0.05); const a = hash(i + 5) * 2 * PI, e = hash(i + 6) * 1.3, r = 2.5 + hash(i + 7) * 8; m.position.set(Math.cos(a) * Math.cos(e) * r, 1 + Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r * 0.7); m.rotation.set(hash(i + 8) * 6, hash(i + 9) * 6, 0); debris.add(m); }
{ for (let i = 0; i < 9; i++) { const p = new THREE.Mesh(SPH(1.2 + hash(i + 40) * 1.4, 16), toon(i % 2 ? 0x6a6a74 : 0x8a8a92)); p.position.set((hash(i + 41) - 0.5) * 7, 1 + hash(i + 42) * 5, (hash(i + 43) - 0.5) * 4); debris.add(p); } const fb = new THREE.Mesh(SPH(3, 24), basic(0xffb040, { transparent: true, opacity: 0.85 })); fb.position.y = 2.5; debris.add(fb); const fc = new THREE.Mesh(SPH(1.9, 20), basic(0xfff2a0)); fc.position.y = 2.5; debris.add(fc); }
const pebbles = prop(new THREE.Group()); for (let i = 0; i < 20; i++) { const p = M(SPH(0.07 + hash(i + 70) * 0.08, 8), 0x8d8d92, 0.01); p.position.set((hash(i + 71) - 0.5) * 7, 0.2 + hash(i + 72) * 0.9, (hash(i + 73) - 0.5) * 7); pebbles.add(p); }
const leaf = prop(new THREE.Mesh(new THREE.CircleGeometry(0.16, 8), toon(0x5aa84a))); leaf.scale.set(1, 0.5, 1);
const fly = prop(new THREE.Group());

// ---------- STREET: sunny suburban street, golden hour (vinyl look) ----------
// Layout: the sidewalk runs along X at z = 0 (walk +X). Front yards + houses are behind it (z < 0, faces +Z); the road and the far-side houses are at z > 0.
// The sun sits low ahead of a camera that looks toward -X (slightly +Z): low hero shots that way get a rim light and a flare.
const SUN_DIR = new V3(-40, 22, 14).normalize();
const street = new THREE.Group(); scene.add(street); street.visible = false;
const streetFog = new THREE.Fog(0xa9d2f5, 110, 520);
{ // painted sky: saturated gradient, puffy clouds with blue undersides, warm glow around the sun
  const su = ((Math.atan2(SUN_DIR.z, -SUN_DIR.x) / (2 * PI)) % 1 + 1) % 1, sv = Math.acos(SUN_DIR.y) / PI;
  skyTex.sun = canvasTex(2048, 1024, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    [[0, '#0a47c0'], [0.2, '#1766e0'], [0.32, '#2584ee'], [0.41, '#4fa6f8'], [0.465, '#86ccff'], [0.5, '#c4e6ff'], [0.505, '#b9c9a0'], [0.56, '#7c9a60'], [1, '#5f7a46']].forEach(([p, c]) => gr.addColorStop(p, c));
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const puff = (x, y, r, a) => { for (const [dx, dy, col, al] of [[0, r * 0.35, '110,150,215', 0.55 * a], [0, 0, '255,255,255', 0.95 * a], [-r * 0.15, -r * 0.18, '255,250,240', 0.7 * a]]) { for (const wrap of [-w, 0, w]) { const gg = g.createRadialGradient(x + dx + wrap, y + dy, r * 0.1, x + dx + wrap, y + dy, r); gg.addColorStop(0, `rgba(${col},${al})`); gg.addColorStop(0.65, `rgba(${col},${al * 0.55})`); gg.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gg; g.beginPath(); g.arc(x + dx + wrap, y + dy, r, 0, 2 * PI); g.fill(); } } };
    for (let c = 0; c < 30; c++) {
      const cx = hash(c * 5 + 1) * w, band = Math.pow(hash(c * 5 + 2), 0.85), cy = h * (0.1 + band * 0.35), sc = 0.55 + hash(c * 5 + 3) * 0.7, depthK = 0.55 + 0.45 * (1 - band);
      const n = 12 + Math.floor(hash(c * 5 + 4) * 8);
      for (let i = 0; i < n; i++) { const a = (i / n - 0.5) * 2, px = cx + a * 120 * sc * depthK, py = cy - Math.sin((a * 0.5 + 0.5) * PI) * 38 * sc * depthK + hash(i + c) * 12, r = (26 + hash(i * 3 + c) * 30) * sc * depthK; puff(px, py, r, 1); }
    }
    const gl = g.createRadialGradient(su * w, sv * h, 0, su * w, sv * h, 120); gl.addColorStop(0, 'rgba(255,240,200,0.85)'); gl.addColorStop(0.2, 'rgba(255,226,165,0.42)'); gl.addColorStop(1, 'rgba(255,214,150,0)');
    for (const wrap of [-w, 0, w]) { g.save(); g.translate(wrap, 0); g.fillStyle = gl; g.fillRect(su * w - 120, sv * h - 120, 240, 240); g.restore(); }
  });
}
// HDR sun disc + soft halo that always faces the camera (drives bloom / flare)
const sunDisc = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), new THREE.MeshBasicMaterial({ map: canvasTex(256, 256, (g, w) => { const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.1, 'rgba(255,250,235,1)'); r.addColorStop(0.28, 'rgba(255,225,160,0.5)'); r.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); }), color: new THREE.Color(2.8, 2.35, 1.7), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
sunDisc.position.copy(SUN_DIR).multiplyScalar(330); sunDisc.visible = false; sunDisc.onBeforeRender = (r, s, cam) => { sunDisc.quaternion.copy(cam.quaternion); }; scene.add(sunDisc);
const fillL = new THREE.DirectionalLight(0xc6dcff, 0); fillL.castShadow = false; scene.add(fillL); scene.add(fillL.target);
if (!TOON) { // sky -> environment map, so clear-coat plastic reflects the sky
  const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene();
  es.add(new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), new THREE.MeshBasicMaterial({ map: skyTex.sun, side: THREE.BackSide })));
  scene.environment = pm.fromScene(es, 0.02).texture; scene.environmentIntensity = 0.35; pm.dispose();
}
const tex2 = (w, h, draw, rx, ry) => { const t = canvasTex(w, h, draw); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); return t; };
const grassTex = tex2(512, 512, (g, w) => { g.fillStyle = '#3a8c34'; g.fillRect(0, 0, w, w); for (let i = 0; i < 6000; i++) { const x = hash(i) * w, y = hash(i + 9) * w; g.strokeStyle = hash(i + 3) > 0.5 ? 'rgba(130,205,70,0.4)' : 'rgba(15,70,30,0.4)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (hash(i + 5) - 0.5) * 6, y - 4 - hash(i + 7) * 9); g.stroke(); } }, 90, 90);
const walkTex = tex2(512, 512, (g, w) => { g.fillStyle = '#929eac'; g.fillRect(0, 0, w, w); for (let i = 0; i < 2200; i++) { g.fillStyle = hash(i + 1) > 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(60,80,110,0.12)'; g.fillRect(hash(i) * w, hash(i + 2) * w, 3 + hash(i + 3) * 8, 3 + hash(i + 4) * 8); } g.fillStyle = 'rgba(70,90,120,0.35)'; g.fillRect(0, 0, w, 5); g.fillRect(0, 0, 5, w); g.fillRect(w / 2 - 2, 0, 3, w); }, 50, 1.2);
const roadTex = tex2(512, 512, (g, w) => { g.fillStyle = '#626c78'; g.fillRect(0, 0, w, w); for (let i = 0; i < 3500; i++) { g.fillStyle = hash(i + 1) > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.16)'; g.fillRect(hash(i) * w, hash(i + 2) * w, 2 + hash(i + 3) * 4, 2 + hash(i + 4) * 4); } }, 50, 2);
const flat = (w, d, tex, x, y, z, rough = 0.9) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), txm(tex, rough)); m.rotation.x = -PI / 2; m.position.set(x, y, z); m.receiveShadow = true; street.add(m); return m; };
flat(700, 700, grassTex, 0, 0, 0, 1);
flat(700, 6, walkTex, 0, 0.03, 0, 0.8);
flat(700, 12, roadTex, 0, 0.02, 10.2, 0.85);
{ const cb = M(RB(700, 0.4, 0.5, 0.05), 0xb8c3cc, 0); cb.position.set(0, 0.2, 3.9); street.add(cb); const cb2 = M(RB(700, 0.4, 0.5, 0.05), 0xb8c3cc, 0); cb2.position.set(0, 0.2, 16.3); street.add(cb2);
  for (let i = 0; i < 64; i++) { const d = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.32), new THREE.MeshBasicMaterial({ color: 0xe9e2b0 })); d.rotation.x = -PI / 2; d.position.set(-130 + i * 8, 0.04, 10.2); street.add(d); } }
const sidingTex = {};
const siding = c => sidingTex[c] ??= tex2(256, 256, (g, w) => { g.fillStyle = hex(c); g.fillRect(0, 0, w, w); for (let y = 0; y < 8; y++) { g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(0, y * 32 + 29, w, 3); g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(0, y * 32, w, 3); } }, 1, 1);
const PAL = [[0xd8c288, 0x2e3d63, 0x23324f], [0x9fb89b, 0x6b3a2e, 0x7a3b3b], [0xe6b4a2, 0x2e3d63, 0x2f6f73], [0xb9a8cf, 0x4a3b55, 0x2e3d63], [0xf0e2c0, 0x6b3a2e, 0x23324f], [0x9dc0d8, 0x333b4d, 0xb5483a]];
const TRIM = 0xf7f3ea, GLASS = new THREE.MeshPhysicalMaterial({ color: 0x8cc4ee, roughness: 0.06, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6 });
function house(x, z, ry, p) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; street.add(g);
  const wm = txm(siding(p[0]), 0.7); const add = (m, px, py, pz) => { m.position.set(px, py, pz); g.add(m); return m; };
  add(M(RB(16, 9, 11, 0.12), 0, 0, wm), 0, 4.5, 0);
  const tg = siding(p[0]).clone(); tg.repeat.set(0.125, 0.125); tg.needsUpdate = true;
  const sh = new THREE.Shape(); sh.moveTo(-8, 0); sh.lineTo(8, 0); sh.lineTo(0, 6.5); sh.closePath();
  const gab = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 10.6, bevelEnabled: false }), txm(tg, 0.7)); gab.castShadow = gab.receiveShadow = true; add(gab, 0, 9, -5.3);
  for (const s of [1, -1]) { const r = M(RB(11.2, 0.5, 12, 0.08), p[1], 0); r.rotation.z = -s * 0.68; add(r, s * 4.45, 12.55, 0); }
  add(M(RB(1.6, 5.2, 1.6, 0.06), 0xa5483a, 0), 5.2, 12.2, -1.5);
  const win = (px, py, pz, w, h) => { add(M(RB(w + 0.5, h + 0.5, 0.35, 0.05), TRIM, 0), px, py, pz); add(new THREE.Mesh(RB(w, h, 0.12, 0.03), GLASS), px, py, pz + 0.15); add(M(RB(0.14, h, 0.2, 0.02), TRIM, 0), px, py, pz + 0.24); add(M(RB(w, 0.14, 0.2, 0.02), TRIM, 0), px, py, pz + 0.24); };
  win(-4.8, 3.6, 5.6, 2.4, 2.9); win(4.8, 3.6, 5.6, 2.4, 2.9); win(0, 11.3, 5.45, 2.6, 3.2); win(-5.4, 7.7, 5.6, 2.0, 2.0); win(5.4, 7.7, 5.6, 2.0, 2.0);
  add(M(RB(2.7, 4.5, 0.3, 0.05), TRIM, 0), 0, 2.25, 5.62); add(M(RB(2.2, 4.1, 0.3, 0.06), p[2], 0), 0, 2.1, 5.78); add(M(SPH(0.11, 10), 0xe6c35a, 0), 0.75, 2.0, 6.0);
  add(M(RB(7.6, 0.45, 3.4, 0.08), p[1], 0), 0, 5.5, 7.1); for (const s of [1, -1]) add(M(RB(0.34, 5.4, 0.34, 0.05), TRIM, 0), 3.3 * s, 2.7, 8.5);
  add(M(RB(4.4, 0.35, 1.6, 0.05), 0xcfc8bc, 0), 0, 0.18, 6.9); add(M(RB(5.6, 0.2, 0.8, 0.04), 0xcfc8bc, 0), 0, 0.1, 7.9);
  return g;
}
for (let i = 0; i < 9; i++) house(-96 + i * 24, -16, 0, PAL[i % 6]);
for (let i = 0; i < 7; i++) house(-72 + i * 24, 78, PI, PAL[(i + 3) % 6]);
{ // white picket fence (instanced) + rails
  const n = 300, geo = RB(0.34, 1.9, 0.2, 0.05), im = new THREE.InstancedMesh(geo, TOON ? toonMat(TRIM) : vinylMat(TRIM), n), d = new THREE.Object3D();
  for (let i = 0; i < n; i++) { d.position.set(-120 + i * 0.8, 0.95, -4.6); d.updateMatrix(); im.setMatrixAt(i, d.matrix); } im.castShadow = im.receiveShadow = true; street.add(im);
  for (const y of [0.55, 1.45]) { const r = M(RB(240, 0.16, 0.14, 0.03), TRIM, 0); r.position.set(0, y, -4.75); street.add(r); } }
function lamp(x) { const g = new THREE.Group(); g.position.set(x, 0, 3.2); street.add(g); const pole = M(new THREE.CylinderGeometry(0.17, 0.24, 13, 10), 0x56627e, 0); pole.position.y = 6.5; g.add(pole);
  const arm = M(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new V3(0, 12.4, 0), new V3(0, 14.2, 0), new V3(2.9, 14.0, 0)), 14, 0.13, 8), 0x56627e, 0); g.add(arm);
  const head = M(RB(1.6, 0.35, 0.8, 0.12), 0x56627e, 0); head.position.set(3.0, 13.85, 0); g.add(head); const bulb = new THREE.Mesh(RB(1.2, 0.1, 0.6, 0.04), new THREE.MeshBasicMaterial({ color: 0xcfcfcf })); bulb.position.set(3.0, 13.64, 0); g.add(bulb); g.rotation.y = -PI / 2; }
for (let i = -4; i < 8; i++) lamp(-27 + i * 36);
function mailbox(x) { const p = M(RB(0.2, 2.4, 0.2, 0.04), 0x2a2f3f, 0); p.position.set(x, 1.2, -3.7); street.add(p); const b = M(RB(0.9, 0.75, 1.7, 0.18), 0x2f4a7c, 0); b.position.set(x, 2.7, -3.7); street.add(b); const f = M(RB(0.1, 0.5, 0.1, 0.02), 0xe34a3a, 0); f.position.set(x + 0.55, 2.9, -3.3); street.add(f); }
[-22, 2, 26, 50, -46].forEach(mailbox);
function streetTree(x, z, s = 1) { const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); street.add(g); const t = M(new THREE.CylinderGeometry(0.4, 0.55, 4.2, 10), 0x7b5535, 0); t.position.y = 2.1; g.add(t);
  [[0, 6.4, 0, 3.0], [-1.9, 5.5, 0.6, 2.2], [1.9, 5.7, -0.4, 2.3], [0.3, 8.0, 0.3, 2.1], [0.5, 5.3, 1.6, 2.0]].forEach(([a, b, c, r], i) => { const f = M(SPH(r, 18), i % 2 ? 0x3f9f48 : 0x57b44c, 0); f.position.set(a, b, c); g.add(f); }); }
[-34, -10, 14, 38, 62, -58, -82].forEach((x, i) => streetTree(x, -7.2 - (i % 2) * 0.5, 0.95 + (i % 3) * 0.12));
[-70, -44, -20, 6, 30, 56, 82].forEach((x, i) => streetTree(x + (i % 2) * 3, 25 + (i % 3) * 2, 1.0 + (i % 2) * 0.15));
for (let i = 0; i < 14; i++) { const b = M(SPH(0.9 + hash(i) * 0.4, 12), i % 2 ? 0x3e9a45 : 0x58b04e, 0); b.position.set(-100 + i * 15.5 + hash(i + 3) * 4, 0.7, -9.2); b.scale.y = 0.8; street.add(b); }
for (let i = 0; i < 5; i++) { const hl = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), txm(grassTex, 1)); hl.scale.set(90 + i * 20, 22 + (i % 2) * 14, 60); hl.position.set(-190 + i * 95, -4, -230 - (i % 2) * 40); hl.material.color = new THREE.Color(0.75, 0.9, 0.9); street.add(hl); }

// ---------- cast ----------
const guy = human({ name: 'guy', shirt: 0x3d7be0, hoodie: 0x2c5fb8, pants: 0x2b2f3a, hair: 0x4a2e1a, hairStyle: 'messy' });
const pal = human({ name: 'friend', shirt: 0xd8473b, pants: 0x34302c, hair: 0x15151a, hairStyle: 'slick', skin: 0xc68a5a, partyCol: 0x34c3ff });
const mayor = human({ name: 'mayor', shirt: 0x2a2a40, pants: 0x2a2a40, hair: 0x9a9aa0, hairStyle: 'slick', hat: 'top', sash: 0xc0392b, skin: 0xf0c49a });
const EX = [
  human({ shirt: 0xf2c94c, pants: 0x3b5b8a, hair: 0x7a3a1a, hairStyle: 'long', skin: 0xf6d0b0, partyCol: 0x6ee06e }),
  human({ shirt: 0x9b59b6, pants: 0x2b2f3a, hair: 0x15151a, hairStyle: 'bun', skin: 0x8d5a3a, partyCol: 0xffb030 }),
  human({ shirt: 0x2ecc71, pants: 0x4a3a2a, hair: 0xd9a441, hairStyle: 'messy', skin: 0xf1c27d, partyCol: 0xff4fa3 }),
  human({ shirt: 0xe67e22, pants: 0x2b2f3a, hair: 0x2a1a10, hairStyle: 'long', skin: 0xc68a5a, partyCol: 0x34c3ff }),
  human({ shirt: 0x1abc9c, pants: 0x34302c, hair: 0x4a2e1a, hairStyle: 'slick', skin: 0xf6d0b0, partyCol: 0xffe14a }),
  human({ shirt: 0xff6fa8, pants: 0x3b5b8a, hair: 0x15151a, hairStyle: 'messy', skin: 0x8d5a3a, partyCol: 0x6ee06e }),
  human({ shirt: 0x95a5a6, pants: 0x2b2f3a, hair: 0xb04a2a, hairStyle: 'bun', skin: 0xf1c27d, partyCol: 0xff4fa3 }),
  human({ shirt: 0x34495e, pants: 0x4a3a2a, hair: 0xd9a441, hairStyle: 'long', skin: 0xf6d0b0, partyCol: 0xffb030 }),
];
const dwayne = makeRock(0.3);
const drg = makeDragon(), grf = makeGriffin(), bot = makeRobot();
const cat = makeCritter('cat'), owl = makeCritter('owl'), fox = makeCritter('fox'), bun = makeCritter('bunny'), ham = makeCritter('hamster');
ACT.forEach(a => scene.add(a.root));
PROPS.forEach(p => scene.add(p));

// ---------- helpers ----------
function put(a, x, y, z, ry = 0, s = 1) { const o = a.root || a; o.visible = true; o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.setScalar(s); return a; }
function attach(a, parent, x = 0, y = 0, z = 0) { const o = a.root || a; parent.add(o); o.visible = true; o.position.set(x, y, z); return a; }
const wp = o => { scene.updateMatrixWorld(true); return o.getWorldPosition(new V3()); };
function boxOf(list) { scene.updateMatrixWorld(true); const b = new THREE.Box3(); list.forEach(o => b.expandByObject(o.root || o)); return b; }
function headBox(r) { scene.updateMatrixWorld(true); return new THREE.Box3().expandByObject(r.head); }
function ptsBox(pts, pad = 0) { const b = new THREE.Box3(); pts.forEach(p => b.expandByPoint(Array.isArray(p) ? new V3(...p) : p)); return b.expandByScalar(pad); }
const SAFE = { x: 0.86, top: 0.86, bot: -0.31 }, SHIFT = (SAFE.top + SAFE.bot) / 2, HALFY = (SAFE.top - SAFE.bot) / 2;
function setProj(fov) { camera.fov = fov; camera.aspect = W / H; camera.updateProjectionMatrix(); camera.projectionMatrix.elements[9] = -SHIFT; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); }
function basis(f, roll) { let up = new V3(0, 1, 0); if (Math.abs(f.y) > 0.995) up.set(0, 0, -1); const r = new V3().crossVectors(f, up).normalize(); const u = new V3().crossVectors(r, f).normalize(); if (roll) { r.applyAxisAngle(f, roll); u.applyAxisAngle(f, roll); } return { r, u }; }
const MIN_CAM_Y = 0.35;
function fit(box, opts = {}) {
  // keep the camera above the ground: ease a low angle toward level until it fits
  let o = { ...opts }, r;
  for (let i = 0; i < 40; i++) { r = fit0(box, o); if (r.pos.y >= MIN_CAM_Y || (o.pitch ?? 0.1) >= 0.02) break; o.pitch = (o.pitch ?? 0.1) * 0.88 + 0.004; }
  if (r.pos.y < MIN_CAM_Y) r.pos.y = MIN_CAM_Y;
  return r;
}
function fit0(box, { yaw = 0, pitch = 0.1, zoom = 1, fov = 35, roll = 0 } = {}) {
  const c = box.getCenter(new V3()); const dir = new V3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)); const f = dir.clone().negate(); const { r, u } = basis(f, roll);
  const cs = []; for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) cs.push(new V3(x, y, z));
  const ty = Math.tan(fov * PI / 360), tx = ty * W / H;
  const ok = d => { const cp = c.clone().addScaledVector(dir, d); for (const p of cs) { const v = p.clone().sub(cp); const z = v.dot(f); if (z < 0.05) return false; if (Math.abs(v.dot(r) / (z * tx)) > SAFE.x || Math.abs(v.dot(u) / (z * ty)) > HALFY) return false; } return true; };
  let lo = 0.05, hi = 600; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; ok(m) ? hi = m : lo = m; }
  return { pos: c.clone().addScaledVector(dir, hi * Math.max(1, zoom)), look: c, up: u, fov };
}
function cam(pos, look, fov = 40, roll = 0) { const p = new V3(...pos), l = new V3(...look); const { u } = basis(l.clone().sub(p).normalize(), roll); return { pos: p, look: l, up: u, fov }; }
function applyCam(c) { camera.position.copy(c.pos); camera.up.copy(c.up); camera.lookAt(c.look); setProj(c.fov); }
function proj(p) { const v = p.clone().project(camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; }

// ---------- cinematic post (vinyl look): DOF -> bloom -> tone map -> grade (split-tone, chroma fringe, vignette, grain) ----------
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, grain: { value: 0.035 }, ca: { value: 0.0025 }, vig: { value: 0.38 }, sat: { value: 1.22 }, warm: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, grain, ca, vig, sat, warm; varying vec2 vUv;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time * 7.13) * 43758.5453); }
  void main(){
    vec2 d = vUv - 0.5; float r2 = dot(d, d);
    vec3 c = vec3(texture2D(tDiffuse, vUv + d * ca * r2 * 6.0).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - d * ca * r2 * 6.0).b);
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(c, c * vec3(0.86, 1.0, 1.1) + vec3(-0.012, 0.010, 0.030), (1.0 - smoothstep(0.0, 0.5, l)) * 0.7);          // teal shadows
    c = mix(c, c * vec3(1.07, 1.0, 0.90) + vec3(0.020, 0.006, -0.012) * warm, smoothstep(0.55, 1.0, l) * 0.4);      // peach highlights
    c = mix(vec3(l), c, sat);
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.35);                                                                       // gentle S-curve
    c *= 1.0 - vig * smoothstep(0.30, 1.0, r2 * 2.0);
    c += (h(vUv * vec2(1080.0, 1920.0)) - 0.5) * grain;
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }`
};
let composer = null, dofPass = null, bloomPass = null, gradePass = null;
if (!TOON) {
  const rt = new THREE.WebGLRenderTarget(W * RS, H * RS, { type: THREE.HalfFloatType, samples: 2 });
  composer = new EffectComposer(renderer, rt); composer.setPixelRatio(1); composer.setSize(W * RS, H * RS);
  composer.addPass(new RenderPass(scene, camera));
  dofPass = new BokehPass(scene, camera, { focus: 10, aperture: 0.0004, maxblur: 0.012 }); composer.addPass(dofPass);
  bloomPass = new UnrealBloomPass(new THREE.Vector2(W * RS / 2, H * RS / 2), 0.34, 0.65, 0.92); composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  gradePass = new ShaderPass(GradeShader); composer.addPass(gradePass);
}
// render the current scene through camera c = { pos, look, up, fov }.  o.dof: depth-of-field amount (0 off, 1 normal, 2 shallow); o.grain/o.vig/o.sat tweak the grade
function render3D(c, o = {}) {
  applyCam(c);
  if (!composer) { renderer.render(scene, camera); return; }
  const dist = Math.max(1.5, o.focus ?? camera.position.distanceTo(c.look)), amt = o.dof ?? 1;
  dofPass.enabled = amt > 0; dofPass.uniforms.focus.value = dist; dofPass.uniforms.aperture.value = 0.0045 * amt / dist; dofPass.uniforms.maxblur.value = 0.006 + 0.006 * Math.min(2, amt);
  bloomPass.strength = o.bloom ?? 0.34;
  gradePass.uniforms.time.value = (T % 10) + 0.123; gradePass.uniforms.grain.value = o.grain ?? 0.035; gradePass.uniforms.vig.value = o.vig ?? 0.38; gradePass.uniforms.sat.value = o.sat ?? 1.22;
  composer.render();
}

// ---------- overlay ----------
// ---------- vinyl-look captions + bubble tags ----------
const CAPCOL = ['#ffd21f', '#5df2c4', '#ff7ab8', '#52d6ff'];
function captionV(t) {
  let ci = -1; for (let i = 0; i < CHUNKS.length; i++) if (CHUNKS[i][0] <= t + 0.02) ci = i; if (ci < 0) return;
  const [c0, c1, idx] = CHUNKS[ci]; if (t > c1 + 0.6 && (ci + 1 >= CHUNKS.length || CHUNKS[ci + 1][0] > t + 0.6)) return;
  const words = idx.map(i => WORDS[i]); let act = 0; words.forEach((w, i) => { if (w[0] <= t) act = i; });
  const g = octx; let px = 80; const font = () => `700 ${px}px Fredoka, InterB, Arial Black, sans-serif`;
  const meas = () => { g.font = font(); return words.map(w => g.measureText(w[2]).width); };
  let ws = meas(), gap = 26, tot = ws.reduce((a, b) => a + b, 0) + gap * (ws.length - 1); while (tot > W - 80) { px -= 4; ws = meas(); tot = ws.reduce((a, b) => a + b, 0) + gap * (ws.length - 1); }
  const born = Math.min(1, Math.max(0, (t - c0) / 0.12)), chunkPop = 0.88 + 0.12 * (1 - Math.pow(1 - born, 3));
  let x = (W - tot) / 2; const y = 930;
  g.textBaseline = 'middle'; g.textAlign = 'center'; g.lineJoin = 'round'; g.font = font();
  words.forEach((w, i) => {
    const a = i === act, age = Math.max(0, t - w[0]), s = chunkPop * (a ? 1.04 + 0.16 * Math.max(0, 1 - age / 0.16) * (1 - age / 0.16) : 1);
    g.save(); g.translate(x + ws[i] / 2, y + (a ? -4 * Math.max(0, 1 - age / 0.12) : 0)); g.scale(s, s); g.font = font();
    g.lineWidth = px * 0.3; g.strokeStyle = 'rgba(8,12,34,0.5)'; g.strokeText(w[2], 0, px * 0.1);       // soft sticker shadow
    g.lineWidth = px * 0.22; g.strokeStyle = '#101636'; g.strokeText(w[2], 0, 0);                         // navy outline
    g.fillStyle = a ? CAPCOL[ci % 4] : '#ffffff'; g.fillText(w[2], 0, 0);
    g.restore(); x += ws[i] + gap;
  });
}
// floating outlined bubble number / label above a character (project a world point with proj(wp(rig.head)))
function bubble(text, x, y, size = 64, fill = '#ffb020', pop = 1, rot = -0.07) {
  const g = octx; g.save(); g.translate(x, y + Math.sin(T * 3 + x) * 4); g.rotate(rot); g.scale(pop, pop);
  g.font = `700 ${size}px Fredoka, InterB, Arial Black, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.lineWidth = size * 0.3; g.strokeStyle = 'rgba(8,12,34,0.45)'; g.strokeText(text, 0, size * 0.08);
  g.lineWidth = size * 0.24; g.strokeStyle = '#101636'; g.strokeText(text, 0, 0);
  const gr = g.createLinearGradient(0, -size * 0.5, 0, size * 0.5); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.28, fill); gr.addColorStop(1, fill);
  g.fillStyle = gr; g.fillText(text, 0, 0); g.restore();
}
const bubbleAt = (rig, text, lift = 1.2, size = 64, fill = '#ffb020', pop = 1) => { const p = wp(rig.head); p.y += lift; const [x, y] = proj(p); bubble(text, x, y, size, fill, pop); };
// four-point sparkle glint (additive), for vinyl highlights / celebration
function glint(x, y, s = 30, a = 0.9, rot = 0) {
  const g = octx; g.save(); g.translate(x, y); g.rotate(rot); g.globalCompositeOperation = 'lighter'; g.fillStyle = `rgba(255,244,214,${a})`;
  g.beginPath(); g.moveTo(0, -s); g.quadraticCurveTo(0, 0, s * 0.18, 0); g.quadraticCurveTo(0, 0, 0, s); g.quadraticCurveTo(0, 0, -s * 0.18, 0); g.quadraticCurveTo(0, 0, 0, -s); g.fill();
  g.beginPath(); g.moveTo(-s * 0.7, 0); g.quadraticCurveTo(0, 0, 0, s * 0.12); g.quadraticCurveTo(0, 0, s * 0.7, 0); g.quadraticCurveTo(0, 0, 0, -s * 0.12); g.quadraticCurveTo(0, 0, -s * 0.7, 0); g.fill(); g.restore();
}
function sparkles(cx, cy, t, n = 10, spread = 220, seed = 0) { for (let i = 0; i < n; i++) { const k = (t * 0.9 + hash(i + seed) * 3) % 1; glint(cx + (hash(i + seed + 20) - 0.5) * spread * 2, cy + (hash(i + seed + 40) - 0.5) * spread * 1.4 - k * 40, 10 + 22 * Math.sin(k * PI) * hash(i + seed + 60), Math.sin(k * PI), hash(i + seed + 80) * 1.2); } }
function caption(t) {
  if (!TOON) return captionV(t);
  let ci = -1; for (let i = 0; i < CHUNKS.length; i++) if (CHUNKS[i][0] <= t + 0.02) ci = i; if (ci < 0) return;
  const [c0, c1, idx] = CHUNKS[ci]; if (t > c1 + 0.6 && (ci + 1 >= CHUNKS.length || CHUNKS[ci + 1][0] > t + 0.6)) return;
  const words = idx.map(i => WORDS[i]); let act = 0; words.forEach((w, i) => { if (w[0] <= t) act = i; });
  let px = 62; const g = octx; const meas = () => { g.font = `900 ${px}px InterB, Arial Black, sans-serif`; return words.map(w => g.measureText(w[2].toUpperCase()).width); };
  let ws = meas(), gap = 34, tot = ws.reduce((a, b) => a + b, 0) + gap * (ws.length - 1); while (tot > W - 70) { px -= 4; ws = meas(); tot = ws.reduce((a, b) => a + b, 0) + gap * (ws.length - 1); }
  let x = (W - tot) / 2; const y = 930; g.textBaseline = 'middle'; g.lineJoin = 'round';
  words.forEach((w, i) => { const s = i === act ? 1.08 : 1; g.save(); g.translate(x + ws[i] / 2, y); g.scale(s, s); g.textAlign = 'center'; g.lineWidth = 16; g.strokeStyle = '#121218'; g.strokeText(w[2].toUpperCase(), 0, 0); g.fillStyle = i === act ? (w[3] === 'C' ? '#3fe0ff' : '#ffd21f') : '#ffffff'; g.fillText(w[2].toUpperCase(), 0, 0); g.restore(); x += ws[i] + gap; });
}
function vignette() { if (!TOON) return; const g = octx, gr = g.createRadialGradient(W / 2, H * 0.45, H * 0.3, W / 2, H * 0.45, H * 0.75); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.32)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
function speed(cx = W / 2, cy = H * 0.4, n = 46, col = 'rgba(255,255,255,0.55)') { const g = octx; g.strokeStyle = col; for (let i = 0; i < n; i++) { const a = hash(i + 200) * 2 * PI, r0 = 260 + hash(i + 300) * 200, r1 = r0 + 160 + hash(i + 400) * 260; g.lineWidth = 2 + hash(i + 500) * 4; g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.stroke(); } }
function confetti(seed = 0) { const g = octx, cols = ['#ff4fa3', '#ffd21f', '#34c3ff', '#6ee06e', '#ff8a30']; for (let i = 0; i < 90; i++) { g.save(); g.translate(hash(i + seed) * W, hash(i + seed + 50) * H * 0.62); g.rotate(hash(i + seed + 99) * 6); g.fillStyle = cols[i % 5]; g.fillRect(-7, -4, 14, 8); g.restore(); } }
function impact(text, x, y, size, fill, rot = -0.08) { const g = octx; g.save(); g.translate(x, y); g.rotate(rot); g.font = `900 ${size}px InterB, Arial Black, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = size * 0.22; g.strokeStyle = '#121218'; g.strokeText(text, 0, 0); g.fillStyle = fill; g.fillText(text, 0, 0); g.restore(); }
function flash(a, col = '255,250,230') { octx.fillStyle = `rgba(${col},${a})`; octx.fillRect(0, 0, W, H); }
function shakeLines() { const g = octx; g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 5; g.lineCap = 'round'; for (let i = 0; i < 10; i++) { const x = 60 + hash(i + 900) * (W - 120), y = 520 + hash(i + 901) * 300; g.beginPath(); g.moveTo(x - 18, y); g.lineTo(x - 6, y - 8); g.lineTo(x + 6, y + 8); g.lineTo(x + 18, y); g.stroke(); } }
function clockBlur(p) { const [x, y] = proj(p); const g = octx; g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 6; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(x, y, 34 + i * 12, -0.4 + i, 1.4 + i); g.stroke(); } }

// ---------- reset ----------
function reset() {
  ACT.forEach(a => { scene.add(a.root); a.root.visible = false; a.root.position.set(0, 0, 0); a.root.rotation.set(0, 0, 0); a.root.scale.setScalar(1); a.pose && a.pose(); if (a.kind === 'human') { a.face({}); a.party.visible = false; } if (a.kind === 'rock') a.face(); if (a.face && a.kind !== 'human' && a.kind !== 'rock') a.face({ eyes: 'normal', mouth: 'smile' }); });
  PROPS.forEach(p => { scene.add(p); p.visible = false; p.position.set(0, 0, 0); p.rotation.set(0, 0, 0); p.scale.setScalar(1); });
  gift.userData.lid.visible = true; gift.userData.glow.visible = false;
  banner.visible = true; race.visible = false; fountain.visible = true; drops.visible = true; ped.visible = false; statue.visible = false; drape.visible = false; rim.intensity = 0;
  drops.children.forEach((d, i) => d.position.y = 2.6 + hash(i + 3) * 0.6); drawClock(9, 0); mood('day');
}

