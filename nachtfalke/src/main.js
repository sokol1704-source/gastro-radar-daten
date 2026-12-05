import '@fontsource/saira-condensed/600.css';
import '@fontsource/saira-condensed/800.css';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import * as THREE from 'three';
import { TOUCH, R, clamp, lerp, V, tick, store, angDiff } from './util.js';
import { TEX, flashTex } from './tex.js';
import { initMats, MAT, buildWeapon, buildHands, buildSoldier, animSoldier } from './models.js';
import { buildWorld } from './world.js';
import { createFX } from './fx.js';
import { audioInit, SND, setVolume } from './audio.js';
import { createPost, PRESETS } from './post.js';
import { MISSIONS, STORY } from './story.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = Object.assign({ q: TOUCH ? 'mittel' : 'hoch', autoRes: true, sens: 1, assist: true, fps: false, vol: .8 }, store.get('settings', {}));
const PR = Object.assign({ xp: 0, credits: 0, act: 0, unlocked: 1, weapon: 'ar', camo: 'std' }, store.get('profile', {}));
const save = () => { store.set('settings', S); store.set('profile', PR); };
const level = xp => 1 + Math.floor(xp / 2500);
const WEAP = {
  ar: { name: 'KR-7 Sturmgewehr', short: 'KR-7', dmg: 28, rate: .092, mag: 30, res: 180, hip: .022, ads: .0018, recoil: .0105, reload: 2.1, range: 60, fov: 50, snd: 'ar', stats: [72, 62, 72, 64] },
  smg: { name: 'VX-9 Maschinenpistole', short: 'VX-9', dmg: 21, rate: .066, mag: 32, res: 224, hip: .016, ads: .0032, recoil: .0075, reload: 1.75, range: 28, fov: 56, snd: 'smg', stats: [55, 90, 42, 78] }
};
const CAMOS = { std: { name: 'Standard', lvl: 1, sw: '#2c2d2f' }, tan: { name: 'Wüste', lvl: 1, sw: '#96805c' }, night: { name: 'Nacht', lvl: 2, sw: 'linear-gradient(135deg,#2a2b2e 40%,#45474b 40% 60%,#1b1c1e 60%)' }, gold: { name: 'Gold', lvl: 4, sw: 'linear-gradient(135deg,#f6d47a,#b8862e)' } };
const camoMats = c => ({ std: { metal: MAT.gunMetal, poly: MAT.gunPoly }, tan: { metal: MAT.gunMetal, poly: MAT.gunTan }, night: { metal: MAT.gunMetal, poly: MAT.gunNight }, gold: { metal: MAT.gunGold, poly: MAT.gunPoly } }[c]);
const TYPES = {
  s: { name: 'Grauwolf-Soldat', hp: 100, speed: 3.2, acc: .3, dmg: 7, burst: 3, gap: .11, c0: 1, c1: 2, range: 65, score: 100, camo: 'urban', visor: 'red', gun: 'ar', cover: true },
  a: { name: 'Grauwolf-Stoßtrupp', hp: 85, speed: 5, acc: .42, dmg: 13, burst: 1, gap: .1, c0: .8, c1: 1.3, range: 20, score: 120, camo: 'tan', visor: 'amber', gun: 'sg', armor: 'armorTan' },
  h: { name: 'Oberst Varga', hp: 1800, speed: 2.1, acc: .2, dmg: 6, burst: 12, gap: .075, c0: 1.2, c1: 2.2, range: 70, score: 2500, camo: 'black', visor: 'crimson', gun: 'mini', heavy: true, scale: 1.3 }
};

// ---------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .78;
renderer.shadowMap.enabled = true; renderer.setSize(innerWidth, innerHeight);
$('game').appendChild(renderer.domElement);
TEX.ani = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, .03, 3000); camera.rotation.order = 'YXZ'; scene.add(camera);
const post = createPost(renderer, scene, camera);
let Q, world, FX;
const setQ = () => { Q = { ...PRESETS[S.q], touch: TOUCH }; renderer.shadowMap.type = Q.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap; };
setQ();
const progress = (p, t) => { $('lbar').firstChild.style.width = (p * 100) + '%'; $('ltxt').textContent = t; };

// ---------- state
const P = { pos: V(), vel: V(), yaw: 0, pitch: 0, hp: 100, lastHit: -9, ground: true, ammo: 30, res: 180, gren: 3, reload: 0, adsK: 0, fireT: 0, shots: 0, hits: 0, kills: 0, heads: 0, score: 0, bob: 0, kick: 0, swX: 0, swY: 0, lyaw: 0, lpitch: 0, sprintK: 0, nadeCD: 0, crouch: false, crouchK: 0, t0: 0, lastKill: -9, multi: 0, stepB: 0 };
let state = 'load', prevState = 'play', T = 0, shake = 0, firing = false, aimHeld = false, adsToggle = false;
let mi = 0, M = MISSIONS[0], queue = [], alive = 0, spawnT = 0, killsM = 0, totalM = 0, midSaid = false, clearT = 0, radioQ = [], radioT = 0, xpStart = 0;
const enemies = [], nades = [], picks = []; let hitList = [];
const keys = {}, joy = { id: null, x0: 0, y0: 0, dx: 0, dy: 0 }, looks = new Map(); const fireIds = new Set();
const ray = new THREE.Raycaster();
let VM = null, flash = null, mLight, W = null, op = null, opYaw = 0, lobbyT = 0;

// ---------- viewmodel
function buildVM() {
  if (VM) camera.remove(VM);
  VM = new THREE.Group(); camera.add(VM);
  W = buildWeapon(PR.weapon, { ...camoMats(PR.camo), detail: true }); VM.add(W.g);
  buildHands(W, MAT.camo.green);
  W.g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } });
  const fm = new THREE.MeshBasicMaterial({ map: FX.flashTex, color: new THREE.Color(7, 4.5, 2.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  flash = new THREE.Group(); for (const r of [0, Math.PI / 2]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(.24, .24), fm); p.rotation.y = Math.PI / 2; p.rotation.x = r; flash.add(p); }
  const ff = new THREE.Mesh(new THREE.PlaneGeometry(.2, .2), fm); flash.add(ff); flash.position.copy(W.muzzle.position); flash.position.z -= .06; flash.visible = false; W.g.add(flash);
  if (!mLight) { mLight = new THREE.PointLight(0xffa050, 0, 10, 2); mLight.position.set(.1, 0, -.8); camera.add(mLight); }
  W.st = WEAP[PR.weapon]; W.hip = V(.14, -.165, -.4); W.ads = V(0, -W.sightY, -.31);
  W.mag0 = W.mag ? W.mag.position.clone() : null;
}
function buildOperator() {
  if (op) scene.remove(op.root);
  op = buildSoldier({ camo: 'green', armor: MAT.armor, visor: 'teal', gun: PR.weapon, gunMat: camoMats(PR.camo).metal });
  op.root.position.copy(world.lobby); scene.add(op.root);
}

// ---------- helpers
function pushOut(p, r, feet) {
  for (const b of world.boxes) {
    if (b.y1 <= feet + .42 || b.y0 > feet + 1.7) continue;
    const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1); let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
    else { const l = p.x - b.x0, rr = b.x1 - p.x, t = p.z - b.z0, bb = b.z1 - p.z, m = Math.min(l, rr, t, bb); if (m === l) p.x = b.x0 - r; else if (m === rr) p.x = b.x1 + r; else if (m === t) p.z = b.z0 - r; else p.z = b.z1 + r; }
  }
}
function groundAt(x, z, feet, r) { let g = 0; for (const b of world.boxes) if (b.y1 <= feet + .42 && x > b.x0 - r * .6 && x < b.x1 + r * .6 && z > b.z0 - r * .6 && z < b.z1 + r * .6 && b.y1 > g) g = b.y1; return g; }
function rebuildHits() { hitList = world.solid.concat([world.ground]); for (const e of enemies) if (!e.dead) hitList.push(...e.s.parts); }
const eyeH = () => 1.62 - P.crouchK * .58;

