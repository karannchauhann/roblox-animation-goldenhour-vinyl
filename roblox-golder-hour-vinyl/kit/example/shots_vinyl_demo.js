// "The Wave" — 10 s demo in the Vinyl Golden Hour look.  Build: cat engine.js example/shots_vinyl_demo.js > film.js   (data.js from example/make_demo_data.py)
// Shows: the STREET set, glossy vinyl cast with outfit options, DOF per shot, motion-blur sub-frames, bubble tags, sparkles, new captions.

// ---------- motion helpers ----------
const ss = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const cl = x => Math.max(0, Math.min(1, x));
const lerp = (a, b, k) => a + (b - a) * k;
const DEF = { yaw: 0, pitch: 0.1, zoom: 1, fov: 35, roll: 0 };
function mv(box, k, a, b = {}, hand = 0) {
  const q = ss(k), o = {};
  for (const key in DEF) { const va = a[key] ?? DEF[key], vb = b[key] ?? va; o[key] = va + (vb - va) * q; }
  if (hand) { o.yaw += Math.sin(T * 1.3) * 0.025 * hand; o.pitch += Math.sin(T * 1.7 + 1) * 0.018 * hand; }
  return fit(box, o);
}
const walk = (t, amp = 0.6, f = 9) => ({ lL: Math.sin(t * f) * amp, lR: -Math.sin(t * f) * amp, aLx: -Math.sin(t * f) * amp * 0.8, aRx: Math.sin(t * f) * amp * 0.8 });
const popIn = u => u <= 0 ? 0 : u < 0.22 ? 1.22 * Math.sin(u / 0.22 * PI / 2) : 1.22 - 0.22 * ss((u - 0.22) / 0.15);
// big wave: arm swung out and up, swaying (side 'L' = character's left arm at +x, 'R' = right arm)
const wave = (t, ph = 0, side = 'R', amt = 1) => { const z = 2.35 + Math.sin(t * 10 + ph) * 0.4 * amt; return side === 'R' ? { aRz: z } : { aLz: z }; };

// ---------- cast (golden-hour palette) ----------
const me = human({ name: 'me', shirt: 0x1f9d63, pants: 0x2c2f38, hair: 0x2a1c16, hairStyle: 'messy', skin: 0xeebb8e, shoe: 0xe9eef2 });
const CROWD = [
  human({ shirt: 0xe0503a, stripe: [0xe0503a, 0x16161f], pants: 0x16161f, hair: 0xd8431f, hairStyle: 'messy', skin: 0xf2cba4 }),                      // 0 striped
  human({ shirt: 0xf3c623, pants: 0xf3c623, hair: 0xe0561f, hairStyle: 'long', skin: 0xf6d0b0, shoe: 0xf4e9d2 }),                                     // 1 yellow set
  human({ shirt: 0xf6efe2, jacket: 0x6c3f8f, pants: 0x2b2f3a, hair: 0x1a1a1f, hairStyle: 'slick', skin: 0x8d5a3a }),                                // 2 plum jacket
  human({ shirt: 0xe9f0f7, jacket: 0x7fa8d8, pants: 0x15151a, hair: 0x4a2e1a, hairStyle: 'messy', skin: 0xf1c27d }),                                // 3 denim
  human({ shirt: 0x1fa6a0, hoodie: 0x178882, pants: 0x3b3f4a, hair: 0x15151a, hairStyle: 'slick', skin: 0xc68a5a }),                                // 4 teal hoodie
  human({ shirt: 0xff7aa8, stripe: [0xff7aa8, 0xffffff], pants: 0x3b5b8a, hair: 0x15151a, hairStyle: 'bun', skin: 0xc68a5a }),                       // 5 pink stripes
  human({ shirt: 0xffffff, jacket: 0xe8913a, tie: 0x16161f, pants: 0xe8913a, hair: 0xe0b04a, hairStyle: 'slick', skin: 0xf6d0b0 }),                  // 6 orange suit
  human({ shirt: 0x1d3a6e, sleeve: 0xf4f4f4, pants: 0x2b2f3a, hair: 0x2a1a10, hairStyle: 'messy', skin: 0xc68a5a }),                                // 7 varsity
  human({ shirt: 0x8fd23a, pants: 0x4a3a2a, hair: 0xb04a2a, hairStyle: 'bun', skin: 0xf1c27d }),                                                    // 8 lime
  human({ shirt: 0xb497e8, pants: 0x2b2f3a, hair: 0xd9a441, hairStyle: 'long', skin: 0xf6d0b0 }),                                                    // 9 lilac
];
ACT.forEach(a => scene.add(a.root));
const cheer = (r, t, i, side = 'R', amt = 1) => { r.pose({ ...wave(t, i * 0.9, side, amt), y: Math.abs(Math.sin(t * 6 + i)) * 0.12 }); r.face({ eyes: i % 2 ? 'happy' : 'normal', mouth: i % 3 ? 'grin' : 'smile', blush: i % 4 === 0 }); };
const OPT = { vig: 0.4 };

