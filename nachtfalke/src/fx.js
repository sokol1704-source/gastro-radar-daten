import * as THREE from 'three';
import * as TX from './tex.js';
import { MAT } from './models.js';
import { R, V, lerp } from './util.js';

class PSys {
  constructor(scene, n, add, map) {
    this.n = n; this.c = 0; this.d = new Float32Array(n * 20); this.p = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.sz = new Float32Array(n); this.rot = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    for (const [k, a, s] of [['position', this.p, 3], ['col', this.col, 4], ['size', this.sz, 1], ['rot', this.rot, 1]]) g.setAttribute(k, new THREE.BufferAttribute(a, s).setUsage(THREE.DynamicDrawUsage));
    this.g = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, uScale: { value: 500 } }, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: 'attribute float size;attribute float rot;attribute vec4 col;varying vec4 vC;varying float vR;uniform float uScale;void main(){vC=col;vR=rot;vec4 mv=modelViewMatrix*vec4(position,1.0);gl_PointSize=min(512.,size*uScale/max(.1,-mv.z));gl_Position=projectionMatrix*mv;}',
      fragmentShader: 'uniform sampler2D map;varying vec4 vC;varying float vR;void main(){vec2 p=gl_PointCoord-.5;float c=cos(vR),s=sin(vR);p=mat2(c,-s,s,c)*p+.5;float a=texture2D(map,p).a*vC.a;if(a<.004)discard;gl_FragColor=vec4(vC.rgb,a);}'
    });
    const pts = new THREE.Points(g, this.mat); pts.frustumCulled = false; pts.renderOrder = add ? 4 : 3; scene.add(pts);
  }
  spawn(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, a, grav = 0, drag = 0) {
    if (this.c >= this.n) return; const o = this.c++ * 20, d = this.d;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o + 6] = life; d[o + 7] = life; d[o + 8] = s0; d[o + 9] = s1;
    d[o + 10] = c0[0]; d[o + 11] = c0[1]; d[o + 12] = c0[2]; d[o + 13] = c1[0]; d[o + 14] = c1[1]; d[o + 15] = c1[2]; d[o + 16] = a; d[o + 17] = grav; d[o + 18] = drag; d[o + 19] = R(0, 6.28);
  }
  update(dt) {
    const d = this.d;
    for (let i = 0; i < this.c; i++) {
      const o = i * 20; d[o + 6] -= dt;
      if (d[o + 6] <= 0) { this.c--; d.copyWithin(o, this.c * 20, this.c * 20 + 20); i--; continue; }
      const t = 1 - d[o + 6] / d[o + 7], dr = 1 - d[o + 18] * dt;
      d[o + 4] += d[o + 17] * dt; d[o + 3] *= dr; d[o + 4] *= dr; d[o + 5] *= dr;
      d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
      if (d[o + 1] < .02 && d[o + 17] < 0) { d[o + 1] = .02; d[o + 4] *= -.3; d[o + 3] *= .5; d[o + 5] *= .5; }
      d[o + 19] += dt * .4;
      this.p[i * 3] = d[o]; this.p[i * 3 + 1] = d[o + 1]; this.p[i * 3 + 2] = d[o + 2]; this.sz[i] = lerp(d[o + 8], d[o + 9], t); this.rot[i] = d[o + 19];
      const q = i * 4; this.col[q] = lerp(d[o + 10], d[o + 13], t); this.col[q + 1] = lerp(d[o + 11], d[o + 14], t); this.col[q + 2] = lerp(d[o + 12], d[o + 15], t); this.col[q + 3] = d[o + 16] * (1 - t) * Math.min(1, t * 10);
    }
    this.g.setDrawRange(0, this.c); for (const k of ['position', 'col', 'size', 'rot']) this.g.attributes[k].needsUpdate = true;
  }
}
export const C = {
  fire0: [3.4, 1.5, .4], fire1: [1.3, .2, .02], spark0: [7, 4.2, 1.6], spark1: [1.6, .35, .05], smoke0: [.16, .14, .13], smoke1: [.34, .31, .29],
  blood0: [.3, .012, .01], blood1: [.1, 0, 0], dust0: [.56, .5, .44], dust1: [.42, .38, .34], flash: [9, 5.5, 2.6], ember: [3.2, 1.2, .3], mist: [.75, .62, .55]
};
export function createFX(scene, Q) {
  const FX = {};
  const ADD = new PSys(scene, Q.touch ? 2200 : 3500, true, TX.dot()), SMK = new PSys(scene, Q.touch ? 1600 : 2600, false, TX.smokeTex());
  FX.ADD = ADD; FX.SMK = SMK;
  FX.sparks = (p, n, dn) => { for (let i = 0; i < n; i++) { const v = V(R(-1, 1), R(-1, 1), R(-1, 1)).normalize().multiplyScalar(R(2, 8)); if (dn) v.addScaledVector(dn, 4); ADD.spawn(p.x, p.y, p.z, v.x, v.y, v.z, R(.15, .45), .05, .015, C.spark0, C.spark1, 1, -14, 1); } };
  FX.dust = (p, n, dn) => { for (let i = 0; i < n; i++) { const v = dn ? dn.clone().multiplyScalar(R(.6, 2.2)) : V(); v.x += R(-.6, .6); v.y += R(0, .8); v.z += R(-.6, .6); SMK.spawn(p.x, p.y, p.z, v.x, v.y, v.z, R(.7, 1.3), .18, 1.1, C.dust0, C.dust1, .75, 0, 2); } };
  FX.blood = (p, dir, n) => { for (let i = 0; i < n; i++) { const v = dir.clone().multiplyScalar(R(1, 4)); v.x += R(-1.5, 1.5); v.y += R(-.5, 2); v.z += R(-1.5, 1.5); SMK.spawn(p.x, p.y, p.z, v.x, v.y, v.z, R(.35, .7), R(.08, .14), R(.3, .5), C.blood0, C.blood1, .95, -9, 1); } };
  FX.muzzle = (p, big = 1) => { ADD.spawn(p.x, p.y, p.z, 0, 0, 0, .05, .35 * big, .55 * big, C.flash, C.flash, .9); SMK.spawn(p.x, p.y, p.z, R(-.2, .2), R(.2, .6), R(-.2, .2), R(.5, .9), .1, .6 * big, C.dust1, C.smoke1, .25, 0, 1); };
  FX.explosion = p => {
    for (let i = 0; i < 80; i++) { const v = V(R(-1, 1), R(-.2, 1), R(-1, 1)).normalize().multiplyScalar(R(2, 11)); ADD.spawn(p.x, p.y + .3, p.z, v.x, v.y, v.z, R(.3, .9), R(.8, 1.8), R(.2, .6), C.fire0, C.fire1, 1, 2, 3); }
    for (let i = 0; i < 46; i++) { const v = V(R(-1, 1), R(0, 1.3), R(-1, 1)).multiplyScalar(R(1, 4)); SMK.spawn(p.x, p.y + .5, p.z, v.x, v.y, v.z, R(2.5, 5), R(1.2, 2.2), R(4, 8), C.smoke0, C.smoke1, .8, .4, 1.2); }
    FX.sparks(p, 50); FX.dust(p, 20, V(0, 1, 0));
  };
  // tracers
  const trGeo = new THREE.BoxGeometry(.028, .028, 1); trGeo.translate(0, 0, .5);
  const trM = [new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 5.6, 2.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 1.8, .9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })];
  const tr = []; for (let i = 0; i < 40; i++) { const m = new THREE.Mesh(trGeo, trM[0]); m.visible = false; m.frustumCulled = false; scene.add(m); tr.push({ m, s: V(), dir: V(), dist: 0, t: 0, on: false, sp: 300 }); }
  FX.tracer = (a, b, enemy) => { const t = tr.find(t => !t.on); if (!t) return; t.on = true; t.s.copy(a); t.dir.subVectors(b, a); t.dist = t.dir.length(); t.dir.normalize(); t.t = 0; t.sp = enemy ? 170 : 340; t.m.material = trM[enemy ? 1 : 0]; t.m.visible = true; };
  // decals
  const decM = [TX.holeTex(), TX.bloodTex()].map(map => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  const dGeo = new THREE.PlaneGeometry(1, 1), decals = []; for (let i = 0; i < 110; i++) { const m = new THREE.Mesh(dGeo, decM[0]); m.visible = false; scene.add(m); decals.push(m); }
  let di = 0;
  FX.decal = (p, n, kind = 0, s = .12) => { const m = decals[di++ % decals.length]; m.material = decM[kind]; m.visible = true; m.scale.setScalar(s); m.position.copy(p).addScaledVector(n, .012); m.lookAt(V().copy(p).add(n)); m.rotateZ(R(0, 6)); };
  FX.clearDecals = () => decals.forEach(d => d.visible = false);
  // shell casings
  const caseG = new THREE.CylinderGeometry(.005, .005, .03, 6); caseG.rotateZ(Math.PI / 2);
  const casings = []; for (let i = 0; i < 30; i++) { const m = new THREE.Mesh(caseG, MAT.brass); m.visible = false; scene.add(m); casings.push({ m, v: V(), t: 0 }); }
  let ci = 0;
  FX.casing = (p, right, up) => { const c = casings[ci++ % casings.length]; c.m.visible = true; c.m.position.copy(p); c.v.copy(right).multiplyScalar(R(2, 3.2)).addScaledVector(up, R(1.2, 2)); c.t = 2.5; c.m.rotation.set(R(0, 3), R(0, 3), 0); };
  // ambient: embers & lamp glow
  const glowM = new THREE.SpriteMaterial({ map: TX.dot(.2), color: new THREE.Color(4, 2.6, 1.2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .5, toneMapped: false });
  FX.lampGlow = pts => pts.forEach(p => { const s = new THREE.Sprite(glowM); s.position.copy(p); s.scale.setScalar(2.2); scene.add(s); });
  FX.update = (dt, cam, fires, T) => {
    for (const f of fires) {
      f.acc += dt * Q.fireRate * f.big; while (f.acc > 1) { f.acc--; ADD.spawn(f.p.x + R(-.5, .5) * f.big, f.p.y + R(0, .3), f.p.z + R(-.4, .4) * f.big, R(-.3, .3), R(1.4, 2.9), R(-.3, .3), R(.5, 1), R(.8, 1.2) * f.big, .2, C.fire0, C.fire1, .9, .6, .5); }
      f.sacc += dt * Q.fireRate * .22; while (f.sacc > 1) { f.sacc--; SMK.spawn(f.p.x + R(-.3, .3), f.p.y + 1.4, f.p.z + R(-.3, .3), R(-.2, .2) + .6, R(1.6, 2.6), R(-.2, .2) - .3, R(4, 7), R(1, 1.6) * f.big, R(6, 10) * f.big, C.smoke0, C.smoke1, .55, 0, .15); }
      if (f.light) f.light.intensity = 70 * f.big * (.75 + Math.sin(T * 17 + f.p.x) * .12 + Math.sin(T * 31 + f.p.z) * .1 + R(0, .15));
    }
    if (Math.random() < dt * Q.fireRate * .5) { const c = cam.position; ADD.spawn(c.x + R(-18, 18), R(.5, 9), c.z + R(-18, 18), R(.3, 1), R(.1, .6), R(-.6, -.1), R(3, 6), .045, .02, C.ember, C.ember, .9); }
    if (Math.random() < dt * 3) { const c = cam.position; SMK.spawn(c.x + R(-30, 30), R(.2, .8), c.z + R(-30, 30), R(.2, .5), 0, R(-.2, .2), R(6, 10), R(3, 5), R(7, 10), C.mist, C.mist, .12); }
    ADD.update(dt); SMK.update(dt);
    for (const t of tr) {
      if (!t.on) continue; t.t += dt * t.sp; const head = Math.min(t.t, t.dist), tail = Math.max(0, head - 5);
      if (tail >= t.dist) { t.on = false; t.m.visible = false; continue; }
      t.m.position.copy(t.s).addScaledVector(t.dir, tail); t.m.lookAt(V().copy(t.s).addScaledVector(t.dir, head + .001)); t.m.scale.set(1, 1, Math.max(.01, head - tail));
    }
    for (const c of casings) {
      if (c.t <= 0) continue; c.t -= dt; if (c.t <= 0) { c.m.visible = false; continue; }
      c.v.y -= 9.8 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += dt * 20; c.m.rotation.y += dt * 9;
      if (c.m.position.y < .01) { c.m.position.y = .01; c.v.y *= -.35; c.v.x *= .5; c.v.z *= .5; }
    }
  };
  FX.setScale = (h, fov) => { ADD.mat.uniforms.uScale.value = SMK.mat.uniforms.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2)); };
  return FX;
}