// ---------- player actions
function startReload() { if (P.reload > 0 || P.ammo === W.st.mag || P.res <= 0) return; P.reload = W.st.reload; SND.magOut(.15); SND.click(W.st.reload * .55); SND.click(W.st.reload * .85); }
function jump() { if (P.ground) { if (P.crouch) { P.crouch = false; syncBtn(); return; } P.vel.y = 7.3; P.ground = false; } }
function toggleCrouch() { P.crouch = !P.crouch; syncBtn(); }
function syncBtn() { $('bcrouch').classList.toggle('on', P.crouch); $('baim').classList.toggle('on', adsToggle); }
const _q = new THREE.Quaternion();
function shoot() {
  const st = W.st; P.fireT = st.rate; P.ammo--; P.shots++; SND[st.snd]();
  const mv = Math.hypot(P.vel.x, P.vel.z) / 5, s = lerp(st.hip + mv * .03, st.ads + mv * .008, P.adsK) * (1 - P.crouchK * .3);
  const org = camera.getWorldPosition(V()), dir = V(R(-s, s), R(-s, s), -1).normalize().applyQuaternion(camera.getWorldQuaternion(_q));
  ray.set(org, dir); ray.far = 400; const h = ray.intersectObjects(hitList, false)[0];
  const end = h ? h.point.clone() : org.clone().addScaledVector(dir, 400), mp = W.muzzle.getWorldPosition(V());
  if (P.shots % 2 === 0) FX.tracer(mp, end, false);
  if (h) {
    const e = h.object.userData.enemy;
    if (e && !e.dead) {
      const head = h.object.userData.part === 'head', fall = h.distance > st.range ? .7 : 1;
      hurtEnemy(e, st.dmg * fall * (head ? (e.k === 'h' ? 3 : 2.3) : 1) * R(.92, 1.08), head, dir); FX.blood(h.point, dir, head ? 14 : 8);
      if (Math.random() < .5) { ray.set(h.point, dir); ray.far = 3; const g = ray.intersectObjects(world.solid.concat([world.ground]), false)[0]; if (g) FX.decal(g.point, g.face ? g.face.normal.clone().transformDirection(g.object.matrixWorld) : V(0, 1, 0), 1, R(.3, .6)); }
    } else {
      const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : V(0, 1, 0);
      FX.sparks(h.point, 6, n); FX.dust(h.point, 3, n); FX.decal(h.point, n, 0, R(.09, .14));
    }
  }
  P.pitch += st.recoil * (1 - P.adsK * .4) * (1 - P.crouchK * .25); P.yaw += R(-.004, .004); P.kick = 1;
  flash.visible = true; flash.rotation.z = R(0, 6); flash.scale.setScalar(R(.8, 1.3)); mLight.intensity = 28;
  if (W.bolt) W.bolt.position.z = -.02;
  const port = (W.bolt || W.muzzle).getWorldPosition(V()), right = V(1, 0, 0).applyQuaternion(camera.quaternion), up = V(0, 1, 0).applyQuaternion(camera.quaternion);
  FX.casing(port, right, up);
  if (TOUCH && S.assist) assist(.5);
}
function assist(str) {
  let best = null, ba = .1; const f = V(0, 0, -1).applyQuaternion(camera.quaternion), cp = camera.position;
  for (const e of enemies) { if (e.dead || !e.los) continue; const tp = e.s.root.position.clone(); tp.y += (1.25 - e.crouch * .4) * e.sc; const d = tp.sub(cp), a = f.angleTo(d); if (a < ba) { ba = a; best = d.clone(); } }
  if (best) { const ty = Math.atan2(-best.x, -best.z), tp = Math.atan2(best.y, Math.hypot(best.x, best.z)); P.yaw += angDiff(P.yaw, ty) * .16 * str; P.pitch += (tp - P.pitch) * .13 * str; }
  return !!best;
}
function hurtEnemy(e, dmg, head, dir) {
  e.hp -= dmg; P.hits++; e.flinch = 1; e.alertT = 0; hitmark(false); head ? SND.head() : SND.hit();
  if (e.hp <= 0) killEnemy(e, head, dir);
  if (e.k === 'h') { $('bp').style.width = Math.max(0, e.hp / e.T.hp * 100) + '%'; if (!midSaid && e.hp < e.T.hp / 2) { midSaid = true; radio(M.mid); } }
}
function killEnemy(e, head, dir) {
  e.dead = true; e.deadT = 0; const fwd = V(Math.sin(e.yaw), 0, Math.cos(e.yaw)); e.fall = dir && dir.dot(fwd) > 0 ? -1 : 1; e.side = R(-.35, .35);
  P.kills++; killsM++; alive--; if (head) P.heads++; const pts = e.T.score + (head ? 50 : 0); P.score += pts;
  hitmark(true); SND.kill(); pop(head ? `Kopfschuss  +${pts}` : `+${pts}`); feed(e.T.name, head);
  P.multi = T - P.lastKill < 3.5 ? P.multi + 1 : 1; P.lastKill = T;
  if (P.multi >= 2) medal(['', '', 'Doppelabschuss', 'Dreifachabschuss', 'Vierfachabschuss'][Math.min(4, P.multi)] || 'Gemetzel', `+${P.multi * 50}`), P.score += P.multi * 50;
  else if (head && Math.random() < .5) medal('Kopfschuss', '+50');
  // drop weapon
  const g = e.s.W.g; scene.attach(g); e.gun = { g, v: V(R(-1, 1), R(1, 2.5), R(-1, 1)), w: V(R(-4, 4), R(-4, 4), R(-4, 4)) };
  rebuildHits();
  if (Math.random() < .35 || e.k === 'h') dropAmmo(e.s.root.position);
  if (!M.boss && !midSaid && killsM >= Math.ceil(totalM / 2)) { midSaid = true; radio(M.mid); }
  if (killsM >= totalM) missionClear();
}
function hurtPlayer(d, src) {
  if (state !== 'play') return; P.hp -= d; P.lastHit = T; SND.pain(); shake = Math.max(shake, .25);
  const a = Math.atan2(src.x - P.pos.x, src.z - P.pos.z) - (P.yaw + Math.PI); const di = $('dind'); di.style.transform = `rotate(${-a}rad)`; di.style.opacity = 1; di.dataset.t = T;
  if (P.hp <= 0) { P.hp = 0; die(); }
}
// grenades & pickups
const nadeGeo = new THREE.SphereGeometry(.07, 12, 10);
function throwNade() {
  if (P.gren <= 0 || P.nadeCD > 0 || state !== 'play') return; P.gren--; P.nadeCD = 1;
  const m = new THREE.Mesh(nadeGeo, MAT.helmet); m.castShadow = true; const d = V(0, 0, -1).applyQuaternion(camera.quaternion);
  m.position.copy(camera.position).addScaledVector(d, .5); scene.add(m); nades.push({ m, v: d.multiplyScalar(17).add(V(0, 4.5, 0)), t: 1.9 }); SND.click();
}
const boomL = new THREE.PointLight(0xff8a3a, 0, 45, 2); scene.add(boomL);
function explode(p) {
  SND.boom(); shake = Math.max(shake, 1.2 * clamp(1 - p.distanceTo(P.pos) / 40, .1, 1)); boomL.position.copy(p).y += 1.5; boomL.intensity = 1200; post.grade.uniforms.flash.value = .25;
  FX.explosion(p); FX.decal(V(p.x, .02, p.z), V(0, 1, 0), 0, 2.4);
  for (const e of enemies) { if (e.dead) continue; const d = e.s.root.position.distanceTo(p); if (d < 7.5) hurtEnemy(e, (e.k === 'h' ? 180 : 260) * (1 - d / 7.5), false, e.s.root.position.clone().sub(p).normalize()); }
  const dp = P.pos.distanceTo(p); if (dp < 6) hurtPlayer(70 * (1 - dp / 6), p);
}
function updNades(dt) {
  for (let i = nades.length - 1; i >= 0; i--) {
    const n = nades[i], p = n.m.position, o = p.clone(); n.v.y -= 20 * dt; p.addScaledVector(n.v, dt);
    for (const b of world.boxes) if (p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1 && p.y < b.y1 && p.y > b.y0) { if (o.y >= b.y1) { p.y = b.y1; n.v.y *= -.3; n.v.x *= .6; n.v.z *= .6; } else { p.x = o.x; p.z = o.z; n.v.x *= -.4; n.v.z *= -.4; } }
    if (p.y < .07) { p.y = .07; n.v.y *= -.3; n.v.x *= .6; n.v.z *= .6; } n.m.rotation.x += dt * 8; n.t -= dt;
    if (n.t <= 0) { explode(p.clone()); scene.remove(n.m); nades.splice(i, 1); }
  }
}
const pickM = new THREE.MeshBasicMaterial({ color: new THREE.Color(.4, 4, 1.4), toneMapped: false });
function dropAmmo(p) {
  const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(.5, .3, .3), MAT.armor); b.castShadow = true; g.add(b);
  const s = new THREE.Mesh(new THREE.BoxGeometry(.52, .05, .32), pickM); g.add(s); g.position.set(p.x, .35, p.z); scene.add(g); picks.push({ g, nade: Math.random() < .35 });
}
function updPicks(dt) {
  for (let i = picks.length - 1; i >= 0; i--) {
    const k = picks[i]; k.g.rotation.y += dt * 1.5; k.g.position.y = .35 + Math.sin(T * 3 + i) * .06;
    if (Math.hypot(k.g.position.x - P.pos.x, k.g.position.z - P.pos.z) < 1.6) {
      const n = Math.round(W.st.mag * 2); P.res += n; let txt = `+${n} Munition`; if (k.nade && P.gren < 4) { P.gren++; txt += ' · +1 Granate'; }
      SND.pick(); pop(txt); scene.remove(k.g); picks.splice(i, 1);
    }
  }
}

