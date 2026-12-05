import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import * as TX from './tex.js';
import { MAT, rbox, jerseyGeo, carBody, carGlass, drumGeo, mesh, cyl } from './models.js';
import { rng, tick, V } from './util.js';

const std = o => new THREE.MeshStandardMaterial(o);
function uvBox(geo, w, h, d, s = 12) {
  const uv = geo.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / s, uv.getY(i) * dims[f][1] / s); }
  return geo;
}

export async function buildWorld(scene, renderer, Q, progress) {
  const W = { boxes: [], solid: [], fires: [], blinkers: [], lamps: [], spawns: [] };
  const sr = rng(1704), SR = (a, b) => a + sr() * (b - a);
  // ---------- sky, sun, environment
  const sky = new Sky(); sky.scale.setScalar(2500);
  const su = sky.material.uniforms; su.turbidity.value = 6; su.rayleigh.value = 2.4; su.mieCoefficient.value = .006; su.mieDirectionalG.value = .9;
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(76), THREE.MathUtils.degToRad(232));
  su.sunPosition.value.copy(sunDir); W.sunDir = sunDir;
  const envScene = new THREE.Scene(); envScene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, .02).texture; scene.environmentIntensity = .85;
  envScene.remove(sky); scene.add(sky);
  scene.fog = new THREE.FogExp2(0xb98d6e, .0058);
  const sun = new THREE.DirectionalLight(0xffb47e, 3.6); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 260 });
  sun.shadow.bias = -.0003; sun.shadow.normalBias = .04; scene.add(sun, sun.target); W.sun = sun;
  scene.add(new THREE.HemisphereLight(0x9cb4d8, 0x6a4c34, 1.05));
  // clouds
  const cloudM = new THREE.ShaderMaterial({
    uniforms: { sunDir: { value: sunDir }, time: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.BackSide, fog: false,
    vertexShader: 'varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 vDir;uniform vec3 sunDir;uniform float time;
float h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p*=2.07;a*=.5;}return v;}
void main(){vec3 d=normalize(vDir);if(d.y<.005)discard;vec2 uv=d.xz/(d.y+.12);vec3 p=vec3(uv*1.3+vec2(time*.006,time*.002),time*.004);
float c=smoothstep(.47,.75,fb(p))*smoothstep(.0,.18,d.y);float s=max(dot(d,normalize(sunDir)),0.);
float th=fb(p*1.7+vec3(.3,.1,.2));vec3 lit=mix(vec3(.62,.46,.44),vec3(1.7,1.0,.6),pow(s,4.))+vec3(2.2,1.,.45)*pow(s,30.);
vec3 col=mix(lit,lit*vec3(.42,.38,.45),smoothstep(.4,.85,th));gl_FragColor=vec4(col,c*.9);}`
  });
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(1600, 32, 16), cloudM); clouds.renderOrder = -1; scene.add(clouds); W.clouds = clouds;
  progress(.25, 'Texturen …'); await tick();

  // ---------- materials from procedural textures
  const asph = TX.asphalt(); for (const k in asph) asph[k].repeat.set(52, 36);
  const groundM = std({ ...asph, roughness: 1, normalScale: new THREE.Vector2(.9, .9) });
  const concS = TX.concrete(); const concM = std({ ...concS, roughness: 1 });
  const quayS = TX.concrete([160, 154, 142], 22); for (const k in quayS) quayS[k].repeat.set(60, 2); const quayM = std({ ...quayS, roughness: 1 });
  progress(.4, 'Fassaden …'); await tick();
  const facM = [0, 1, 2, 3].map(k => std({ ...TX.facade(k, 31 + k * 7), emissive: 0xffffff, emissiveIntensity: 1.6, roughness: 1, metalness: .15 }));
  progress(.55, 'Container …'); await tick();
  const contCols = [[140, 42, 32], [34, 70, 110], [184, 96, 30], [60, 92, 58], [110, 112, 112]];
  const contM = contCols.map((c, i) => std({ ...TX.container(c, 41 + i, ['GRW', 'KSL', 'NRD', 'HLX', 'MAE'][i]), roughness: 1, metalness: .35 }));
  const woodM = std({ ...TX.wood(), roughness: 1 });
  const sandM = std({ ...TX.fabric([150, 132, 98], 86), roughness: 1 });
  const rustS = TX.metal([70, 46, 34], 67, .8); const burntM = std({ ...rustS, metalness: .5, roughness: 1 });
  const steelM = std({ ...TX.metal([88, 92, 96], 68, .45), metalness: .8, roughness: 1 });
  const paint = c => std({ color: c, roughness: .35, metalness: .4, envMapIntensity: 1.2 });
  const orangeM = paint(0xd2661e), whiteM = paint(0xd8d4cc), hullM = std({ color: 0x2a2f36, roughness: .6, metalness: .4 });
  const tireM = std({ color: 0x141414, roughness: .9 }), glassM = std({ color: 0x0b0e12, roughness: .05, metalness: .95 });
  const redL = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, .35, .2), toneMapped: false });
  const lampL = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6.5, 3.5), toneMapped: false });
  const fenceT = TX.fence(); fenceT.repeat.set(1, 1);
  const fenceM = std({ map: fenceT, alphaTest: .5, side: THREE.DoubleSide, metalness: .7, roughness: .5 });
  const lineM = std({ color: 0xd9c27a, roughness: .7 }), yellowM = std({ color: 0xe0b020, roughness: .6 });
  W.mats = { concM, burntM };
  progress(.7, 'Hafen wird gebaut …'); await tick();

  // ---------- helpers
  const { boxes, solid } = W;
  function col(x0, x1, z0, z1, y0, y1, m) { boxes.push({ x0, x1, z0, z1, y0, y1 }); if (m) solid.push(m); }
  function block(w, h, d, x, y, z, m, o = {}) {
    const g = o.geo || uvBox(new THREE.BoxGeometry(w, h, d), w, h, d, o.uv || 3);
    const me = new THREE.Mesh(g, m); me.position.set(x, y + h / 2, z); if (o.ry) me.rotation.y = o.ry;
    me.castShadow = o.cast !== false; me.receiveShadow = true; scene.add(me);
    if (o.col !== false) { const sw = o.ry && Math.abs(Math.sin(o.ry)) > .7, hw = (sw ? d : w) / 2, hd = (sw ? w : d) / 2; col(x - hw, x + hw, z - hd, z + hd, y, y + h, me); }
    return me;
  }
  function free(x, z, hw, hd, mg = 1.6) {
    if (Math.abs(x) > 52 || z < -52 || z > 50) return false;
    if (Math.abs(x) < 5 && z > 32) return false;
    if (x > 3 && x < 17 && z > 40) return false;
    if (Math.abs(x) < 4 && Math.abs(z + 44) < 5) return false;
    for (const b of boxes) if (x + hw + mg > b.x0 && x - hw - mg < b.x1 && z + hd + mg > b.z0 && z - hd - mg < b.z1) return false;
    return true;
  }
  // ---------- ground, quay, water
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 300), groundM); ground.rotation.x = -Math.PI / 2; ground.position.z = 58 - 150; ground.receiveShadow = true; scene.add(ground); W.ground = ground;
  const quay = new THREE.Mesh(new THREE.PlaneGeometry(420, 7), quayM); quay.rotation.x = -Math.PI / 2; quay.position.set(0, .012, 54.5); quay.receiveShadow = true; scene.add(quay);
  const yl = new THREE.Mesh(new THREE.PlaneGeometry(420, .25), yellowM); yl.rotation.x = -Math.PI / 2; yl.position.set(0, .02, 51); scene.add(yl);
  block(420, 2.2, 1.2, 0, -2, 58.6, quayM, { col: false, uv: 2 });
  const wn = TX.waterNormal(); wn.repeat.set(90, 45);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(2400, 1200), std({ color: 0x14202a, roughness: .05, metalness: .92, normalMap: wn, normalScale: new THREE.Vector2(.3, .3), envMapIntensity: 1.3 }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, -1.4, 658); scene.add(water); W.water = water;
  for (let x = -54; x <= 54; x += 9) { const b = mesh(cyl(.18, .24, .5, 12), steelM, scene, x, .25, 57.6); b.receiveShadow = true; }
  for (let z = -54; z < 50; z += 6) { const m = new THREE.Mesh(new THREE.PlaneGeometry(.16, 3), lineM); m.rotation.x = -Math.PI / 2; m.position.set(-2.5, .015, z); m.receiveShadow = true; scene.add(m); }
  // ---------- buildings
  function building(x, z, w, d, h, kind, collide = true, shadows = true) {
    const m = block(w, h, d, x, 0, z, facM[kind], { col: collide, cast: shadows, uv: 12 });
    block(w + .4, .8, d + .4, x, h, z, concM, { col: false, cast: shadows });
    if (shadows && sr() < .8) { for (let i = 0; i < 2; i++) block(SR(1.5, 3), SR(1, 2), SR(1.5, 3), x + SR(-w / 3, w / 3), h + .8, z + SR(-d / 3, d / 3), steelM, { col: false }); }
    if (shadows && sr() < .35) { const t = mesh(cyl(1.4, 1.4, 3, 16), woodM, scene, x + SR(-w / 4, w / 4), h + 3.6, z + SR(-d / 4, d / 4)); for (const a of [0, 2.1, 4.2]) mesh(cyl(.08, .08, 2, 6), steelM, scene, t.position.x + Math.cos(a), h + 1.8, t.position.z + Math.sin(a)); }
    if (shadows && sr() < .3) { mesh(cyl(.05, .05, 8, 5), steelM, scene, x, h + 4.8, z); const l = mesh(new THREE.SphereGeometry(.3, 8, 8), redL, scene, x, h + 8.9, z, false); W.blinkers.push(l); }
    return m;
  }
  for (let x = -86; x <= 86; x += 17) building(x, -72, SR(13, 16), 14, SR(16, 42), (x / 17 + 9) % 4 | 0, false);
  for (const sx of [-1, 1]) for (let z = -52; z <= 44; z += 16) building(sx * 71, z, 14, SR(12, 15), SR(14, 36), (z / 16 + 4 + sx) & 3, false);
  [[-36, -32, 16, 12, 13, 1], [34, -34, 14, 16, 19, 0], [-38, 24, 14, 14, 11, 3], [37, 22, 12, 16, 24, 2]].forEach(([x, z, w, d, h, k]) => building(x, z, w, d, h, k));
  // skyline (instanced per facade kind)
  const skyG = uvBox(new THREE.BoxGeometry(1, 1, 1), 22, 60, 22, 12); skyG.translate(0, .5, 0);
  const skyN = Q.touch ? 50 : 80, inst = facM.map(m => new THREE.InstancedMesh(skyG, m, skyN)), cnt = [0, 0, 0, 0], m4 = new THREE.Matrix4();
  for (let i = 0; i < skyN; i++) {
    const a = SR(-Math.PI * .97, -.03), r = SR(130, 320), k = i % 4, h = SR(25, 130), w = SR(14, 32);
    m4.compose(V(Math.cos(a) * r, 0, Math.sin(a) * r), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), sr() * 3), V(w, h, w)); inst[k].setMatrixAt(cnt[k]++, m4);
  }
  inst.forEach((m, k) => { m.count = cnt[k]; scene.add(m); });
  // ---------- ships & cranes
  function ship(x, z, len) {
    block(len, 11, 20, x, -7, z, hullM, { col: false, cast: false });
    block(len, .6, 20.4, x, 3.4, z, orangeM, { col: false, cast: false });
    block(16, 14, 17, x - len * .34, 4, z, whiteM, { col: false, cast: false });
    block(18, 1, 19, x - len * .34, 14, z, whiteM, { col: false, cast: false });
    for (let i = 0; i < Math.floor(len / 9); i++) for (let s = 0; s < 2; s++) block(6, 2.6, 18, x - len * .2 + i * 7, 4 + s * 2.6, z, contM[(i + s * 2) % 5], { col: false, cast: false, uv: 2 });
  }
  ship(-70, 150, 120); ship(110, 240, 150);
  function crane(x, z, m) {
    for (const dx of [-7, 7]) for (const dz of [-6, 6]) { block(1.1, 34, 1.1, x + dx, -1.4, z + dz, m, { col: false }); }
    for (const dz of [-6, 6]) for (let y = 6; y < 32; y += 8) block(14, .6, .6, x, y, z + dz, m, { col: false });
    for (const dx of [-7, 7]) for (let y = 6; y < 32; y += 8) block(.6, .6, 12, x + dx, y, z, m, { col: false });
    for (const dx of [-5, 5]) block(1.4, 1.6, 86, x + dx, 32, z + 20, m, { col: false });
    for (let k = -18; k < 62; k += 5) block(10, .3, .3, x, 33.4, z + k, m, { col: false });
    block(10, 5, 9, x, 33.6, z + 2, whiteM, { col: false });
    block(1, 16, 1, x, 32, z - 6, m, { col: false });
    const l = mesh(new THREE.SphereGeometry(.45, 8, 8), redL, scene, x, 48.4, z - 6, false); W.blinkers.push(l);
  }
  crane(-28, 66, orangeM); crane(26, 68, whiteM); crane(82, 72, orangeM);
  // ---------- radio mast
  const mastM = std({ color: 0xa83a22, roughness: .5, metalness: .6 });
  block(5, 1, 5, 0, 0, -44, concM);
  for (const dx of [-1.3, 1.3]) for (const dz of [-1.3, 1.3]) block(.22, 36, .22, dx, 1, dz - 44, mastM, { col: false });
  for (let y = 4; y < 36; y += 4) { block(2.8, .14, .14, 0, y, -45.3, mastM, { col: false }); block(2.8, .14, .14, 0, y, -42.7, mastM, { col: false }); block(.14, .14, 2.8, -1.3, y, -44, mastM, { col: false }); block(.14, .14, 2.8, 1.3, y, -44, mastM, { col: false }); }
  for (const y of [18, 37.4]) W.blinkers.push(mesh(new THREE.SphereGeometry(.35, 8, 8), redL, scene, 0, y, -44, false));
  const dish = mesh(new THREE.SphereGeometry(1.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3), whiteM, scene, 1.6, 26, -44); dish.rotation.z = -Math.PI / 2;
  // ---------- containers
  const CONT = [[-14, -12, 0, 2], [-14, -15, 0, 1], [12, -10, 1, 2], [20, 8, 0, 1], [-22, 6, 1, 2], [4, -26, 0, 1], [-6, 14, 0, 1], [28, -14, 1, 1], [-30, -8, 0, 2], [16, 30, 0, 1], [-18, 34, 1, 1], [34, 4, 1, 2], [-40, -48, 0, 2], [40, -48, 0, 1], [-46, 40, 0, 2], [-46, 37, 0, 1]];
  const barG = cyl(.022, .022, 2.4, 6), castG = rbox(.2, .14, .2, .02, 1);
  CONT.forEach(([x, z, r, st], i) => {
    for (let s = 0; s < st; s++) {
      const ry = r ? Math.PI / 2 : 0, g = uvBox(new THREE.BoxGeometry(6.06, 2.59, 2.44), 6.06, 2.59, 2.44, 2.6);
      const c = block(6.06, 2.59, 2.44, x, s * 2.6, z, contM[(i + s) % 5], { ry, geo: g, col: s === 0 });
      const end = new THREE.Group(); end.position.copy(c.position); end.rotation.y = ry; scene.add(end);
      for (const bz of [-.8, -.3, .3, .8]) mesh(barG, steelM, end, 3.05, 0, bz);
      for (const cx of [-3, 3]) for (const cy of [-1.24, 1.24]) for (const cz of [-1.15, 1.15]) mesh(castG, steelM, end, cx, cy, cz, false);
    }
  });
  // ---------- fires
  W.fireLights = Q.fireLights;
  function fire(x, y, z, big = 1) {
    const f = { p: V(x, y, z), big, acc: 0, sacc: 0, light: null };
    if (W.fires.filter(f => f.light).length < Q.fireLights) { f.light = new THREE.PointLight(0xff7a2c, 70 * big, 28, 2); f.light.position.set(x, y + 1, z); scene.add(f.light); }
    W.fires.push(f);
  }
  // ---------- props
  const wheelG = cyl(.34, .34, .24, 18), hubG = cyl(.2, .2, .26, 10);
  const lightF = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.5, 3.6), toneMapped: false }), lightB = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, .2, .1), toneMapped: false });
  function car(x, z, ry, burnt) {
    const body = burnt ? burntM : paint([0x7d2a22, 0xc9c4ba, 0x2c4660, 0x2d2f30, 0x5a6a48][Math.floor(sr() * 5)]);
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
    const b = mesh(carBody(), body, g, 0, 0, 0); mesh(carGlass(), burnt ? MAT.dark : glassM, g, 0, 0, 0);
    for (const a of [-1.35, 1.35]) for (const s of [-.82, .82]) { if (!burnt) { const w = mesh(wheelG, tireM, g, a, .34, s); w.rotation.x = Math.PI / 2; } const h = mesh(hubG, steelM, g, a, burnt ? .2 : .34, s * 1.01); h.rotation.x = Math.PI / 2; }
    if (!burnt) { for (const s of [-.6, .6]) { mesh(rbox(.06, .1, .3, .02, 1), lightF, g, 2.26, .7, s, false); mesh(rbox(.06, .1, .3, .02, 1), lightB, g, -2.25, .72, s, false); } }
    else g.position.y = -.12;
    const sw = Math.abs(Math.sin(ry)) > .7, hw = sw ? .95 : 2.25, hd = sw ? 2.25 : .95; col(x - hw, x + hw, z - hd, z + hd, 0, 1.3, b);
    if (burnt && sr() < .55) fire(x, 1.1, z, 1);
  }
  const sbI = [], sbG = new THREE.SphereGeometry(1, 12, 8);
  function sandbags(x, z, r, len = 2.8, rows = 3) {
    const n = Math.round(len / .55);
    for (let row = 0; row < rows; row++) for (let i = 0; i < n - (row % 2); i++) {
      const u = -len / 2 + .275 + i * .55 + (row % 2) * .275, p = r ? V(x, .14 + row * .26, z + u) : V(x + u, .14 + row * .26, z);
      sbI.push(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), (r ? Math.PI / 2 : 0) + (sr() - .5) * .2), V(.29, .14, .2)));
    }
    const hw = r ? .3 : len / 2, hd = r ? len / 2 : .3; col(x - hw, x + hw, z - hd, z + hd, 0, rows * .26 + .05, null);
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, rows * .26, hd * 2)); proxy.position.set(x, rows * .13, z); proxy.visible = false; proxy.updateMatrixWorld(); scene.add(proxy); solid.push(proxy);
  }
  function crate(x, z, s = 1.1, y = 0, c = true) {
    const m = block(s, s, s, x, y, z, woodM, { col: c, uv: 1.2 });
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) mesh(rbox(.08, s + .02, .08, .015, 1), woodM, scene, x + a * s / 2, y + s / 2, z + b * s / 2);
    return m;
  }
  const drumMs = [std({ color: 0x7a2018, roughness: .5, metalness: .6 }), std({ color: 0x1f3e66, roughness: .5, metalness: .6 }), burntM];
  function drum(x, z, f) { const m = mesh(drumGeo(), drumMs[Math.floor(sr() * 3)], scene, x, 0, z); solid.push(m); col(x - .3, x + .3, z - .3, z + .3, 0, .88, null); if (f) fire(x, .9, z, .6); }
  function pallet(x, z, h = 1) { for (let i = 0; i < h; i++) { for (const dz of [-.45, 0, .45]) block(1.2, .1, .14, x, i * .15, z + dz, woodM, { col: false, uv: 1 }); } col(x - .6, x + .6, z - .5, z + .5, 0, h * .15, null); }
  const torusG = new THREE.TorusGeometry(.3, .12, 10, 20);
  function tires(x, z) { for (let i = 0; i < 3 + (sr() * 3 | 0); i++) { const t = mesh(torusG, tireM, scene, x + (sr() - .5) * .06, .12 + i * .24, z); t.rotation.x = Math.PI / 2; } col(x - .42, x + .42, z - .42, z + .42, 0, 1, null); }
  const coneM = std({ color: 0xe8561c, roughness: .55 });
  function cone(x, z) { mesh(cyl(.02, .17, .5, 12), coneM, scene, x, .27, z); mesh(rbox(.42, .04, .42, .01, 1), coneM, scene, x, .02, z); }
  function jersey(x, z, r) { const m = new THREE.Mesh(jerseyGeo(3), concM); m.position.set(x, 0, z); m.rotation.y = r ? 0 : Math.PI / 2; m.castShadow = m.receiveShadow = true; scene.add(m); solid.push(m); const hw = r ? .32 : 1.5, hd = r ? 1.5 : .32; col(x - hw, x + hw, z - hd, z + hd, 0, .81, null); }
  // fences
  function fenceRun(x0, z0, x1, z1) {
    const len = Math.hypot(x1 - x0, z1 - z0), g = new THREE.PlaneGeometry(len, 2.2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 1.2, uv.getY(i) * 2.2 / 1.2);
    const m = new THREE.Mesh(g, fenceM); m.position.set((x0 + x1) / 2, 1.1, (z0 + z1) / 2); m.rotation.y = -Math.atan2(z1 - z0, x1 - x0); m.castShadow = true; scene.add(m);
    for (let k = 0; k <= len; k += 3) { const t = k / len; mesh(cyl(.04, .04, 2.3, 6), steelM, scene, x0 + (x1 - x0) * t, 1.15, z0 + (z1 - z0) * t); }
    col(Math.min(x0, x1) - .1, Math.max(x0, x1) + .1, Math.min(z0, z1) - .1, Math.max(z0, z1) + .1, 0, 2.2, null);
  }
  fenceRun(-8, -50, -3, -50); fenceRun(3, -50, 8, -50); fenceRun(-8, -50, -8, -38); fenceRun(8, -50, 8, -38);
  fenceRun(-52, 46, -30, 46); fenceRun(30, -24, 30, -6);
  // lamps
  function lamp(x, z, side) {
    mesh(cyl(.07, .1, 7, 8), steelM, scene, x, 3.5, z);
    const arm = mesh(rbox(1.6, .1, .1, .03, 1), steelM, scene, x + side * .75, 6.95, z);
    mesh(rbox(.6, .14, .3, .05, 2), steelM, scene, x + side * 1.5, 6.9, z);
    mesh(rbox(.5, .03, .22, .01, 1), lampL, scene, x + side * 1.5, 6.82, z, false);
    W.lamps.push(V(x + side * 1.5, 6.7, z));
  }
  for (let z = -40; z <= 40; z += 20) { lamp(-6, z, 1); lamp(2, z + 10, -1); }
  for (let x = -40; x <= 40; x += 20) lamp(x, 50, 1);
  // scatter cover
  let tries = 0, placed = 0;
  while (placed < 64 && tries < 1400) {
    tries++; const x = SR(-50, 50), z = SR(-50, 48), t = sr(), r = sr() < .5;
    if (t < .18) { if (!free(x, z, r ? .35 : 1.6, r ? 1.6 : .35)) continue; jersey(x, z, r); if (sr() < .5 && free(x + (r ? 0 : 3.1), z + (r ? 3.1 : 0), .4, .4, .1)) jersey(x + (r ? 0 : 3.1), z + (r ? 3.1 : 0), r); }
    else if (t < .34) { if (!free(x, z, 1.4, 1.4)) continue; crate(x, z); if (sr() < .6) crate(x + 1.2, z, 1.1, 0); if (sr() < .5) crate(x + .5, z, 1, 1.1, false); if (sr() < .5) pallet(x - 1.5, z + .2, 2); }
    else if (t < .54) { if (!free(x, z, r ? 1 : 2.3, r ? 2.3 : 1)) continue; car(x, z, r ? Math.PI / 2 : 0, sr() < .55); }
    else if (t < .7) { if (!free(x, z, r ? .4 : 1.6, r ? 1.6 : .4)) continue; sandbags(x, z, r); }
    else if (t < .82) { if (!free(x, z, .9, .9)) continue; drum(x, z, sr() < .3); if (sr() < .7) drum(x + .65, z + .1, false); if (sr() < .5) drum(x + .3, z + .6, false); }
    else if (t < .92) { if (!free(x, z, .5, .5)) continue; tires(x, z); }
    else { if (!free(x, z, .5, .5, .5)) continue; cone(x, z); cone(x + SR(1, 2), z + SR(-1, 1)); continue; }
    placed++;
  }
  // sandbag nest around mast
  sandbags(-3.5, -38, 1, 3.2); sandbags(3.5, -38, 1, 3.2);
  const sb = new THREE.InstancedMesh(sbG, sandM, sbI.length); sbI.forEach((m, i) => sb.setMatrixAt(i, m)); sb.castShadow = sb.receiveShadow = true; scene.add(sb);
  if (W.fires.length < 4) { fire(8, .2, -4, 1.2); fire(-26, .2, -20, 1); }
  // debris
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), concM, 240);
  for (let i = 0; i < 240; i++) { m4.compose(V(SR(-54, 54), 0, SR(-54, 50)), new THREE.Quaternion().setFromEuler(new THREE.Euler(sr() * 3, sr() * 3, sr() * 3)), V(1, 1, 1).multiplyScalar(SR(.05, .22))); rocks.setMatrixAt(i, m4); }
  rocks.receiveShadow = true; scene.add(rocks);
  // spawn points & lobby spot
  for (const x of [-48, -30, -12, 12, 30, 48]) W.spawns.push(V(x, 0, -52));
  for (const sx of [-51, 51]) for (const z of [-32, -12, 8, 26]) W.spawns.push(V(sx, 0, z));
  W.lobby = V(10, 0, 49);
  progress(.9, 'Licht …'); await tick();
  W.update = (dt, T, cam) => {
    cloudM.uniforms.time.value = T; clouds.position.copy(cam.position);
    wn.offset.x += dt * .006; wn.offset.y += dt * .003;
    const on = Math.sin(T * 3) > 0; for (const b of W.blinkers) b.visible = on;
  };
  W.followSun = (p) => {
    const s = 84 / 1024, x = Math.round(p.x / s) * s, z = Math.round(p.z / s) * s;
    sun.target.position.set(x, 0, z); sun.position.set(x, 0, z).addScaledVector(sunDir, 140); sun.target.updateMatrixWorld();
  };
  return W;
}