// ---------- shots ----------
const S = [];
const shot = (t0, t1, fn, opt = {}) => S.push({ t0, t1, fn, ...opt });

shot(0.00, 1.45, (u, t, k) => { // 1  hero: low angle, me walking toward the sun, camera pulls back
  const x = lerp(-5, 2.5, k); mood('sun', x, 0); put(me, x, 0, 0, PI / 2); me.pose(walk(t, 0.55, 9)); me.face({ mouth: 'flat' });
  const b = boxOf([me]);
  return { cam: mv(b, k, { yaw: 1.5, pitch: -0.17, zoom: 1.18, fov: 52 }, { yaw: 1.36, pitch: -0.08, zoom: 1.0 }, 1), dof: 1.2 };
});
shot(1.45, 3.0, (u, t, k) => { // 2  the neighbors wave (front view, push in), counters pop up
  mood('sun', 0, -1); put(CROWD[0], -1.5, 0, -1.4, 0.18); put(CROWD[1], 1.5, 0, -1.8, -0.18); cheer(CROWD[0], t, 0, 'R'); cheer(CROWD[1], t, 1, 'L');
  const b = ptsBox([[-2.6, 0.2, -2.2], [2.6, 5.4, -1.0]]);
  return { cam: mv(b, k, { yaw: 0.4, pitch: 0.1, zoom: 1.2, fov: 40 }, { yaw: 0.12, pitch: 0.04, zoom: 1.0 }, 1), dof: 1.3,
    fx: () => { bubbleAt(CROWD[0], 'x1', 1.0, 70, '#ff8a3d', popIn(u - 0.1)); bubbleAt(CROWD[1], 'x2', 1.0, 70, '#ffc21f', popIn(u - 0.45)); } };
}, { blur: 2 });
shot(3.0, 4.1, (u, t, k) => { // 3  close-up: deadpan, hand starts to rise
  mood('sun', 1, 0); put(me, 1, 0, 0.6, 0.15); me.pose({ ...(k > 0.55 ? wave(t, 0, 'R', 0.5) : {}), aRz: k > 0.55 ? 0.2 + 2.1 * ss((k - 0.55) / 0.3) : 0.07, hy: -0.12 + 0.15 * k });
  me.face({ mouth: k > 0.7 ? 'smile' : 'flat', eyes: k > 0.7 ? 'happy' : 'normal', lx: 0.8, ly: 0.2 });
  put(CROWD[3], -4.6, 0, -3.2, 0.3); cheer(CROWD[3], t, 3); put(CROWD[4], 5.2, 0, -3.6, -0.3); cheer(CROWD[4], t, 4);
  return { cam: mv(headBox(me), k, { yaw: 0.42, pitch: 0.02, zoom: 1.1, fov: 30 }, { yaw: 0.2, pitch: 0.05, zoom: 1.0 }, 1.2), dof: 1.8 };
});
shot(4.1, 5.3, (u, t, k) => { // 4  I wave back — neighbors explode with joy behind me
  mood('sun', 0, -0.6); put(me, 1.0, 0, 0.4, -0.35); me.pose({ ...wave(t, 0, 'R', 1.1), y: Math.abs(Math.sin(t * 6)) * 0.1 }); me.face({ mouth: 'grin', eyes: 'happy', blush: true });
  put(CROWD[0], -3.0, 0, -2.4, 0.5); cheer(CROWD[0], t, 0, 'R', 1.3); put(CROWD[1], -0.2, 0, -3.4, 0.2); cheer(CROWD[1], t, 1, 'L', 1.3); put(CROWD[2], -5.6, 0, -3.8, 0.6); cheer(CROWD[2], t, 2, 'R');
  const b = ptsBox([[-0.6, 0.2, -0.2], [3.0, 6.0, 1.0]]);
  return { cam: mv(b, k, { yaw: -0.7, pitch: -0.02, zoom: 1.1, fov: 40 }, { yaw: -0.3, pitch: 0.08, zoom: 1.0 }, 1), dof: 1.2,
    fx: () => { const [x, y] = proj(wp(me.head)); sparkles(x, y - 40, t, 12, 190, 3); bubbleAt(CROWD[1], 'x5', 1.0, 74, '#5df2c4', popIn(u - 0.3)); } };
}, { blur: 2 });
shot(5.3, 6.55, (u, t, k) => { // 5  crane up behind me: the whole street lines the sidewalk, waving
  mood('sun', 8, 0); put(me, 0, 0, 0, PI / 2); me.pose({ ...walk(t, 0.4, 8), ...wave(t, 0, 'R'), y: Math.abs(Math.sin(t * 8)) * 0.06 }); me.face({ mouth: 'laugh', eyes: 'happy' });
  CROWD.forEach((c, i) => { const side = i % 2 ? 1 : -1, j = Math.floor(i / 2); put(c, 3.6 + j * 3.4, 0, side * 2.3, side > 0 ? PI : 0); cheer(c, t, i, i % 2 ? 'L' : 'R'); });
  const b = ptsBox([[-1.5, 0, -3], [15, 5.6, 3]]);
  return { cam: mv(b, k, { yaw: -1.5, pitch: 0.08, zoom: 1.0, fov: 48 }, { yaw: -1.2, pitch: 0.62, zoom: 1.0 }), dof: 0.8,
    fx: () => { const [x, y] = proj(new V3(10, 8.2, 0)); bubble('x12', x, y, 112, '#ff8a3d', popIn(u - 0.15)); } };
});
shot(6.55, 7.75, (u, t, k) => { // 6  run! the crowd conga-follows him, camera ahead and low
  const x = lerp(-12, 3.5, k); mood('sun', x - 4, 0); put(me, x, 0, 0.6, PI / 2); me.pose({ ...walk(t, 0.9, 13), aRz: 0.3, y: Math.abs(Math.sin(t * 13)) * 0.18 }); me.face({ mouth: 'open', eyes: 'wide', sweat: true });
  const crowd = [0, 1, 2, 3, 4, 5].map(i => CROWD[i]);
  crowd.forEach((c, i) => { put(c, x - 3.0 - i * 2.5, 0, 0.5 + (i % 2 ? -0.9 : 0.5), PI / 2); c.pose({ ...walk(t + i * 0.3, 0.85, 13), ...wave(t, i, i % 2 ? 'L' : 'R'), y: Math.abs(Math.sin(t * 13 + i)) * 0.18 }); c.face({ mouth: 'grin', eyes: 'happy' }); });
  const b = boxOf([me, crowd[0]]);
  return { cam: mv(b, k, { yaw: 1.42, pitch: -0.14, zoom: 1.0, fov: 50 }, { yaw: 1.2, pitch: -0.04, zoom: 1.0 }, 1.6), dof: 1.4 };
}, { blur: 2, shutter: 0.045 });
shot(7.75, 8.7, (u, t, k) => { // 7  extreme close-up: panic, blurry crowd behind
  mood('sun', 0, -1); put(me, 0.3, 0, 0.8, -0.1); me.pose({ hz: Math.sin(t * 22) * 0.03 }); me.face({ mouth: 'wavy', eyes: 'wide', sweat: true, brow: 'sad', lx: Math.sin(t * 7), ly: 0 });
  [2, 3, 5, 6, 7, 8].forEach((ci, i) => { const c = CROWD[ci]; put(c, -6.5 + i * 2.7, 0, -3.2 - (i % 2) * 1.1, 0); cheer(c, t, ci, i % 2 ? 'L' : 'R', 1.3); });
  return { cam: mv(headBox(me), k, { yaw: 0.2, pitch: 0.02, zoom: 1.0, fov: 28 }, { yaw: 0.06, pitch: 0.0, zoom: 0.92 }, 1.8), dof: 2.0, grain: 0.05 };
});
shot(8.7, 10.0, (u, t, k) => { // 8  top-down orbit: surrounded
  mood('sun', 0, 0); put(me, 0, 0, 0, 0.2 + k); me.pose({ ...wave(t, 0, 'R', 1.2), y: Math.abs(Math.sin(t * 7)) * 0.1 }); me.face({ mouth: 'o', eyes: 'closed', sweat: true });
  CROWD.slice(0, 9).forEach((c, i) => { const a = i / 9 * 2 * PI + k * 0.5; put(c, Math.cos(a) * 3.9, 0, Math.sin(a) * 3.9, -a - PI / 2); cheer(c, t, i, i % 2 ? 'L' : 'R', 1.2); });
  const b = ptsBox([[-4.4, 0, -4.4], [4.4, 4.2, 4.4]]);
  return { cam: mv(b, k, { yaw: 0.2, pitch: 1.2, zoom: 1.0, fov: 38 }, { yaw: 1.6, pitch: 0.95, zoom: 1.0 }), dof: 0.7,
    fx: () => { const [x, y] = proj(new V3(0, 4.4, 0)); bubble('x99+', x, y, 104, '#ff5a8a', popIn(u - 0.05), 0.06); } };
});