// ---------- enemies
function makeEnemy(k, pos) {
  const T_ = TYPES[k], s = buildSoldier({ camo: T_.camo, armor: MAT[T_.armor || 'armor'], visor: T_.visor, heavy: T_.heavy, gun: T_.gun, scale: T_.scale || 1 });
  s.root.position.copy(pos); scene.add(s.root);
  const e = { k, T: T_, s, sc: T_.scale || 1, hp: T_.hp, dead: false, t: 0, wake: R(.8, 1.6), los: false, losT: 0, moveT: 0, tgt: pos.clone(), cool: R(.5, 1.2), burst: 0, flinch: 0, yaw: Math.atan2(P.pos.x - pos.x, P.pos.z - pos.z), deadT: 0, crouch: 0, crouchT: 0, mode: 'move', coverH: 0, phaseT: 0, cycles: 0, alertT: 0, speed: 0 };
  s.parts.forEach(p => p.userData.enemy = e); enemies.push(e); rebuildHits(); return e;
}
function headPos(e) { const a = e.s.root.position.clone(); a.y += (1.62 - e.crouch * .55) * e.sc; return a; }
function los(e) { const a = headPos(e), b = camera.position, d = V().subVectors(b, a), dist = d.length(); ray.set(a, d.normalize()); ray.far = dist; return ray.intersectObjects(world.solid, false).length === 0; }
function pickCover(e) {
  const ep = e.s.root.position, c = [];
  for (const b of world.boxes) {
    if (b.y1 < .8 || b.y1 > 3.2) continue; const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, dp = Math.hypot(cx - P.pos.x, cz - P.pos.z);
    if (dp < 9 || dp > 32 || Math.hypot(cx - ep.x, cz - ep.z) > 26 || Math.abs(cx) > 54 || Math.abs(cz) > 54) continue;
    if (enemies.some(o => o !== e && !o.dead && o.coverB === b)) continue; c.push(b);
  }
  if (!c.length) return false;
  const b = c[Math.floor(Math.random() * c.length)], cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  let dx = cx - P.pos.x, dz = cz - P.pos.z; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
  const hw = (b.x1 - b.x0) / 2, hd = (b.z1 - b.z0) / 2, t = Math.min(Math.abs(dx) > 1e-3 ? (hw + .55) / Math.abs(dx) : 99, Math.abs(dz) > 1e-3 ? (hd + .55) / Math.abs(dz) : 99);
  e.tgt.set(clamp(cx + dx * t, -54, 54), 0, clamp(cz + dz * t, -54, 50)); e.coverB = b; e.coverH = b.y1; e.mode = 'move'; e.moveT = 9; return true;
}
function pickTgt(e) {
  const T_ = e.T; if (T_.cover && Math.random() < .8 && pickCover(e)) return;
  e.coverB = null; const r0 = e.k === 'a' ? 4 : e.k === 'h' ? 14 : 12, r1 = e.k === 'a' ? 9 : e.k === 'h' ? 24 : 26;
  const ang = Math.atan2(e.s.root.position.x - P.pos.x, e.s.root.position.z - P.pos.z) + R(-1, 1), r = R(r0, r1);
  e.tgt.set(clamp(P.pos.x + Math.sin(ang) * r, -54, 54), 0, clamp(P.pos.z + Math.cos(ang) * r, -54, 50)); e.moveT = R(2.5, 5); e.mode = 'move';
}
function eShoot(e, dist) {
  const mp = e.s.W.muzzle.getWorldPosition(V()); FX.muzzle(mp, e.k === 'h' ? 1.3 : 1); SND.eshot(clamp(1.2 - dist / 60, .15, .9));
  const mv = Math.hypot(P.vel.x, P.vel.z), p = e.T.acc * clamp(1.25 - dist / 45, .25, 1) * (mv > 6 ? .6 : mv > 2 ? .8 : 1) * (TOUCH ? .75 : 1) * (1 - P.crouchK * .3) * (e.crouch > .5 ? .7 : 1);
  const tgt = camera.position.clone(); tgt.y -= .25;
  if (Math.random() < p) { hurtPlayer(e.T.dmg * R(.85, 1.15), e.s.root.position); tgt.x += R(-.6, .6); tgt.z += R(-.6, .6); }
  else { tgt.x += R(-1.8, 1.8); tgt.y += R(-.5, 1.5); tgt.z += R(-1.8, 1.8); tgt.sub(mp).multiplyScalar(2).add(mp); if (dist < 30 && Math.random() < .3) SND.whiz(); }
  if (Math.random() < .7) FX.tracer(mp, tgt, true);
}
function updEnemies(dt) {
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i], g = e.s.root;
    if (e.dead) {
      e.deadT += dt; const k1 = Math.min(1, e.deadT / .3), k2 = clamp((e.deadT - .12) / .55, 0, 1);
      animSoldier(e.s, dt, { crouch: k1 * .7, aim: -.4 * k2, t: T });
      g.rotation.x = e.fall * k2 * k2 * 1.5; g.rotation.z = e.side * k2; g.position.y = -k2 * .05;
      for (const a of e.s.arms) a.up.rotation.x = lerp(a.up.rotation.x, -1.6 * e.fall, k2 * .1);
      if (e.gun) { const G = e.gun; if (G.g.position.y > .06) { G.v.y -= 9.8 * dt; G.g.position.addScaledVector(G.v, dt); G.g.rotation.x += G.w.x * dt; G.g.rotation.z += G.w.z * dt; } else { G.g.position.y = .06; G.g.rotation.x = lerp(G.g.rotation.x, 0, .2); G.g.rotation.z = lerp(G.g.rotation.z, Math.PI / 2, .2); } }
      if (e.deadT > 8) g.position.y -= (e.deadT - 8) * .4;
      if (e.deadT > 10) { scene.remove(g); if (e.gun) scene.remove(e.gun.g); enemies.splice(i, 1); }
      continue;
    }
    e.t += dt; e.losT -= dt; if (e.losT <= 0) { e.losT = R(.2, .35); e.los = los(e); }
    const dx = P.pos.x - g.position.x, dz = P.pos.z - g.position.z, dist = Math.hypot(dx, dz);
    e.moveT -= dt; const tx = e.tgt.x - g.position.x, tz = e.tgt.z - g.position.z, tl = Math.hypot(tx, tz);
    let wantCrouch = 0, mv = 0;
    if (e.mode === 'move') {
      if (tl > .5) { const sp = e.T.speed * (e.los && !e.coverB ? .65 : 1); g.position.x += tx / tl * sp * dt; g.position.z += tz / tl * sp * dt; mv = sp; }
      else if (e.coverB) { e.mode = 'cover'; e.phaseT = R(.8, 1.6); e.hidden = e.coverH < 1.5; e.cycles = 0; }
      if (e.moveT <= 0 || (tl <= .5 && !e.coverB)) pickTgt(e);
    } else {
      e.phaseT -= dt; wantCrouch = e.hidden && e.coverH < 1.5 ? 1 : 0;
      if (e.phaseT <= 0) { e.hidden = !e.hidden; e.phaseT = e.hidden ? R(1, 2.2) : R(1.6, 3); if (!e.hidden) e.cycles++; }
      if (e.cycles > 3 || dist < 6 || (e.hidden && e.los && e.coverH < 1.5 && e.t - e.alertT > 1)) { e.alertT = e.t; pickTgt(e); }
      if (e.coverH >= 1.5 && e.hidden) { const s = Math.sin(e.t * 1.4); g.position.x += s * dt * .6; }
    }
    for (const o of enemies) if (o !== e && !o.dead) { const ox = g.position.x - o.s.root.position.x, oz = g.position.z - o.s.root.position.z, od = Math.hypot(ox, oz); if (od < 1.1 && od > .001) { g.position.x += ox / od * (1.1 - od) * .5; g.position.z += oz / od * (1.1 - od) * .5; } }
    pushOut(g.position, .42 * e.sc, 0); g.position.x = clamp(g.position.x, -56, 56); g.position.z = clamp(g.position.z, -56, 56);
    e.crouch = lerp(e.crouch, wantCrouch, Math.min(1, dt * 6));
    const want = e.los || e.mode === 'cover' ? Math.atan2(dx, dz) : (mv ? Math.atan2(tx, tz) : e.yaw);
    e.yaw += angDiff(e.yaw, want) * Math.min(1, dt * 7); g.rotation.y = e.yaw;
    const fwd = mv ? (Math.cos(Math.atan2(tx, tz) - e.yaw)) : 1;
    e.flinch = Math.max(0, e.flinch - dt * 5);
    const aim = clamp(Math.atan2(camera.position.y - headPos(e).y, dist) * -1, -.6, .6);
    animSoldier(e.s, dt, { speed: mv, fwd, aim: e.los ? aim : 0, crouch: e.crouch, t: T + i, flinch: e.flinch });
    if (e.k === 'h' && e.s.W.spin) e.s.W.spin.rotation.z += dt * (e.burst > 0 ? 30 : 2);
    const canShoot = e.los && dist < e.T.range && e.t > e.wake && state === 'play' && !(e.mode === 'cover' && e.hidden && e.coverH < 1.5);
    if (canShoot) { e.cool -= dt; if (e.cool <= 0) { if (e.burst > 0) { e.burst--; e.cool = e.T.gap; eShoot(e, dist); } else { e.burst = e.T.burst; e.cool = R(e.T.c0, e.T.c1) * (e.k === 'h' && e.hp < e.T.hp / 2 ? .6 : 1); } } }
  }
}
function spawner(dt) {
  if (state !== 'play' || !queue.length) return; spawnT -= dt; if (spawnT > 0 || alive >= M.max) return; spawnT = R(.9, 2.2);
  const far = world.spawns.filter(s => s.distanceTo(P.pos) > 30), list = far.length ? far : world.spawns, p = list[Math.floor(Math.random() * list.length)].clone(); p.x += R(-2, 2);
  const k = queue.shift(), e = makeEnemy(k, p); pickTgt(e); alive++;
  if (k === 'h') { $('boss').style.display = 'block'; hint('Oberst Varga: Ziel auf den leuchtenden Visor!', 4); }
}

