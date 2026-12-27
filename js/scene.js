// The 3D backdrop: a ruined cathedral under a dead moon and the two heroes. Purely decorative,
// so if WebGL or the library is missing the game plays on over the plain CSS night.
import * as T from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
const cv = document.getElementById('sky'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const gl = new T.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'low-power' });
gl.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75)); gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.25;
const sc = new T.Scene(), cam = new T.PerspectiveCamera(35, 1, .1, 80); sc.fog = new T.Fog(0x23242e, 8, 24);
sc.add(new T.HemisphereLight(0x8d9ab8, 0x1a1012, 1.15));
const key = new T.DirectionalLight(0xffc9a0, 1.7); key.position.set(-3, 3.5, 6); sc.add(key);
const rim = new T.DirectionalLight(0xbfd2ff, 4.2); rim.position.set(2.5, 5, -6); sc.add(rim);
const M = (c, r = .7, m = 0, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o });
const mesh = (g, m, x = 0, y = 0, z = 0, p) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); if (p) p.add(o); return o; };
const lathe = (pts, n = 28) => new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), n);

function backdrop() {
  const c = document.createElement('canvas'); c.width = 1400; c.height = 1000; const g = c.getContext('2d'); let k = 11; const r = () => (k = k * 16807 % 2147483647) / 2147483647;
  const lin = (y0, y1, ...st) => { const q = g.createLinearGradient(0, y0, 0, y1); st.forEach((x, i) => q.addColorStop(i / (st.length - 1), x)); return q; };
  g.fillStyle = lin(0, 760, '#0a0b12', '#1b1d2a', '#3b3440', '#5d4244'); g.fillRect(0, 0, 1400, 1000);
  g.save(); g.translate(700, 432); g.scale(.7, .7); g.translate(-700, -330);
  let q = g.createRadialGradient(700, 330, 120, 700, 330, 520); q.addColorStop(0, 'rgba(214,206,190,.5)'); q.addColorStop(.35, 'rgba(150,130,130,.2)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(-400, -500, 2200, 1700);
  q = g.createRadialGradient(650, 280, 20, 700, 330, 190); q.addColorStop(0, '#f1eadb'); q.addColorStop(1, '#a89c90'); g.fillStyle = q; g.beginPath(); g.arc(700, 330, 178, 0, 7); g.fill();
  g.fillStyle = 'rgba(96,84,84,.3)'; for (const [x, y, w] of [[640, 270, 34], [745, 300, 48], [690, 390, 40], [790, 390, 20], [600, 350, 22], [720, 220, 18], [655, 440, 20]]) { g.beginPath(); g.ellipse(x, y, w, w * .82, .4, 0, 7); g.fill(); }
  g.restore();
  for (let i = 0; i < 26; i++) { const y = 90 + r() * 480, w = 160 + r() * 420, x = r() * 1500 - 50; g.fillStyle = `rgba(${i % 3 ? '14,14,22' : '92,78,84'},${.1 + r() * .16})`; g.beginPath(); g.ellipse(x, y, w, 7 + r() * 16, 0, 0, 7); g.fill(); }
  g.fillStyle = '#2b2833'; g.beginPath(); g.moveTo(0, 1000); for (let x = 0; x <= 1400; x += 35) g.lineTo(x, 600 - Math.abs(Math.sin(x * .011)) * 80 - r() * 50 + (Math.abs(x - 700) < 200 ? 50 : 0)); g.lineTo(1400, 1000); g.fill();
  const lancet = (x, y, w, h) => { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - h * .6); g.quadraticCurveTo(x, y - h * .85, x + w / 2, y - h); g.quadraticCurveTo(x + w, y - h * .85, x + w, y - h * .6); g.lineTo(x + w, y); g.fill(); };
  function tower(x, w, h, base, col, lit, broken) {
    g.fillStyle = col; g.fillRect(x, base - h, w, 1000);
    g.fillRect(x - w * .12, base - h * .55, w * 1.24, 1000);
    if (broken) { g.beginPath(); g.moveTo(x, base - h + 1); g.lineTo(x + w * .15, base - h - 34); g.lineTo(x + w * .4, base - h - 8); g.lineTo(x + w * .62, base - h - 52); g.lineTo(x + w * .8, base - h - 14); g.lineTo(x + w, base - h + 1); g.fill(); }
    else { g.beginPath(); g.moveTo(x - 6, base - h + 1); g.quadraticCurveTo(x + w * .42, base - h - w * .7, x + w / 2, base - h - w * 2.5); g.quadraticCurveTo(x + w * .58, base - h - w * .7, x + w + 6, base - h + 1); g.fill(); g.fillRect(x + w / 2 - 1.5, base - h - w * 2.5 - 22, 3, 26); g.fillRect(x + w / 2 - 8, base - h - w * 2.5 - 13, 16, 3); for (const o of [0, w - 7]) { g.beginPath(); g.moveTo(x + o - 3, base - h + 2); g.lineTo(x + o + 3.5, base - h - 46); g.lineTo(x + o + 10, base - h + 2); g.fill(); } }
    if (lit) { g.fillStyle = lit; const n = Math.floor(h / 78); for (let i = 0; i < n; i++) if (r() < .62) lancet(x + w * .36, base - h + 62 + i * 76, w * .28, 44); }
  }
  for (const [x, w, h, b] of [[40, 56, 210, 0], [250, 48, 150, 1], [390, 62, 250, 0], [940, 60, 270, 0], [1090, 46, 160, 1], [1250, 60, 230, 0]]) tower(x, w, h, 690, '#201d28', null, b);
  // the cathedral: a pair of tall fronts either side of the moon, joined by broken arches
  tower(200, 84, 330, 740, '#131118', '#6e2c26', 0); tower(395, 60, 210, 740, '#131118', '#6e2c26', 1); tower(505, 58, 262, 740, '#131118', '#a8412c', 0); tower(838, 62, 285, 740, '#131118', '#a8412c', 0); tower(965, 62, 190, 740, '#131118', '#6e2c26', 1); tower(1130, 88, 340, 740, '#131118', '#6e2c26', 0);
  g.strokeStyle = '#131118'; g.lineWidth = 17; for (const [x0, x1, h] of [[455, 508, 130], [900, 966, 140], [284, 396, 170], [1026, 1132, 180]]) { g.beginPath(); g.moveTo(x0, 760); g.lineTo(x0, 760 - h * .5); g.quadraticCurveTo(x0 + 4, 760 - h, (x0 + x1) / 2, 760 - h * 1.12); g.quadraticCurveTo(x1 - 4, 760 - h, x1, 760 - h * .5); g.lineTo(x1, 760); g.stroke(); }
  g.fillStyle = '#131118'; g.fillRect(0, 722, 1400, 60);
  for (let x = 0; x < 1400; x += 24 + r() * 40) { const h = 14 + r() * 34; g.save(); g.translate(x, 726); g.rotate((r() - .5) * .35); if (r() < .5) { g.fillRect(-3, -h, 6, h + 6); g.fillRect(-10, -h * .75, 20, 5); } else { g.beginPath(); g.arc(0, -h * .6, 9, Math.PI, 0); g.lineTo(9, 6); g.lineTo(-9, 6); g.fill(); } g.restore(); }
  const branch = (x, y, a, l, w) => { if (l < 9) return; const x1 = x + Math.cos(a) * l, y1 = y + Math.sin(a) * l; g.lineWidth = w; g.strokeStyle = '#0b0a0f'; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo((x + x1) / 2 + (r() - .5) * 16, (y + y1) / 2, x1, y1); g.stroke(); for (let i = 0, n = l > 60 ? 3 : 2; i < n; i++) branch(x1, y1, a + (r() - .5) * 1.7, l * (.58 + r() * .2), w * .62); };
  g.lineCap = 'round'; for (const [x, l] of [[610, 50], [790, 44], [340, 84], [1080, 88]]) branch(x, 770, -Math.PI / 2 + (r() - .5) * .3, l, 13);
  g.strokeStyle = '#0b0a0f'; g.lineWidth = 3.5; for (const [x, y, w] of [[600, 340, 13], [640, 318, 9], [790, 372, 13], [822, 344, 9], [765, 300, 8], [570, 400, 8]]) { g.beginPath(); g.moveTo(x - w, y - w * .5); g.quadraticCurveTo(x - w * .4, y - w * .7, x, y); g.quadraticCurveTo(x + w * .4, y - w * .7, x + w, y - w * .5); g.stroke(); }
  g.fillStyle = lin(620, 800, 'rgba(120,112,124,0)', 'rgba(120,112,124,.34)', 'rgba(60,58,70,.2)'); g.fillRect(0, 620, 1400, 180);
  g.fillStyle = lin(745, 1000, '#24232d', '#0c0b10'); g.fillRect(0, 760, 1400, 240);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}
