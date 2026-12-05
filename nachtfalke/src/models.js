// Procedural models: soldiers (jointed, IK arms), weapons, props
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as TX from './tex.js';
import { V, clamp } from './util.js';

export const MAT = {};
const std = o => new THREE.MeshStandardMaterial(o);
const rep = (set, x, y = x) => { const s = {}; for (const k in set) { s[k] = set[k].clone(); s[k].repeat.set(x, y); s[k].needsUpdate = true; } return s; };
export function initMats() {
  const metal = TX.metal([30, 32, 35], 61, .5), poly = TX.metal([38, 38, 36], 62, .72);
  MAT.gunMetal = std({ ...rep(metal, 6), metalness: .8, roughness: 1, envMapIntensity: .4 });
  MAT.gunPoly = std({ ...rep(poly, 6), metalness: .05, roughness: 1, envMapIntensity: .5 });
  MAT.gunTan = std({ ...rep(TX.metal([150, 128, 92], 63, .6), 6), metalness: .05, roughness: 1 });
  MAT.gunNight = std({ ...rep(TX.camo(TX.CAMO.black, 64), 8), metalness: .1, roughness: 1 });
  MAT.gunGold = std({ color: 0xd8aa48, metalness: 1, roughness: .22, normalMap: MAT.gunMetal.normalMap });
  MAT.glove = std({ ...rep(TX.fabric([40, 36, 30], 82), 6), roughness: 1 });
  MAT.dark = std({ color: 0x0c0c0d, roughness: .6 });
  MAT.glass = std({ color: 0x8fd8d0, transparent: true, opacity: .14, roughness: 0, metalness: .9, depthWrite: false });
  MAT.reticle = new THREE.MeshBasicMaterial({ color: new THREE.Color(14, .6, .3), toneMapped: false });
  MAT.brass = std({ color: 0xc8963c, metalness: 1, roughness: .3 });
  MAT.camo = {};
  for (const k in TX.CAMO) MAT.camo[k] = std({ ...rep(TX.camo(TX.CAMO[k], 50 + k.length), 9), roughness: 1, envMapIntensity: .5 });
  MAT.armor = std({ ...rep(TX.fabric([46, 48, 46], 83), 4), roughness: .95 });
  MAT.armorTan = std({ ...rep(TX.fabric([112, 96, 70], 84), 4), roughness: .95 });
  MAT.armorHeavy = std({ ...rep(TX.metal([46, 48, 52], 65, .45), 3), metalness: .7, roughness: 1 });
  MAT.helmet = std({ ...rep(TX.metal([58, 62, 58], 66, .7), 2), metalness: .2, roughness: 1 });
  MAT.balaclava = std({ ...rep(TX.fabric([26, 26, 28], 85), 3), roughness: 1 });
  MAT.boot = std({ color: 0x241f1a, roughness: .7 });
  MAT.visor = {};
  for (const [k, c] of [['red', 0xff2a14], ['amber', 0xffa018], ['teal', 0x40ffd8], ['crimson', 0xff0808]]) MAT.visor[k] = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(6), toneMapped: false });
  MAT.radio = std({ color: 0x1a1b1c, roughness: .5, metalness: .3 });
}

// ---------- helpers
const gcache = new Map();
function cg(key, make) { if (!gcache.has(key)) gcache.set(key, make()); return gcache.get(key); }
export const rbox = (w, h, d, r = .02, s = 2) => cg(`rb${w},${h},${d},${r},${s}`, () => new RoundedBoxGeometry(w, h, d, s, r));
const caps = (r, l, off = 0) => cg(`c${r},${l},${off}`, () => { const g = new THREE.CapsuleGeometry(r, l, 4, 12); g.translate(0, off, 0); return g; });
const cyl = (r1, r2, h, s = 12) => cg(`y${r1},${r2},${h},${s}`, () => new THREE.CylinderGeometry(r1, r2, h, s));
const sph = (r, a = 18, b = 14) => cg(`s${r},${a},${b}`, () => new THREE.SphereGeometry(r, a, b));
function mesh(g, m, par, x = 0, y = 0, z = 0, shadow = true) { const me = new THREE.Mesh(g, m); me.position.set(x, y, z); me.castShadow = shadow; me.receiveShadow = shadow; par.add(me); return me; }
export function extrude(shape, depth, bevel = .004, curve = 6) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: curve });
  g.translate(0, 0, -depth / 2); g.rotateY(Math.PI / 2); g.computeVertexNormals(); return g;
}
const shp = pts => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); s.closePath(); return s; };