// ---------- player update
function updPlayer(dt) {
  let ix = 0, iz = 0; if (keys.KeyW || keys.ArrowUp) iz++; if (keys.KeyS || keys.ArrowDown) iz--; if (keys.KeyA || keys.ArrowLeft) ix--; if (keys.KeyD || keys.ArrowRight) ix++;
  if (joy.id !== null) { ix += joy.dx; iz -= joy.dy; } const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
  const ads = (aimHeld || adsToggle) && P.reload <= 0;
  const sprint = (keys.ShiftLeft || keys.ShiftRight || (joy.id !== null && il > .96 && joy.dy < -.8)) && iz > .5 && !ads && !firing;
  if (sprint && P.crouch) { P.crouch = false; syncBtn(); }
  $('joy').classList.toggle('spr', sprint);
  P.sprintK = lerp(P.sprintK, sprint ? 1 : 0, Math.min(1, dt * 8)); P.adsK = lerp(P.adsK, ads && !sprint ? 1 : 0, Math.min(1, dt * 13)); P.crouchK = lerp(P.crouchK, P.crouch ? 1 : 0, Math.min(1, dt * 10));
  const spd = (sprint ? 7.8 : 5) * (1 - P.adsK * .45) * (1 - P.crouchK * .45), sy = Math.sin(P.yaw), cy = Math.cos(P.yaw), tx = (ix * cy - iz * sy) * spd, tz = (-ix * sy - iz * cy) * spd, k = Math.min(1, dt * (P.ground ? 11 : 2.5));
  P.vel.x += (tx - P.vel.x) * k; P.vel.z += (tz - P.vel.z) * k; P.vel.y -= 22 * dt; P.pos.addScaledVector(P.vel, dt);
  pushOut(P.pos, .4, P.pos.y); P.pos.x = clamp(P.pos.x, -56, 56); P.pos.z = clamp(P.pos.z, -56, 56);
  const gy = groundAt(P.pos.x, P.pos.z, P.pos.y, .4); if (P.pos.y <= gy) { P.pos.y = gy; P.vel.y = 0; P.ground = true; } else P.ground = false;
  P.pitch = clamp(P.pitch, -1.4, 1.4); const hs = Math.hypot(P.vel.x, P.vel.z);
  if (P.ground) { P.bob += dt * hs * 1.7; const sb = Math.floor(P.bob / Math.PI); if (sb !== P.stepB) { P.stepB = sb; if (hs > 1) SND.step(); } }
  if (T - P.lastHit > 4 && P.hp < 100) P.hp = Math.min(100, P.hp + 22 * dt); P.nadeCD -= dt;
  shake = Math.max(0, shake - dt * 1.6); const sk = shake * shake * .05;
  camera.position.set(P.pos.x, P.pos.y + eyeH() + Math.sin(P.bob * 2) * .03 * Math.min(1, hs / 5) * (1 - P.adsK * .8), P.pos.z);
  camera.rotation.set(P.pitch + R(-sk, sk), P.yaw + R(-sk, sk), Math.sin(P.bob) * .004 * Math.min(1, hs / 5));
  const fov = lerp(78, W.st.fov, P.adsK) + P.sprintK * 4; if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); setPScale(); }
  camera.updateMatrixWorld(); world.followSun(P.pos);
  const hurt = clamp((1 - P.hp / 100) * 1.25 - .15, 0, 1); post.grade.uniforms.hurt.value = lerp(post.grade.uniforms.hurt.value, hurt, Math.min(1, dt * 6));
}
function updWeapon(dt) {
  const st = W.st; P.fireT -= dt;
  if (P.reload > 0) { P.reload -= dt; if (P.reload <= 0) { const n = Math.min(st.mag - P.ammo, P.res); P.ammo += n; P.res -= n; P.reload = 0; } }
  if (firing && P.reload <= 0 && P.fireT <= 0 && P.sprintK < .5) { if (P.ammo > 0) shoot(); else { startReload(); if (P.res <= 0 && P.fireT <= 0) { SND.click(); P.fireT = .3; } } }
  let onEnemy = false; if (TOUCH && S.assist && P.adsK > .6) onEnemy = assist(.25);
  $('ch').classList.toggle('enemy', onEnemy);
  P.kick = Math.max(0, P.kick - dt * 9); if (P.fireT < st.rate * .5) { flash.visible = false; mLight.intensity = 0; }
  if (W.bolt) W.bolt.position.z = lerp(W.bolt.position.z, -.05, Math.min(1, dt * 30));
  const dy = P.yaw - P.lyaw, dp = P.pitch - P.lpitch; P.lyaw = P.yaw; P.lpitch = P.pitch;
  P.swX = lerp(P.swX, clamp(dy * 1.2, -.05, .05), Math.min(1, dt * 10)); P.swY = lerp(P.swY, clamp(-dp * 1.2, -.05, .05), Math.min(1, dt * 10));
  const a = P.adsK, hs = Math.hypot(P.vel.x, P.vel.z) / 5, bx = Math.sin(P.bob) * .012 * hs * (1 - a * .85), by = Math.abs(Math.cos(P.bob)) * .012 * hs * (1 - a * .85);
  const rl = P.reload > 0 ? Math.sin(Math.PI * (1 - P.reload / st.reload)) : 0, sp = P.sprintK, br = Math.sin(T * 1.6) * .003 * (1 - a);
  VM.position.set(lerp(W.hip.x, W.ads.x, a) + P.swX * (1 - a * .7) + bx + sp * -.04, lerp(W.hip.y, W.ads.y, a) + P.swY * (1 - a * .7) - by - rl * .06 - sp * .03 + br, lerp(W.hip.z, W.ads.z, a) + P.kick * .045 * (1 - a * .5));
  VM.rotation.set(P.kick * .045 * (1 - a * .6) - rl * .35 - sp * .25, lerp(.03, 0, a) + sp * .55 + rl * .2, rl * .5 + sp * .25 + P.crouchK * .03);
  if (W.mag && W.mag0) { const rp = P.reload > 0 ? 1 - P.reload / st.reload : 0, out = rp > .15 && rp < .7 ? Math.sin((rp - .15) / .55 * Math.PI) : 0; W.mag.position.y = W.mag0.y - out * .25; W.mag.visible = out < .95; }
}