const back = mesh(new T.PlaneGeometry(29, 20.7), new T.MeshBasicMaterial({ map: backdrop(), fog: false, toneMapped: false }), 0, 4.1, -13, sc);
const floor = mesh(new T.CylinderGeometry(4.6, 4.8, .3, 72), M(0x35333b, .9, .05), 0, -.15, 0, sc);
{ // cracked flagstones
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); let k = 5; const r = () => (k = k * 16807 % 2147483647) / 2147483647; g.fillStyle = '#4b4850'; g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 64) for (let x = -64; x < 512; x += 96) { const v = 58 + r() * 26 | 0; g.fillStyle = `rgb(${v + 3},${v},${v + 7})`; g.fillRect(x + (y / 64 % 2) * 48 + 2, y + 2, 92, 60); }
  g.strokeStyle = '#1b1920'; g.lineWidth = 2; for (let i = 0; i < 26; i++) { let x = r() * 512, y = r() * 512; g.beginPath(); g.moveTo(x, y); for (let n = 0; n < 5; n++) g.lineTo(x += (r() - .5) * 60, y += (r() - .5) * 60); g.stroke(); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(3, 3); const top = mesh(new T.CircleGeometry(4.6, 72), new T.MeshStandardMaterial({ map: t, color: 0x77727a, roughness: .92 }), 0, .004, 0, sc); top.rotation.x = -Math.PI / 2;
}
const ember = new T.MeshStandardMaterial({ color: 0x2a0606, emissive: 0xb81a0a, emissiveIntensity: .8, roughness: .6 });
for (const [a, b, m] of [[4.2, 4.3, M(0x6f6044, .5, .7)], [2.62, 2.68, ember], [2.1, 2.14, ember]]) { const o = mesh(new T.RingGeometry(a, b, 90), m, 0, .012, 0, sc); o.rotation.x = -Math.PI / 2; }
for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2, o = new T.Group(); o.position.set(Math.sin(a) * 2.38, .012, Math.cos(a) * 2.38); o.rotation.y = a; sc.add(o); // ember runes between the rings
  for (let n = 0; n < 3; n++) { const b = mesh(new T.BoxGeometry(.028, .006, .1 + (i * 7 + n * 5) % 4 * .05), ember, ((i + n * 2) % 3 - 1) * .07, 0, ((i * 3 + n) % 3 - 1) * .06, o); b.rotation.y = ((i * 5 + n * 3) % 5 - 2) * .5; } }