// 2-bone IK in parent space; segments point down local -Y
const DOWN = new THREE.Vector3(0, -1, 0);
export function ik(upper, lower, S, T, a, b, pole) {
  const d = T.clone().sub(S), L = clamp(d.length(), .05, a + b - .002), dn = d.normalize();
  const A = Math.acos(clamp((a * a + L * L - b * b) / (2 * a * L), -1, 1));
  const p = pole.clone().sub(dn.clone().multiplyScalar(pole.dot(dn))).normalize();
  const E = S.clone().addScaledVector(dn, Math.cos(A) * a).addScaledVector(p, Math.sin(A) * a);
  const T2 = S.clone().addScaledVector(dn, L);
  upper.quaternion.setFromUnitVectors(DOWN, E.clone().sub(S).normalize());
  const dir = T2.sub(E).normalize().applyQuaternion(upper.quaternion.clone().invert());
  lower.quaternion.setFromUnitVectors(DOWN, dir);
}

// ---------- weapons
// kind: ar | smg | sg | mini ; detail: viewmodel quality
export function buildWeapon(kind = 'ar', { metal = MAT.gunMetal, poly = MAT.gunPoly, detail = true } = {}) {
  const g = new THREE.Group(), sh = detail ? false : true, W = {};
  const add = (geo, m, x = 0, y = 0, z = 0) => mesh(geo, m, g, x, y, z, sh);
  if (kind === 'mini') {
    const rot = new THREE.Group(); g.add(rot); rot.position.z = -.35;
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, b = mesh(cyl(.014, .014, .7, 8), metal, rot, Math.cos(a) * .045, Math.sin(a) * .045, 0, true); b.rotation.x = Math.PI / 2; }
    const hub = mesh(cyl(.07, .07, .1, 16), metal, rot, 0, 0, .3); hub.rotation.x = Math.PI / 2;
    add(rbox(.16, .16, .32, .03), poly, 0, 0, .1); add(rbox(.12, .2, .2, .03), metal, -.12, -.06, .12);
    W.spin = rot; W.muzzle = new THREE.Object3D(); W.muzzle.position.set(0, 0, -.72); g.add(W.muzzle); W.g = g; return W;
  }
  const P = {
    ar: { r0: -.14, r1: .2, stock: [[-.13, .035], [-.13, -.02], [-.22, -.042], [-.36, -.07], [-.445, -.08], [-.45, -.074], [-.45, .036], [-.435, .046], [-.3, .04]], hg: [.2, .5], br: [.5, .66], mag: 'curve' },
    smg: { r0: -.1, r1: .14, stock: [[-.09, .03], [-.09, -.01], [-.2, -.03], [-.33, -.06], [-.36, -.062], [-.36, .03], [-.3, .036], [-.2, .036]], hg: [.14, .27], br: [.27, .45], mag: 'straight', supp: true },
    sg: { r0: -.14, r1: .16, stock: [[-.13, .035], [-.13, -.025], [-.3, -.07], [-.45, -.09], [-.46, -.084], [-.46, .03], [-.3, .04]], hg: [.24, .44], br: [.16, .7], mag: 'tube' }
  }[kind];
  add(extrude(shp([[P.r0, -.03], [P.r0, .045], [P.r1, .045], [P.r1, -.028], [.08, -.03], [-.06, -.034]]), .048, .005), metal);
  const st = shp(P.stock); if (kind !== 'smg') { const h = new THREE.Path(); h.absellipse(-.3, -.012, .055, .016, 0, Math.PI * 2); st.holes.push(h); }
  add(extrude(st, .04, .005), poly);
  add(extrude(shp([[-.015, -.03], [-.04, -.135], [-.082, -.13], [-.07, -.03]]), .034, .006), poly);
  add(extrude(shp([[-.012, -.034], [.06, -.034], [.06, -.07], [.052, -.072], [-.006, -.072], [-.012, -.064]]), .012, .002), metal).position.y = -.004;
  if (P.mag === 'curve') { const s = new THREE.Shape(); s.moveTo(.075, -.03); s.quadraticCurveTo(.085, -.12, .118, -.22); s.lineTo(.066, -.236); s.quadraticCurveTo(.03, -.13, .018, -.03); s.closePath(); W.mag = add(extrude(s, .03, .004), metal); }
  else if (P.mag === 'straight') W.mag = add(extrude(shp([[.02, -.03], [.024, -.25], [.064, -.25], [.06, -.03]]), .03, .004), metal);
  const hgL = P.hg[1] - P.hg[0];
  if (kind === 'sg') {
    const pump = add(cyl(.03, .03, hgL, 12), poly, 0, -.025, -(P.hg[0] + hgL / 2)); pump.rotation.x = Math.PI / 2;
    const tube = add(cyl(.016, .016, .5, 10), metal, 0, -.025, -.42); tube.rotation.x = Math.PI / 2;
  } else {
    const hg = add(cyl(.034, .034, hgL, 8), poly, 0, .008, -(P.hg[0] + hgL / 2)); hg.rotation.x = Math.PI / 2; hg.rotation.y = Math.PI / 8; hg.scale.set(.86, 1, 1);
  }
  const bl = P.br[1] - P.br[0], brl = add(cyl(.011, .011, bl, 12), metal, 0, .012, -(P.br[0] + bl / 2)); brl.rotation.x = Math.PI / 2;
  if (P.supp) { const s = add(cyl(.022, .022, .17, 16), metal, 0, .012, -(P.br[1] - .02)); s.rotation.x = Math.PI / 2; W.muzzle = new THREE.Object3D(); W.muzzle.position.set(0, .012, -(P.br[1] + .07)); }
  else { const fh = add(cyl(.016, .016, .06, 12), metal, 0, .012, -(P.br[1] + .03)); fh.rotation.x = Math.PI / 2; W.muzzle = new THREE.Object3D(); W.muzzle.position.set(0, .012, -(P.br[1] + .07)); }
  g.add(W.muzzle);
  if (detail) {
    // top rail with teeth
    add(rbox(.026, .008, P.hg[1] - P.r0, .002, 1), metal, 0, .05, -((P.hg[1] + P.r0) / 2));
    const n = Math.floor((P.hg[1] - P.r0) / .012), teeth = new THREE.InstancedMesh(rbox(.03, .006, .006, .001, 1), metal, n);
    const m4 = new THREE.Matrix4(); for (let i = 0; i < n; i++) { m4.makeTranslation(0, .056, -(P.r0 + .006 + i * .012)); teeth.setMatrixAt(i, m4); } g.add(teeth);
    // ejection port, bolt, charging handle, mag release
    add(rbox(.004, .022, .06, .001, 1), MAT.dark, .025, .016, -.05);
    W.bolt = add(rbox(.006, .016, .05, .002, 1), MAT.brass === metal ? metal : MAT.gunMetal, .023, .016, -.05);
    add(rbox(.03, .01, .02, .003, 1), metal, -.02, .045, .11);
    add(rbox(.012, .012, .012, .003, 1), metal, .026, -.012, -.01);
    if (kind === 'ar') { for (let i = 0; i < 4; i++) add(rbox(.004, .012, .03, .002, 1), MAT.dark, .03, .005, -(.25 + i * .06)); add(rbox(.024, .03, .03, .004, 1), metal, 0, .022, -.53); }
    // holographic sight
    const so = new THREE.Group(); g.add(so); so.position.set(0, 0, .02);
    mesh(rbox(.044, .014, .1, .004), metal, so, 0, .061, 0, false);
    mesh(rbox(.007, .052, .09, .003), metal, so, -.026, .093, 0, false); mesh(rbox(.007, .052, .09, .003), metal, so, .026, .093, 0, false);
    mesh(rbox(.06, .008, .1, .003), metal, so, 0, .122, 0, false);
    mesh(rbox(.026, .02, .03, .004), metal, so, .03, .08, .02, false);
    const gl = mesh(new THREE.PlaneGeometry(.046, .046), MAT.glass, so, 0, .093, -.04, false); gl.renderOrder = 5;
    const ring = mesh(new THREE.TorusGeometry(.0065, .0005, 6, 32), MAT.reticle, so, 0, .093, -.035, false);
    mesh(sph(.0008, 8, 6), MAT.reticle, ring, 0, 0, 0, false);
    W.sightY = .093;
  } else W.sightY = .06;
  W.g = g; return W;
}
// first-person hands (gloves + sleeves) attached to weapon group
export function buildHands(W, sleeveMat) {
  const g = W.g, glove = MAT.glove;
  const hand = (pos, rot, fingers, fingerDir) => {
    const h = new THREE.Group(); h.position.copy(pos); h.rotation.set(...rot); g.add(h);
    mesh(rbox(.05, .085, .085, .018), glove, h, 0, 0, 0, false);
    fingers.forEach(([x, y, z, rx]) => { const f = mesh(caps(.0105, .045, 0), glove, h, x, y, z, false); f.rotation.x = rx; f.rotation.z = fingerDir; });
    return h;
  };
  // right hand on grip
  hand(V(.012, -.075, .055), [-.35, 0, 0], [[-.03, .02, -.045, 1.5], [-.03, -.005, -.045, 1.5], [-.03, -.03, -.045, 1.45], [-.03, -.052, -.04, 1.4], [-.018, .035, -.06, 1.2]], .2);
  // left hand on handguard
  hand(V(-.03, -.025, -.38), [.2, 0, -.5], [[.035, .025, -.02, .2], [.035, .025, .0, .2], [.035, .025, .02, .2], [.03, .02, .04, .2]], -.9);
  const sleeve = (a, b, r) => { const d = b.clone().sub(a), m = mesh(caps(r, d.length() - r * 2), sleeveMat, g, 0, 0, 0, false); m.position.copy(a).addScaledVector(d, .5); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); };
  sleeve(V(.03, -.1, .1), V(.16, -.32, .48), .048);
  sleeve(V(-.05, -.05, -.34), V(-.24, -.32, .02), .046);
  mesh(cyl(.05, .05, .03, 14), glove, g, .035, -.115, .115, false).rotation.set(1.1, 0, -.6);
}