// ---------- HUD
function hitmark(k) { const h = $('hm'); h.className = k ? 'k' : ''; h.style.opacity = 1; h.dataset.t = T; }
function pop(t) { const p = $('pop'), d = document.createElement('div'); d.textContent = t; p.innerHTML = ''; p.appendChild(d); }
function medal(t, s) { const m = $('medal'), d = document.createElement('div'); d.textContent = t; const sm = document.createElement('small'); sm.textContent = s; d.appendChild(sm); m.innerHTML = ''; m.appendChild(d); }
function feed(t, head) { const f = $('feed'), d = document.createElement('div'); d.innerHTML = `Falke <em>▸</em> `; d.appendChild(document.createTextNode(t)); if (head) { const s = document.createElement('span'); s.className = 'hs'; s.textContent = ' · Kopfschuss'; d.appendChild(s); } f.prepend(d); while (f.children.length > 4) f.lastChild.remove(); }
function hint(t, dur = 5) { const h = $('hint'); h.textContent = t; h.style.opacity = 1; h.dataset.t = T + dur; }
const mc = $('mini').getContext('2d');
function drawMini() {
  const S_ = 300, c = S_ / 2, s = c / 40; mc.clearRect(0, 0, S_, S_); mc.save(); mc.beginPath(); mc.roundRect(0, 0, S_, S_, 20); mc.clip();
  mc.translate(c, c); mc.rotate(P.yaw); mc.fillStyle = 'rgba(255,255,255,.2)';
  for (const b of world.boxes) { const x0 = (b.x0 - P.pos.x) * s, z0 = (b.z0 - P.pos.z) * s; if (Math.abs(x0) > 260 || Math.abs(z0) > 260) continue; mc.fillRect(x0, z0, (b.x1 - b.x0) * s, (b.z1 - b.z0) * s); }
  mc.fillStyle = '#6cff9a'; for (const k of picks) mc.fillRect((k.g.position.x - P.pos.x) * s - 5, (k.g.position.z - P.pos.z) * s - 5, 10, 10);
  for (const e of enemies) { if (e.dead) continue; mc.fillStyle = e.k === 'h' ? '#ff1a0a' : '#ff4a3a'; mc.beginPath(); mc.arc((e.s.root.position.x - P.pos.x) * s, (e.s.root.position.z - P.pos.z) * s, e.k === 'h' ? 11 : 8, 0, 7); mc.fill(); }
  mc.restore(); mc.fillStyle = 'rgba(255,255,255,.12)'; mc.beginPath(); mc.moveTo(c, c); mc.arc(c, c, 170, -Math.PI / 2 - .6, -Math.PI / 2 + .6); mc.fill();
  mc.fillStyle = '#fff'; mc.beginPath(); mc.moveTo(c, c - 14); mc.lineTo(c + 10, c + 10); mc.lineTo(c, c + 4); mc.lineTo(c - 10, c + 10); mc.fill();
}
let hudAm = '', fpsA = 0, fpsN = 0, fpsT = 0, dynT = 0;
function updHUD() {
  $('mp').style.width = (killsM / totalM * 100) + '%';
  const mo = mi === 2 ? `Störsender ${Math.round(killsM / totalM * 100)} %` : `${M.obj} · noch ${totalM - killsM}`; if ($('mo').textContent !== mo) $('mo').textContent = mo;
  $('score').textContent = P.score.toLocaleString('de-DE');
  $('hp').style.width = P.hp + '%'; $('hpn').textContent = Math.ceil(P.hp); $('hp').style.background = P.hp < 35 ? 'var(--red)' : '';
  const am = `${P.ammo}<span>/${P.res}</span>`; if (am !== hudAm) { hudAm = am; $('an').innerHTML = am; }
  $('aw').textContent = (P.reload > 0 ? 'Lädt nach … · ' : P.ammo === 0 ? 'Leer! · ' : '') + `${W.st.short} · Granaten ${P.gren}`;
  const mv = Math.hypot(P.vel.x, P.vel.z) / 5, gap = (6 + mv * 14 + P.kick * 8) * (1 - P.adsK) * (1 - P.crouchK * .3), ch = $('ch').children;
  ch[0].style.top = (-gap - 10) + 'px'; ch[1].style.top = gap + 'px'; ch[2].style.left = (-gap - 10) + 'px'; ch[3].style.left = gap + 'px'; $('ch').style.opacity = 1 - P.adsK;
  if (T - $('hm').dataset.t > .15) $('hm').style.opacity = 0; if (T - $('dind').dataset.t > .9) $('dind').style.opacity = 0; if ($('hint').dataset.t < T) $('hint').style.opacity = 0;
  if (Math.floor(T * 15) !== Math.floor((T - 1 / 60) * 15)) drawMini();
}
// ---------- radio & story flow
function radio(lines) { radioQ.push(...lines); }
function updRadio(dt) {
  radioT -= dt; if (radioT > 0) return; const r = $('radio'); if (!radioQ.length) { r.style.display = 'none'; return; }
  const [w, t] = radioQ.shift(); r.style.display = 'block'; r.className = w === 'Varga' ? 'foe' : ''; $('rw').textContent = w === 'Varga' ? 'Oberst Varga (Funk)' : w; $('rt').textContent = t; radioT = Math.max(3, t.length * .065); SND.radio();
}
const radioTotal = () => radioQ.reduce((s, [, t]) => s + Math.max(3, t.length * .065), 0) + Math.max(0, radioT);
const ov = $('ov');
function showOv(html) { ov.innerHTML = `<div class="card">${html}</div>`; ov.style.display = 'flex'; $('hud').style.display = 'none'; $('touch').style.display = 'none'; exitLock(); ov.querySelector('.btn')?.focus(); }
function hideOv() { ov.style.display = 'none'; }
function showBrief(i) { mi = i; M = MISSIONS[i]; state = 'brief'; $('lobby').style.display = 'none'; showOv(`<h2>${M.title}</h2><div class="where">${M.where}</div><p>${M.brief}</p><div class="goal">Ziel: ${M.obj}</div><button class="btn" data-go="play">Einsatz beginnen</button><button class="btn ghost" data-go="lobby">Zurück</button>`); }
function statsHTML() { const acc = P.shots ? Math.round(P.hits / P.shots * 100) : 0, tm = Math.round(T - P.t0); return `<div class="stats"><div><b>${P.kills}</b><span>Abschüsse</span></div><div><b>${P.heads}</b><span>Kopfschüsse</span></div><div><b>${acc} %</b><span>Trefferquote</span></div><div><b>${Math.floor(tm / 60)}:${String(tm % 60).padStart(2, '0')}</b><span>Einsatzzeit</span></div></div>`; }
function award(bonus) {
  const gain = P.score + bonus, before = PR.xp, lv0 = level(before); PR.xp += gain; PR.credits += Math.round(gain / 10); save();
  const lv1 = level(PR.xp), pct = ((PR.xp % 2500) / 2500 * 100).toFixed(1);
  if (lv1 > lv0) setTimeout(SND.level, 400);
  return `<div class="xpgain"><b>+${gain.toLocaleString('de-DE')} EP</b>${lv1 > lv0 ? ` · <span style="color:var(--acc)">Neuer Rang: Level ${lv1}</span>` : ''}<div class="xpb"><i id="xpg" style="width:${((before % 2500) / 2500 * 100).toFixed(1)}%" data-w="${pct}"></i></div></div>`;
}
function die() {
  state = 'dead'; SND.pain(); post.grade.uniforms.hurt.value = 1;
  setTimeout(() => { showOv(`<h2>Gefallen</h2><div class="where">${M.title}</div><p>Varga im Funk: „Wieder ein Vogel weniger.“ Adler-Eins: „Falke? Falke, bitte kommen …“</p>${statsHTML()}<button class="btn" data-go="retry">Akt neu starten</button><button class="btn ghost" data-go="lobby">Zur Lobby</button>`); }, 1400);
}
function missionClear() { state = 'clear'; radio(M.end); clearT = radioTotal() + 1.5; $('boss').style.display = 'none'; }
function actDone() {
  const last = mi === MISSIONS.length - 1; PR.unlocked = Math.max(PR.unlocked, Math.min(MISSIONS.length, mi + 2)); PR.act = last ? 0 : mi + 1;
  const xp = award(1000 + mi * 500); state = 'result'; clearWorld();
  if (last) showOv(`<h2>Einsatz beendet</h2><div class="where">Kessel · 20:14 Uhr</div><p>${STORY.epilogue}</p>${statsHTML()}${xp}<button class="btn" data-go="lobby">Zur Lobby</button>`);
  else showOv(`<h2>${M.title} geschafft</h2><div class="where">${M.where}</div>${statsHTML()}${xp}<button class="btn" data-go="next">Nächster Akt</button><button class="btn ghost" data-go="lobby">Zur Lobby</button>`);
  requestAnimationFrame(() => requestAnimationFrame(() => { const x = $('xpg'); if (x) x.style.width = x.dataset.w + '%'; }));
}
function clearWorld() {
  for (const e of enemies) { scene.remove(e.s.root); if (e.gun) scene.remove(e.gun.g); } enemies.length = 0;
  for (const n of nades) scene.remove(n.m); nades.length = 0; for (const k of picks) scene.remove(k.g); picks.length = 0;
  rebuildHits(); radioQ = []; radioT = 0; $('radio').style.display = 'none'; FX.clearDecals();
}
function beginMission() {
  clearWorld(); buildVM(); if (op) op.root.visible = false;
  Object.assign(P, { hp: 100, ammo: W.st.mag, res: W.st.res + mi * 30, gren: 3, reload: 0, yaw: 0, pitch: 0, lastHit: -9, adsK: 0, crouch: false, crouchK: 0, score: 0, kills: 0, heads: 0, shots: 0, hits: 0, t0: T, multi: 0 });
  P.pos.set(0, 0, 46); P.vel.set(0, 0, 0); adsToggle = false; syncBtn();
  queue = M.wave.split(''); totalM = queue.length; killsM = 0; alive = 0; spawnT = 2; midSaid = false; post.grade.uniforms.hurt.value = 0;
  $('mt').textContent = M.title; $('boss').style.display = 'none'; $('bp').style.width = '100%';
  state = 'play'; hideOv(); $('lobby').style.display = 'none'; $('hud').style.display = 'block'; if (TOUCH) $('touch').style.display = 'block'; VM.visible = true;
  radio(M.start); if (mi === 0) hint(TOUCH ? 'Links laufen · rechts wischen zum Umsehen · Feuer halten und ziehen' : 'Klick ins Bild für Mausblick · WASD · Linksklick feuern · Rechtsklick Visier · C ducken', 7);
  lock();
}
function pause() { if (state !== 'play' && state !== 'clear') return; prevState = state; state = 'pause'; firing = false; fireIds.clear(); showOv(`<h2>Pausiert</h2><div class="where">${M.title}</div><button class="btn" data-go="resume">Weiter</button><button class="btn ghost" data-go="retry">Neu starten</button><button class="btn ghost" data-go="lobby">Lobby</button>`); }
ov.addEventListener('click', e => {
  const b = e.target.closest('[data-go]'); if (!b) return; audioInit(); SND.ui(); const g = b.dataset.go;
  if (g === 'play' || g === 'retry') beginMission();
  else if (g === 'next') showBrief(mi + 1);
  else if (g === 'resume') { state = prevState; hideOv(); $('hud').style.display = 'block'; if (TOUCH) $('touch').style.display = 'block'; lock(); }
  else if (g === 'lobby') { clearWorld(); hideOv(); showLobby(); }
});