const fires = [];
for (const x of [-2.75, 0, 2.75]) { // iron braziers behind the ring
  const g = new T.Group(), iron = M(0x26242a, .6, .7); g.position.set(x, 0, -2.3); sc.add(g); mesh(lathe([[.05, 0], [.3, .02], [.06, .12], [.045, .85], [.1, .95], [.3, 1.12], [.33, 1.3], [.29, 1.3], [.2, 1.12], [0, 1.08]]), iron, 0, 0, 0, g); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; mesh(new T.ConeGeometry(.03, .2, 6), iron, Math.cos(a) * .32, 1.38, Math.sin(a) * .32, g); }
  const fl = [[.17, .55, 0xff5a1e], [.1, .36, 0xffb44a]].map(([r, h, c]) => { const m = mesh(new T.ConeGeometry(r, h, 12), new T.MeshBasicMaterial({ color: c, transparent: true, opacity: .88, depthWrite: false }), 0, 1.24 + h / 2, 0, g); return m; }); fires.push({ fl, p: x });
}
const blaze = new T.PointLight(0xff6a2a, 16, 9, 1.6); blaze.position.set(0, 1.8, -1.9); sc.add(blaze); // one light stands in for all three fires, to spare phones
const mist = []; { // slow banks of ground fog
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'); for (let i = 0; i < 26; i++) { const x = 34 + Math.random() * 188, y = 28 + Math.random() * 18, w = 16 + Math.random() * 18, q = g.createRadialGradient(x, y, 0, x, y, w); q.addColorStop(0, 'rgba(190,192,208,.13)'); q.addColorStop(1, 'rgba(190,192,208,0)'); g.fillStyle = q; g.fillRect(0, 0, 256, 64); }
  const t = new T.CanvasTexture(c); for (const [z, y, w, o] of [[-3.2, .75, 11, .9], [-1.2, .35, 9, .6], [1.5, .2, 7, .42]]) { const m = mesh(new T.PlaneGeometry(w, w * .22), new T.MeshBasicMaterial({ map: t, transparent: true, opacity: o, depthWrite: false }), 0, y, z, sc); mist.push(m); }
}