// ---------- soldier
export function buildSoldier({ camo = 'urban', armor = MAT.armor, visor = 'red', heavy = false, gun = 'ar', scale = 1, gunMat } = {}) {
  const C = MAT.camo[camo], VI = MAT.visor[visor], root = new THREE.Group(), parts = [];
  const add = (geo, m, par, x, y, z, part = 'body') => { const me = mesh(geo, m, par, x, y, z); me.userData.part = part; parts.push(me); return me; };
  const hips = new THREE.Group(); hips.position.y = .98; root.add(hips);
  add(rbox(.34, .2, .24, .07, 3), C, hips, 0, 0, 0);
  add(rbox(.36, .07, .26, .02), armor, hips, 0, .08, 0);
  const leg = sx => {
    const th = new THREE.Group(); th.position.set(sx, -.04, 0); hips.add(th);
    add(caps(.088, .26, -.2), C, th, 0, 0, 0);
    if (heavy) add(rbox(.18, .26, .2, .03), MAT.armorHeavy, th, 0, -.2, .02);
    const sh = new THREE.Group(); sh.position.y = -.43; th.add(sh);
    add(caps(.068, .3, -.2), C, sh, 0, 0, 0);
    add(rbox(.12, .12, .07, .03), armor, sh, 0, 0, .06);
    const ft = new THREE.Group(); ft.position.y = -.42; sh.add(ft);
    add(rbox(.12, .11, .28, .04), MAT.boot, ft, 0, -.02, .05);
    return { th, sh, ft };
  };
  const L = leg(-.105), Rl = leg(.105);
  const spine = new THREE.Group(); spine.position.y = .1; hips.add(spine);
  add(rbox(.32, .26, .21, .08, 3), C, spine, 0, .12, 0);
  const chest = new THREE.Group(); chest.position.y = .25; spine.add(chest);
  add(rbox(.38, .28, .24, .09, 3), C, chest, 0, .1, 0);
  const vest = heavy ? MAT.armorHeavy : armor;
  add(rbox(heavy ? .5 : .41, .33, heavy ? .36 : .3, .04), vest, chest, 0, .08, 0);
  add(rbox(.43, .11, .27, .03), vest, chest, 0, -.1, 0);
  if (heavy) { add(rbox(.2, .12, .26, .04), MAT.armorHeavy, chest, .3, .25, 0); add(rbox(.2, .12, .26, .04), MAT.armorHeavy, chest, -.3, .25, 0); add(rbox(.3, .4, .2, .04), MAT.armorHeavy, chest, 0, .12, -.22); }
  else {
    for (const x of [-.1, 0, .1]) add(rbox(.085, .11, .055, .015), vest, chest, x, .01, .165);
    add(rbox(.2, .24, .1, .02), MAT.radio, chest, 0, .1, -.19);
    const ant = mesh(cyl(.004, .004, .38, 5), MAT.radio, chest, .07, .38, -.2); ant.rotation.z = -.15;
  }
  add(cyl(.055, .06, .1, 12), MAT.balaclava, chest, 0, .29, 0);
  const head = new THREE.Group(); head.position.y = .43; chest.add(head);
  add(sph(.105, 20, 16), MAT.balaclava, head, 0, 0, 0, 'head').scale.set(.95, 1.08, 1);
  const hm = add(new THREE.SphereGeometry(.13, 24, 12, 0, Math.PI * 2, 0, Math.PI * .56), heavy ? MAT.armorHeavy : MAT.helmet, head, 0, .025, -.008, 'head'); hm.scale.set(1, .95, 1.08);
  if (heavy) add(rbox(.24, .12, .1, .03), MAT.armorHeavy, head, 0, -.02, .08, 'head');
  add(rbox(heavy ? .2 : .17, .045, .05, .02), VI, head, 0, .01, heavy ? .135 : .095, 'head');
  for (const sx of [-1, 1]) add(cyl(.042, .042, .035, 14), MAT.radio, head, sx * .115, 0, 0, 'head').rotation.z = Math.PI / 2;
  if (!heavy) add(rbox(.05, .04, .03, .01), MAT.radio, head, 0, .1, .11, 'head');
  // weapon on chest frame
  const W = buildWeapon(gun, { detail: false, metal: gunMat || MAT.gunMetal, poly: MAT.gunPoly });
  W.g.rotation.y = Math.PI; W.g.scale.setScalar(gun === 'mini' ? 1 : .85); W.g.position.set(.12, gun === 'mini' ? .1 : .16, gun === 'mini' ? .32 : .3); chest.add(W.g); W.g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.userData.part = 'body'; parts.push(o); } });
  // arms with IK
  const arms = [];
  for (const sx of [-1, 1]) {
    const up = new THREE.Group(); up.position.set(sx * (heavy ? .29 : .23), .2, 0); chest.add(up);
    add(caps(.058, .2, -.15), C, up, 0, 0, 0);
    if (heavy) add(rbox(.16, .14, .16, .04), MAT.armorHeavy, up, 0, -.02, 0);
    const lo = new THREE.Group(); lo.position.y = -.29; up.add(lo);
    add(caps(.05, .19, -.14), C, lo, 0, 0, 0);
    add(rbox(.07, .09, .055, .02), MAT.glove, lo, 0, -.29, 0);
    arms.push({ up, lo, sx });
  }
  const gripR = V(.12, .092, .262), gripL = V(.1, .16, .45);
  if (gun === 'mini') { gripR.set(.1, .05, .3); gripL.set(-.02, .12, .45); }
  const pose = (lift = 0) => {
    for (const a of arms) ik(a.up, a.lo, a.up.position, (a.sx > 0 ? gripR : gripL).clone().add(V(0, lift, 0)), .29, .28, V(a.sx * .7, -1, -.2));
  };
  pose();
  root.scale.setScalar(scale);
  return { root, parts, hips, spine, chest, head, L, R: Rl, arms, W, pose, scale };
}
// procedural animation state: phase, crouch, aim pitch
export function animSoldier(s, dt, { speed = 0, fwd = 1, aim = 0, crouch = 0, t = 0, flinch = 0 }) {
  const amp = Math.min(1, speed / 3.5);
  s.phase = (s.phase || 0) + dt * speed * 2.2 * (fwd >= 0 ? 1 : -1);
  const p = s.phase, sw = Math.sin(p) * .65 * amp;
  const knee = l => Math.max(0, Math.sin(l)) * 1.1 * amp;
  const cr = crouch;
  s.L.th.rotation.x = -sw - cr * 1.35; s.R.th.rotation.x = sw - cr * 1.05;
  s.L.sh.rotation.x = knee(p + 1.9) + cr * 1.75; s.R.sh.rotation.x = knee(p + 1.9 + Math.PI) + cr * 1.1;
  s.L.ft.rotation.x = -cr * .4; s.R.ft.rotation.x = cr * .3;
  s.R.th.position.z = cr * .1;
  s.hips.position.y = .98 - cr * .4 + Math.abs(Math.cos(p)) * .035 * amp + Math.sin(t * 2.1) * .006;
  s.spine.rotation.x = cr * .25 + amp * .12 + aim * .5 - flinch * .3;
  s.chest.rotation.x = aim * .5;
  s.chest.rotation.y = Math.sin(t * 1.3) * .04 + flinch * .2;
  s.head.rotation.x = -aim * .3;
}