// ---------- lobby
function showLobby() {
  state = 'lobby'; $('lobby').style.display = 'block'; $('hud').style.display = 'none'; $('touch').style.display = 'none'; if (VM) VM.visible = false;
  buildOperator(); op.root.visible = true; opYaw = -.5; renderLobby(); post.grade.uniforms.hurt.value = 0;
}
function renderLobby() {
  const lv = level(PR.xp); $('plvl').textContent = lv; $('pxpt').textContent = `${(PR.xp % 2500).toLocaleString('de-DE')} / 2.500 EP`; $('pxp').style.width = (PR.xp % 2500) / 25 + '%'; $('pcr').textContent = PR.credits.toLocaleString('de-DE');
  const m = MISSIONS[PR.act]; $('lact').textContent = m.title; $('lactp').textContent = m.teaser; $('opw').textContent = WEAP[PR.weapon].name + ' · ' + CAMOS[PR.camo].name;
  $('acts').innerHTML = MISSIONS.map((m, i) => `<button data-act="${i}" class="${i === PR.act ? 'on' : ''}" ${i >= PR.unlocked ? 'disabled' : ''}>${['I', 'II', 'III', 'IV'][i]}</button>`).join('');
}
$('acts').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; PR.act = +b.dataset.act; save(); SND.ui(); renderLobby(); });
$('playb').addEventListener('click', () => { audioInit(); SND.ui(); if (TOUCH) { document.documentElement.requestFullscreen?.().catch(() => { }); screen.orientation?.lock?.('landscape').catch(() => { }); } showBrief(PR.act); });
const panel = $('panel'), pb = $('pbody');
function openPanel(kind) { audioInit(); SND.ui(); panel.style.display = 'block'; panel.dataset.kind = kind; renderPanel(); }
function renderPanel() {
  const k = panel.dataset.kind, lv = level(PR.xp);
  if (k === 'weap') {
    pb.innerHTML = `<div class="ph"><div class="h">Waffen</div><button class="x" data-x aria-label="Schließen">×</button></div><div class="grid2">${Object.entries(WEAP).map(([id, w]) => `<button class="wcard ${PR.weapon === id ? 'on' : ''}" data-w="${id}"><div class="h">${w.name}</div><small>${id === 'ar' ? 'Ausgewogen, präzise auf Distanz' : 'Schnell, stark auf kurze Distanz'}</small><div class="st">${['Schaden', 'Feuerrate', 'Reichweite', 'Kontrolle'].map((n, i) => `<span>${n}</span><i><b style="width:${w.stats[i]}%"></b></i>`).join('')}</div></button>`).join('')}</div>
    <div class="sec">Tarnung</div><div class="camos">${Object.entries(CAMOS).map(([id, c]) => `<button class="camo ${PR.camo === id ? 'on' : ''}" data-c="${id}" ${lv < c.lvl ? 'disabled' : ''}><i style="background:${c.sw}"></i>${c.name}${lv < c.lvl ? `<small>ab Level ${c.lvl}</small>` : ''}</button>`).join('')}</div>`;
  } else if (k === 'set') {
    const tg = (id, on) => `<button class="tg ${on ? 'on' : ''}" data-t="${id}" aria-pressed="${on}"></button>`;
    pb.innerHTML = `<div class="ph"><div class="h">Einstellungen</div><button class="x" data-x aria-label="Schließen">×</button></div>
    <div class="sec">Grafikqualität</div><div class="seg">${Object.entries(PRESETS).map(([id, p]) => `<button data-q="${id}" class="${S.q === id ? 'on' : ''}">${p.label}</button>`).join('')}</div>
    <div class="note">Ultra nutzt Umgebungsverdeckung und 4K-Schatten. Für ältere Handys Niedrig oder Mittel wählen.</div>
    <div class="row"><span>Automatische Auflösung (hält das Spiel flüssig)</span>${tg('autoRes', S.autoRes)}</div>
    <div class="row"><span>FPS anzeigen</span>${tg('fps', S.fps)}</div>
    <div class="row"><span>Zielhilfe (Touch)</span>${tg('assist', S.assist)}</div>
    <div class="row"><label for="sens">Empfindlichkeit</label><input id="sens" type="range" min=".4" max="2" step=".05" value="${S.sens}"></div>
    <div class="row"><label for="vol">Lautstärke</label><input id="vol" type="range" min="0" max="1" step=".05" value="${S.vol}"></div>`;
  } else {
    pb.innerHTML = `<div class="ph"><div class="h">Die Story</div><button class="x" data-x aria-label="Schließen">×</button></div><div class="card" style="max-width:none">${STORY.intro.map(p => `<p>${p}</p>`).join('')}<div class="sec">Figuren</div>${STORY.cast.map(([n, d]) => `<p><b>${n}</b> · ${d}</p>`).join('')}</div>`;
  }
}
panel.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return; SND.ui();
  if (t.dataset.x !== undefined) { panel.style.display = 'none'; renderLobby(); return; }
  if (t.dataset.w) { PR.weapon = t.dataset.w; save(); buildOperator(); }
  if (t.dataset.c && !t.disabled) { PR.camo = t.dataset.c; save(); buildOperator(); }
  if (t.dataset.q) { S.q = t.dataset.q; save(); applyQuality(); }
  if (t.dataset.t) { S[t.dataset.t] = !S[t.dataset.t]; save(); $('fpsc').style.display = S.fps ? 'block' : 'none'; if (!S.autoRes) { post.dyn = 1; post.resize(); setPScale(); } }
  renderPanel();
});
panel.addEventListener('input', e => { if (e.target.id === 'sens') S.sens = +e.target.value; if (e.target.id === 'vol') { S.vol = +e.target.value; setVolume(S.vol); } save(); });
$('nweap').onclick = () => openPanel('weap'); $('nset').onclick = () => openPanel('set'); $('nstory').onclick = () => openPanel('story');
function applyQuality() {
  setQ(); post.dyn = 1; post.build(Q); const sh = world.sun.shadow; sh.mapSize.set(Q.shadow, Q.shadow); sh.map?.dispose(); sh.map = null; setPScale();
  scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); });
}
// lobby operator rotate by drag
let opDrag = null;
$('lobby').addEventListener('pointerdown', e => { if (e.target === $('lobby') || e.target.closest('.opname')) opDrag = e.clientX; });
addEventListener('pointermove', e => { if (opDrag !== null && state === 'lobby') { opYaw += (e.clientX - opDrag) * .01; opDrag = e.clientX; } });
addEventListener('pointerup', () => opDrag = null);
function updLobby(dt) {
  lobbyT += dt; const L = world.lobby; op.root.rotation.y = opYaw + Math.PI; op.root.position.copy(L);
  animSoldier(op, dt, { t: lobbyT, aim: .32 + Math.sin(lobbyT * .7) * .03 });
  const off = V(-.95 + Math.sin(lobbyT * .2) * .08, 1.32, -3.1);
  camera.position.set(L.x + off.x, L.y + off.y, L.z + off.z); camera.lookAt(L.x - .62, 1.08, L.z);
  if (Math.abs(camera.fov - 42) > .01) { camera.fov = 42; camera.updateProjectionMatrix(); setPScale(); }
  world.followSun(L);
}
function cine() {
  const a = T * .045; camera.position.set(Math.sin(a) * 40, 8 + Math.sin(T * .13) * 1.5, Math.cos(a) * 36 + 6); camera.lookAt(0, 5, -8);
  if (Math.abs(camera.fov - 60) > .01) { camera.fov = 60; camera.updateProjectionMatrix(); setPScale(); } world.followSun(V(0, 0, 0));
}