function shadow(r) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 3, 32, 32, 31); q.addColorStop(0, 'rgba(30,5,18,.75)'); q.addColorStop(1, 'rgba(30,5,18,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); const o = new T.Mesh(new T.PlaneGeometry(r * 2, r * 2), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false })); o.rotation.x = -Math.PI / 2; o.position.y = .02; return o; }
function arm(p, x, y, m, hand, r, l) { const a = new T.Group(); a.position.set(x, y, 0); p.add(a); mesh(new T.CapsuleGeometry(r, l * .42, 5, 12), m, 0, -l * .25, 0, a); const f = new T.Group(); f.position.y = -l * .52; a.add(f); mesh(new T.CapsuleGeometry(r * .88, l * .36, 5, 12), m, 0, -l * .2, 0, f); mesh(new T.SphereGeometry(r * 1.08, 14, 10), hand, 0, -l * .47, 0, f); a.fore = f; a.reach = l * .47; return a; }

// Cloth with a torn hem: the lowest ring of a lathe is pulled up and down at random.
function torn(pts, m, n = 40, amt = .14) { const g = lathe(pts, n), p = g.attributes.position, row = pts.length; let k = 3; for (let i = 0; i <= n; i++) { k = k * 16807 % 2147483647; const d = i === n ? 0 : (k / 2147483647) * amt * (i % 2 ? 1 : .25), a = i * row; if (i < n) p.setY(a, p.getY(a) + d); else p.setY(a, p.getY(0)); } g.computeVertexNormals(); return new T.Mesh(g, m); }
const spike = (p, m, x, y, z, rx, rz, h = .2, r = .035) => { const o = mesh(new T.ConeGeometry(r, h, 8), m, x, y, z, p); o.rotation.set(rx, 0, rz); return o; };
function lamplighter() {
  const g = new T.Group(), body = new T.Group(); g.add(body);
  const coat = M(0x2b3338, .85, .05, { side: T.DoubleSide }), dark = M(0x141519, .75, .2), old = M(0x8a764e, .45, .8), iron = M(0x4b4c55, .42, .85), blood = M(0x64191b, .9, 0, { side: T.DoubleSide }), glow = M(0xd8f3ea, .4, 0, { emissive: 0x8fe0cf, emissiveIntensity: 2.4 }), eye = M(0xe8fff8, .3, 0, { emissive: 0xa8f0e0, emissiveIntensity: 2.6 });
  for (const x of [-.13, .13]) { mesh(new T.CylinderGeometry(.09, .1, .62, 14), dark, x, .33, 0, body); mesh(new T.CylinderGeometry(.105, .115, .3, 10), iron, x, .3, .012, body); const b = mesh(new T.ConeGeometry(.1, .34, 12), iron, x, .07, .11, body); b.rotation.x = Math.PI / 2; b.scale.z = .6; }
  body.add(torn([[.43, .26], [.38, .42], [.29, .8], [.205, 1.12], [.25, 1.35], [.27, 1.52], [.16, 1.64], [.07, 1.68]], coat, 44, .16));
  const cloak = torn([[.56, .06], [.5, .4], [.4, .95], [.34, 1.4], [.2, 1.62]], blood, 44, .3); cloak.scale.set(1, 1, .62); cloak.position.z = -.17; body.add(cloak);
  mesh(new T.TorusGeometry(.215, .034, 8, 30), dark, 0, 1.12, 0, body).rotation.x = Math.PI / 2; mesh(new T.BoxGeometry(.1, .09, .04), old, 0, 1.12, .225, body);
  const st = mesh(new T.BoxGeometry(.055, .72, .02), dark, 0, 1.32, .245, body); st.rotation.z = .62; for (let i = 0; i < 3; i++) mesh(new T.CylinderGeometry(.022, .022, .1, 8), i % 2 ? old : glow, -.12 + i * .1, 1.21 + i * .095, .27, body);
  body.add(torn([[.4, 1.2], [.35, 1.42], [.24, 1.6], [.11, 1.71]], blood, 36, .13));
  const pl = mesh(new T.SphereGeometry(.17, 18, 12, 0, 6.3, 0, 1.7), iron, .3, 1.5, 0, body); pl.rotation.z = -.5; for (const a of [-.5, 0, .5]) spike(body, iron, .39, 1.64 - Math.abs(a) * .05, a * .2, a, -.6, .17);
  const head = new T.Group(); head.position.y = 1.83; body.add(head);
  mesh(new T.SphereGeometry(.142, 22, 18), M(0x0d0c10, 1), 0, 0, .0, head).scale.set(.92, 1.12, .95);
  const mask = mesh(new T.SphereGeometry(.13, 20, 14), dark, 0, -.045, .045, head); mask.scale.set(.82, .82, .9); spike(head, iron, 0, -.075, .185, Math.PI / 2 + .25, 0, .13, .045); for (const y of [-.02, -.055, -.09]) for (const q of [-1, 1]) mesh(new T.BoxGeometry(.035, .008, .01), dark, q * .05, y - .02, .148, head).rotation.y = q * .5;
  for (const x of [-.05, .05]) { const e = mesh(new T.SphereGeometry(.017, 10, 8), eye, x, .042, .13, head); e.scale.set(1.5, .55, .7); e.rotation.z = x * 5; }
  const hood = mesh(new T.SphereGeometry(.21, 26, 20, 0, Math.PI * 2, 0, Math.PI * .67), blood, 0, .025, -.03, head); hood.rotation.x = -1.22; hood.scale.set(.95, 1.16, 1.12);
  const tip = mesh(new T.ConeGeometry(.12, .36, 14), blood, 0, .13, -.22, head); tip.rotation.x = -1.9;
  const R = arm(body, -.29, 1.5, coat, dark, .078, .66), L = arm(body, .29, 1.5, coat, dark, .078, .66); for (const a of [R, L]) { mesh(new T.CylinderGeometry(.092, .08, .2, 12), iron, 0, -.2, 0, a.fore); }
  const pole = new T.Group(); pole.position.y = -R.reach; R.fore.add(pole);
  mesh(new T.CylinderGeometry(.02, .026, 2.1, 10), M(0x2a1d1a, .8), 0, .35, 0, pole); for (const y of [-.1, .5, 1.1]) mesh(new T.CylinderGeometry(.032, .032, .05, 10), old, 0, y, 0, pole); spike(pole, iron, 0, 1.55, 0, 0, 0, .34, .04); spike(pole, iron, 0, -.78, 0, Math.PI, 0, .2, .03);
  mesh(new T.TorusGeometry(.13, .018, 8, 20, Math.PI), iron, .13, 1.33, 0, pole);
  const lan = new T.Group(); lan.position.set(.26, 1.31, 0); pole.add(lan);
  mesh(new T.CylinderGeometry(.008, .008, .14, 6), iron, 0, -.06, 0, lan); mesh(new T.ConeGeometry(.125, .15, 6), iron, 0, -.18, 0, lan); mesh(new T.CylinderGeometry(.062, .05, .2, 6), glow, 0, -.35, 0, lan); mesh(new T.CylinderGeometry(.09, .06, .05, 6), iron, 0, -.47, 0, lan); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; mesh(new T.CylinderGeometry(.007, .007, .22, 5), iron, Math.cos(a) * .078, -.35, Math.sin(a) * .078, lan); } spike(lan, iron, 0, -.54, 0, Math.PI, 0, .1, .025);
  const light = new T.PointLight(0x9fe8d8, 5, 4, 1.8); light.position.y = -.3; lan.add(light);
  g.add(shadow(.8)); return { g, body, head, R, L, tool: pole, swing: lan, rest: { R: [-.35, 0, -.2], Rf: [-1.0, 0, 0], L: [.1, 0, .2], Lf: [-.35, 0, 0], tool: [1.32, 0, .12] }, h: 1 };
}
function founder() {
  const g = new T.Group(), body = new T.Group(); g.add(body);
  const plateM = M(0x4a4a52, .4, .88, { side: T.DoubleSide }), iron = M(0x24232a, .5, .8), old = M(0x7d6840, .45, .8), cloth = M(0x2a1517, .95, 0, { side: T.DoubleSide }), hot = M(0xff7a2a, .4, 0, { emissive: 0xe8380e, emissiveIntensity: 2.2 }), bone = M(0xb9ab90, .7);
  for (const x of [-.23, .23]) { mesh(new T.CylinderGeometry(.15, .18, .55, 16), iron, x, .32, 0, body); mesh(new T.SphereGeometry(.12, 14, 10), plateM, x, .46, .11, body).scale.set(1, 1.1, .6); const b = mesh(new T.SphereGeometry(.2, 16, 12), plateM, x, .1, .09, body); b.scale.set(.9, .6, 1.4); }
  const cloak = torn([[.8, .08], [.74, .5], [.64, 1], [.55, 1.45], [.3, 1.7]], cloth, 48, .32); cloak.scale.set(1, 1, .55); cloak.position.z = -.26; body.add(cloak);
  mesh(lathe([[.62, .42], [.6, .48], [.5, .56], [.44, .8], [.4, .98], [.3, 1.08]], 36), plateM, 0, 0, 0, body); for (const [r, y] of [[.545, .53], [.447, .81]]) mesh(new T.TorusGeometry(r, .02, 8, 40), old, 0, y, 0, body).rotation.x = Math.PI / 2;
  for (let i = 0; i < 5; i++) { const a = (i - 2) * .42, c = mesh(new T.BoxGeometry(.012, .19 + i % 2 * .06, .012), hot, Math.sin(a) * .475, .69, Math.cos(a) * .475, body); c.rotation.set(-.2, a, (i % 2 ? .3 : -.25)); } // heat showing through cracks
  const tab = mesh(new T.BoxGeometry(.24, .5, .02), cloth, 0, .72, .53, body); tab.rotation.x = -.18;
  mesh(new T.SphereGeometry(.46, 28, 20), iron, 0, 1.32, 0, body).scale.set(1.08, .86, .82); const pt = mesh(new T.SphereGeometry(.47, 26, 18, 0, Math.PI, .5, 1.6), plateM, 0, 1.31, .015, body); pt.scale.set(.92, .84, .88);
  for (let i = -2; i <= 2; i++) mesh(new T.BoxGeometry(.022, .2 - Math.abs(i) * .035, .03), hot, i * .055, 1.34, .425 - Math.abs(i) * .006, body); mesh(new T.TorusGeometry(.165, .024, 8, 6), old, 0, 1.34, .415, body);
  for (const q of [-1, 1]) { const p = mesh(new T.SphereGeometry(.3, 22, 14, 0, Math.PI * 2, 0, Math.PI * .55), plateM, q * .54, 1.52, 0, body); p.rotation.z = -q * .45; const p2 = mesh(new T.SphereGeometry(.25, 20, 12, 0, Math.PI * 2, 0, Math.PI * .5), iron, q * .6, 1.4, 0, body); p2.rotation.z = -q * .7; mesh(new T.TorusGeometry(.29, .02, 8, 28), old, q * .51, 1.5, 0, body).rotation.set(Math.PI / 2, q * .45, 0); for (const z of [-.13, .03, .19]) spike(body, bone, q * .67, 1.81 - Math.abs(z - .03) * .3, z, z * 1.2, -q * .55, .27, .05); }
  const light = new T.PointLight(0xff5a1e, 2.2, 2, 1.8); light.position.set(0, 1.35, .8); body.add(light);
  const head = new T.Group(); head.position.y = 1.87; body.add(head);
  mesh(new T.CylinderGeometry(.165, .19, .32, 10), plateM, 0, -.01, .02, head); mesh(new T.ConeGeometry(.175, .15, 10), plateM, 0, .22, .02, head); mesh(new T.BoxGeometry(.03, .34, .05), old, 0, 0, .185, head); mesh(new T.BoxGeometry(.24, .032, .05), hot, 0, .05, .17, head); mesh(new T.BoxGeometry(.3, .03, .06), old, 0, .09, .16, head); for (const x of [-.09, -.055, .055, .09]) mesh(new T.BoxGeometry(.012, .085, .02), iron, x, -.07, .178, head);
  for (const q of [-1, 1]) { const c = new T.CatmullRomCurve3([[.15, .08, 0], [.31, .13, 0], [.41, .27, .03], [.39, .46, .08]].map(v => new T.Vector3(q * v[0], v[1], v[2]))); const pts = 14; for (let i = 0; i < pts; i++) { const a = c.getPoint(i / pts), b = c.getPoint((i + 1) / pts), o = mesh(new T.CylinderGeometry(.052 * (1 - (i + 1) / pts) + .004, .052 * (1 - i / pts) + .004, a.distanceTo(b) * 1.15, 9), bone, 0, 0, 0, head); o.position.copy(a).add(b).multiplyScalar(.5); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize()); } }
  const R = arm(body, -.6, 1.44, iron, iron, .125, .76), L = arm(body, .6, 1.44, iron, iron, .125, .76); for (const a of [R, L]) { mesh(new T.CylinderGeometry(.155, .125, .26, 10), plateM, 0, -.18, 0, a.fore); mesh(new T.TorusGeometry(.152, .016, 8, 20), old, 0, -.06, 0, a.fore).rotation.x = Math.PI / 2; }
  const maul = new T.Group(); maul.position.y = -R.reach; R.fore.add(maul);
  mesh(new T.CylinderGeometry(.034, .04, 1.75, 12), M(0x231916, .8), 0, .45, 0, maul); for (const y of [.1, .7]) mesh(new T.CylinderGeometry(.048, .048, .07, 10), old, 0, y, 0, maul);
  const hd = new T.Group(); hd.position.y = 1.32; hd.rotation.z = Math.PI / 2; maul.add(hd);
  mesh(lathe([[.31, -.36], [.29, -.31], [.2, -.2], [.17, .06], [.14, .16], [0, .2]], 10), plateM, 0, 0, 0, hd); mesh(new T.CylinderGeometry(.17, .2, .2, 8), iron, 0, .24, 0, hd); mesh(new T.CircleGeometry(.23, 10), hot, 0, -.3, 0, hd).rotation.x = Math.PI / 2; spike(hd, bone, 0, .45, 0, 0, 0, .3, .08); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; spike(hd, iron, Math.cos(a) * .3, -.33, Math.sin(a) * .3, Math.sin(a) * 1.5, -Math.cos(a) * 1.5, .12, .03); }
  g.add(shadow(1.05)); return { g, body, head, R, L, tool: maul, rest: { R: [-.2, 0, -.3], Rf: [-.95, 0, 0], L: [.05, 0, .35], Lf: [-.55, 0, 0], tool: [1.2, 0, .3] }, h: 1 };
}
const F = [null, null]; let foc = 0, look = { x: 0, d: 8.2 }, anims = [], emb;
{ const n = 90, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { p[i * 3] = (Math.random() - .5) * 9; p[i * 3 + 1] = Math.random() * 5; p[i * 3 + 2] = (Math.random() - .7) * 6; } const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); emb = new T.Points(g, new T.PointsMaterial({ color: 0xe8602c, size: .034, transparent: true, opacity: .8, depthWrite: false })); sc.add(emb); }
const X = [-1.25, 1.25], ease = t => t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
function pose(f, k) { const r = f.rest, w = k.w || 0, b = k.b || 0; f.R.rotation.set(r.R[0] - w * 2.3, 0, r.R[2]); f.R.fore.rotation.set(r.Rf[0] + Math.abs(w) * .7, 0, 0); f.tool.rotation.set(r.tool[0], 0, r.tool[2]); f.L.rotation.set(r.L[0] - b * 1.1 - Math.max(0, w) * .5, 0, r.L[2]); f.L.fore.rotation.set(r.Lf[0] - b * 1.2, 0, 0); f.body.rotation.x = (k.lean || 0); }
function setHeroes(a, b) { F.forEach(f => f && sc.remove(f.g)); [a, b].forEach((k, i) => { const f = F[i] = k === 'founder' ? founder() : lamplighter(); f.g.position.set(X[i], 0, 0); f.g.rotation.y = i ? -.5 : .5; sc.add(f.g); f.k = { w: 0, b: 0, lean: 0, dx: 0, fall: 0 }; }); }
function play(i, d, fn) { anims = anims.filter(a => a.i !== i || a.d === Infinity); anims.push({ i, d, fn, t: 0 }); }
const S3 = window.Scene3D = {
  setHeroes, focus(i) { foc = i; },
  attack(i) { const f = F[i], s = i ? -1 : 1; play(i, .75, t => { const u = t < .4 ? ease(t / .4) : t < .58 ? 1 - 1.55 * ease((t - .4) / .18) : -.55 * (1 - ease((t - .58) / .42)); f.k.w = u; f.k.dx = s * (t < .4 ? -.12 * (t / .4) : .55 * Math.sin(Math.min(1, (t - .4) / .6) * Math.PI)); f.k.lean = t > .4 ? .22 * Math.sin((t - .4) / .6 * Math.PI) : -.08 * t; }); },
  hit(i) { const f = F[i], s = i ? 1 : -1; play(i, .55, t => { const u = Math.sin(t * Math.PI); f.k.dx = s * .3 * u; f.k.lean = -.3 * u; f.k.b = u * .4; }); },
  block(i) { const f = F[i]; play(i, .6, t => { f.k.b = Math.sin(t * Math.PI); f.k.lean = -.06 * Math.sin(t * Math.PI); }); },
  fall(i) { const f = F[i]; play(i, 1.1, t => { f.k.fall = ease(t); }); }, frame, scene: sc, info: () => gl.info.render
};
function size() { const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return; const c = gl.getSize(new T.Vector2()); if (c.x !== w || c.y !== h) { gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); } }
let time = 0;
function frame(dt) {
  size(); time += calm ? 0 : dt; for (const a of anims) { a.t = Math.min(1, a.t + dt / a.d); a.fn(a.t); } anims = anims.filter(a => a.t < 1);
  F.forEach((f, i) => { if (!f) return; const br = Math.sin(time * 1.7 + i * 2); pose(f, f.k); f.body.scale.y = 1 + br * .007; f.head.rotation.y = Math.sin(time * .6 + i) * .12; if (f.swing) f.swing.rotation.z = Math.sin(time * 1.4) * .13 + f.k.dx * .8; f.g.position.x = X[i] + f.k.dx; f.g.rotation.x = -f.k.fall * 1.35; });
  const wide = cam.aspect > .95, tx = wide ? 0 : X[foc] * .84, k = Math.min(1, dt * 3.2); look.x += (tx - look.x) * k;
  cam.position.set(look.x * .8 + Math.sin(time * .25) * .08, 1.5, look.d); cam.lookAt(look.x, .42, 0); back.position.x = look.x * .55;
  fires.forEach(f => { const k = Math.sin(time * 9 + f.p) * .5 + Math.sin(time * 15.7 + f.p * 2) * .5; if (!f.p) blaze.intensity = 16 + k * 3.5; f.fl.forEach((m, i) => { m.scale.set(1 - k * .07, 1 + k * .13 + i * .03, 1 - k * .07); m.rotation.z = Math.sin(time * 6 + i + f.p) * .06; }); });
  ember.emissiveIntensity = .8 + Math.sin(time * 1.3) * .35; mist.forEach((m, i) => { m.position.x = Math.sin(time * (.07 + i * .02) + i * 2) * 1.6; });
  const p = emb.geometry.attributes.position; if (!calm) { for (let i = 0; i < p.count; i++) { p.array[i * 3 + 1] += dt * (.12 + i % 5 * .05); p.array[i * 3] += Math.sin(time + i) * dt * .06; if (p.array[i * 3 + 1] > 5) p.array[i * 3 + 1] = 0; } p.needsUpdate = true; }
  gl.render(sc, cam);
}
setHeroes('lamp', 'founder');
let last = 0; function loop(t) { requestAnimationFrame(loop); if (document.hidden || window.__still || /\b(ownscene|atmenu)\b/.test(document.documentElement.className) || t - last < 24) return; const dt = Math.min(.05, (t - last) / 1000); last = t; frame(dt); }
requestAnimationFrame(loop); document.documentElement.classList.add('has3d'); window.dispatchEvent(new Event('scene3d'));