// ---------- props
export function jerseyGeo(len = 3) {
  return cg('jersey' + len, () => {
    const s = shp([[-.3, 0], [.3, 0], [.3, .08], [.12, .33], [.09, .81], [-.09, .81], [-.12, .33], [-.3, .08]]);
    const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: true, bevelThickness: .02, bevelSize: .015, bevelSegments: 2 });
    g.translate(0, 0, -len / 2); g.computeVertexNormals(); return g;
  });
}
export function carBody() {
  return cg('car', () => {
    const s = new THREE.Shape(); s.moveTo(-2.15, .34); s.lineTo(-2.22, .62); s.quadraticCurveTo(-2.2, .84, -1.9, .86); s.lineTo(-1.0, .9); s.quadraticCurveTo(-.75, 1.3, -.45, 1.33); s.lineTo(.7, 1.33); s.quadraticCurveTo(1.0, 1.3, 1.25, .92); s.lineTo(2.05, .86); s.quadraticCurveTo(2.25, .8, 2.22, .55); s.lineTo(2.15, .34);
    s.lineTo(1.75, .34); s.absarc(1.35, .34, .4, 0, Math.PI, false); s.lineTo(-.95, .34); s.absarc(-1.35, .34, .4, 0, Math.PI, false); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 1.66, bevelEnabled: true, bevelThickness: .08, bevelSize: .07, bevelSegments: 3, curveSegments: 10 });
    g.translate(0, 0, -.83); g.computeVertexNormals(); return g;
  });
}
export function carGlass() {
  return cg('carg', () => {
    const s = shp([[-.92, .92], [-.66, 1.28], [.66, 1.28], [1.16, .93]]);
    const g = new THREE.ExtrudeGeometry(s, { depth: 1.84, bevelEnabled: false }); g.translate(0, 0, -.92); return g;
  });
}
export function drumGeo() {
  return cg('drum', () => {
    const pts = []; const r = .29;
    pts.push(new THREE.Vector2(0, 0), new THREE.Vector2(r - .01, 0), new THREE.Vector2(r, .02));
    for (const y of [.3, .58]) pts.push(new THREE.Vector2(r, y - .02), new THREE.Vector2(r + .012, y), new THREE.Vector2(r, y + .02));
    pts.push(new THREE.Vector2(r, .86), new THREE.Vector2(r - .01, .88), new THREE.Vector2(r - .02, .87), new THREE.Vector2(0, .87));
    return new THREE.LatheGeometry(pts, 20);
  });
}
export { mesh, cyl, sph, caps, shp };