// ---------- input
const cvs = renderer.domElement;
function lock() { if (TOUCH) return; try { const p = cvs.requestPointerLock?.(); p?.catch?.(() => { }); } catch (e) { } }
function exitLock() { if (document.pointerLockElement) document.exitPointerLock?.(); }
const playing = () => state === 'play' || state === 'clear';
addEventListener('keydown', e => {
  keys[e.code] = true; if (!playing()) return;
  if (e.code === 'KeyR') startReload(); if (e.code === 'Space') { jump(); e.preventDefault(); } if (e.code === 'KeyG') throwNade();
  if (e.code === 'KeyC' || e.code === 'ControlLeft') toggleCrouch(); if (e.code === 'Escape' || e.code === 'KeyP') pause();
});
addEventListener('keyup', e => keys[e.code] = false);
cvs.addEventListener('mousedown', e => { if (TOUCH || !playing()) return; audioInit(); if (!document.pointerLockElement) lock(); if (e.button === 0) firing = true; if (e.button === 2) aimHeld = true; });
addEventListener('mouseup', e => { if (e.button === 0) firing = false; if (e.button === 2) aimHeld = false; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => { if (TOUCH || !playing()) return; if (document.pointerLockElement || (e.buttons & 1)) { const k = .0022 * S.sens * (1 - P.adsK * .45); P.yaw -= e.movementX * k; P.pitch -= e.movementY * k; } });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && playing() && !TOUCH) pause(); });
const tl = $('touch');
tl.addEventListener('touchstart', e => {
  e.preventDefault(); audioInit();
  for (const t of e.changedTouches) {
    const a = t.target.closest?.('[data-a]')?.dataset.a;
    if (a === 'fire') { fireIds.add(t.identifier); firing = true; looks.set(t.identifier, { x: t.clientX, y: t.clientY }); }
    else if (a === 'aim') { adsToggle = !adsToggle; syncBtn(); }
    else if (a === 'reload') startReload(); else if (a === 'jump') jump(); else if (a === 'nade') throwNade(); else if (a === 'crouch') toggleCrouch(); else if (a === 'pause') pause();
    else if (t.clientX < innerWidth * .42 && joy.id === null) { joy.id = t.identifier; joy.x0 = t.clientX; joy.y0 = t.clientY; joy.dx = joy.dy = 0; const j = $('joy'); j.style.display = 'block'; j.style.left = t.clientX + 'px'; j.style.top = t.clientY + 'px'; j.firstChild.style.transform = ''; }
    else looks.set(t.identifier, { x: t.clientX, y: t.clientY });
  }
}, { passive: false });
tl.addEventListener('touchmove', e => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.identifier === joy.id) { let dx = t.clientX - joy.x0, dy = t.clientY - joy.y0; const l = Math.hypot(dx, dy); if (l > 62) { dx *= 62 / l; dy *= 62 / l; } joy.dx = dx / 62; joy.dy = dy / 62; $('joy').firstChild.style.transform = `translate(${dx}px,${dy}px)`; }
    const l = looks.get(t.identifier);
    if (l) { const ch = $('ch').classList.contains('enemy') ? .7 : 1, k = .0058 * S.sens * (1 - P.adsK * .5) * ch; P.yaw -= (t.clientX - l.x) * k; P.pitch -= (t.clientY - l.y) * k; l.x = t.clientX; l.y = t.clientY; }
  }
}, { passive: false });
const tend = e => { for (const t of e.changedTouches) { if (t.identifier === joy.id) { joy.id = null; joy.dx = joy.dy = 0; $('joy').style.display = 'none'; } looks.delete(t.identifier); if (fireIds.delete(t.identifier) && !fireIds.size) firing = false; } };
tl.addEventListener('touchend', tend); tl.addEventListener('touchcancel', tend);
function setPScale() { FX.setScale(renderer.domElement.height, camera.fov); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); post.resize(); setPScale(); checkRot(); });
const checkRot = () => $('rot').classList.toggle('need', TOUCH && innerHeight > innerWidth && state !== 'load');
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