// ---------- render ----------
const END = AUDIO_DUR, DUR = Math.round((AUDIO_DUR + 0.5) * 100) / 100;
window.SHOT_COUNT = S.length; window.SHOTS = S.map(s => [s.t0, s.t1]); window.DUR = DUR;
function frameAt(t, s) {
  T = t; reset(); const u = t - s.t0, k = cl(u / (s.t1 - s.t0)); const r = s.fn(u, t, k);
  ACT.forEach((a, i) => { if (a.kind === 'human' && a.root.visible) a.head.rotation.z += Math.sin(t * 1.6 + i) * 0.035; });
  render3D(r.cam, { ...OPT, ...r }); return r;
}
function draw(t) {
  octx.setTransform(1.5, 0, 0, 1.5, 0, 0); octx.globalAlpha = 1;
  if (t >= END) { octx.fillStyle = '#000'; octx.fillRect(0, 0, W, H); return; }
  const s = S.find(s => t >= s.t0 && t < s.t1) || S[S.length - 1], n = s.blur || 1, sh = s.shutter ?? 0.05; let r;
  for (let i = 0; i < n; i++) { // motion blur: average n sub-frames across the shutter
    const tt = n === 1 ? t : Math.max(s.t0, t - sh * (n - 1 - i) / (n - 1)); r = frameAt(tt, s);
    octx.globalAlpha = 1 / (i + 1); octx.drawImage(renderer.domElement, 0, 0, W, H);
  }
  octx.globalAlpha = 1; T = t; r.fx && r.fx(); caption(t);
}
window.renderFrame = t => { draw(t); return out.toDataURL('image/jpeg', 0.93); };
Promise.all([document.fonts.load('900 60px InterB'), document.fonts.load('700 60px Fredoka')]).then(() => { window.ready = true; });