// ---------- loop
const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop); const dt = Math.min(clock.getDelta(), .05); T += dt;
  if (playing()) {
    updPlayer(dt); updWeapon(dt); updEnemies(dt); updNades(dt); updPicks(dt); spawner(dt); updRadio(dt); updHUD();
    if (state === 'clear') { clearT -= dt; if (clearT <= 0) actDone(); }
  } else if (state === 'lobby') updLobby(dt);
  else if (state === 'brief' || state === 'result') cine();
  if (state !== 'pause') { FX.update(dt, camera, world.fires, T); world.update(dt, T, camera); boomL.intensity *= Math.pow(.002, dt); post.grade.uniforms.flash.value *= Math.pow(.01, dt); }
  post.render(T);
  // fps + dynamic resolution
  fpsA += dt; fpsN++; if (fpsA >= 1) { const fps = fpsN / fpsA; $('fpsc').textContent = `${Math.round(fps)} FPS · ${Math.round(renderer.getPixelRatio() * 100) / 100}x`; fpsA = 0; fpsN = 0;
    if (S.autoRes && playing() && T - dynT > 2) { const d = post.dyn || 1; if (fps < 42 && d > .55) { post.dyn = d - .1; post.resize(); setPScale(); dynT = T; } else if (fps > 57 && d < 1) { post.dyn = Math.min(1, d + .05); post.resize(); setPScale(); dynT = T; } } }
}

// ---------- boot
async function boot() {
  progress(.05, 'Materialien …'); await tick();
  initMats(); FX = createFX(scene, Q); FX.flashTex = flashTex();
  progress(.15, 'Himmel …'); await tick();
  world = await buildWorld(scene, renderer, Q, progress);
  FX.lampGlow(world.lamps);
  post.build(Q); world.sun.shadow.mapSize.set(Q.shadow, Q.shadow); setVolume(S.vol); $('fpsc').style.display = S.fps ? 'block' : 'none';
  if (TOUCH) document.body.classList.add('tch');
  buildVM(); VM.visible = false; buildOperator(); rebuildHits(); setPScale();
  progress(.95, 'Shader werden vorbereitet …'); await tick();
  const warm = ['s', 'a', 'h'].map((k, i) => makeEnemy(k, V(i * 2, 0, 40)));
  camera.position.set(0, 2, 50); camera.lookAt(0, 1, 40); renderer.compile(scene, camera); post.render(0);
  for (const e of warm) scene.remove(e.s.root); enemies.length = 0; rebuildHits();
  progress(1, 'Bereit'); await tick();
  $('load').style.display = 'none'; showLobby(); checkRot(); loop();
}
if (import.meta.env.DEV || location.search.includes('debug')) window.__nf = {
  P, enemies, st: () => state, info: () => ({ state, k: killsM, t: totalM, q: queue.length, a: alive, pr: renderer.getPixelRatio() }),
  spawnAll: () => { while (queue.length) { const e = makeEnemy(queue.shift(), world.spawns[0].clone()); pickTgt(e); alive++; } },
  killAll: () => { for (const e of enemies.slice()) if (!e.dead) hurtEnemy(e, 9999, true, V(0, 0, -1)); },
  skip: () => { if (state === 'clear') { clearT = 0; radioQ = []; } },
  face: (d = 6) => { const e = enemies.find(e => !e.dead); if (!e) return 0; P.pos.set(e.s.root.position.x, 0, e.s.root.position.z + d); P.yaw = 0; P.pitch = -.05; e.wake = 99; return 1; },
  look: (y, p, x, z) => { P.yaw = y; P.pitch = p; if (x !== undefined) P.pos.set(x, 0, z); }, freeze: () => { for (const e of enemies) { e.wake = 999; e.T = { ...e.T, speed: 0 }; } }
};
boot().catch(err => { $('ltxt').textContent = 'Fehler beim Laden: ' + err.message; console.error(err); });
