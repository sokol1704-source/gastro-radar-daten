import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

export const PRESETS = {
  niedrig: { dpr: 1, shadow: 1024, soft: false, msaa: 0, fxaa: true, bloom: true, ao: false, fireLights: 1, fireRate: 18, label: 'Niedrig' },
  mittel: { dpr: 1.35, shadow: 2048, soft: true, msaa: 0, fxaa: true, bloom: true, ao: false, fireLights: 3, fireRate: 28, label: 'Mittel' },
  hoch: { dpr: 1.7, shadow: 2048, soft: true, msaa: 4, fxaa: false, bloom: true, ao: false, fireLights: 4, fireRate: 38, label: 'Hoch' },
  ultra: { dpr: 2, shadow: 4096, soft: true, msaa: 4, fxaa: false, bloom: true, ao: true, fireLights: 6, fireRate: 44, label: 'Ultra' }
};
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, vig: { value: .32 }, grain: { value: .035 }, ca: { value: .0022 }, sat: { value: 1.08 }, contrast: { value: 1.08 }, hurt: { value: 0 }, res: { value: new THREE.Vector2(1, 1) }, flash: { value: 0 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float time,vig,grain,ca,sat,contrast,hurt,flash;uniform vec2 res;varying vec2 vUv;
void main(){vec2 uv=vUv,d=uv-.5;float r2=dot(d,d);vec2 o=d*(ca+hurt*.012)*r2*4.;
vec3 c=vec3(texture2D(tDiffuse,uv-o).r,texture2D(tDiffuse,uv).g,texture2D(tDiffuse,uv+o).b);
float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,sat*(1.-hurt*.55));c=(c-.5)*contrast+.5;
c+=(1.-smoothstep(0.,.45,l))*vec3(-.012,.004,.022)+smoothstep(.55,1.,l)*vec3(.025,.008,-.018);
c*=1.-vig*r2*2.2;c=mix(c,vec3(.45,0.,0.),hurt*smoothstep(.08,.5,r2)*.85);c+=flash;
float n=fract(sin(dot(uv*res+fract(time)*91.,vec2(12.9898,78.233)))*43758.5453);c+=(n-.5)*grain;
gl_FragColor=vec4(clamp(c,0.,1.),1.);}`
};
export function createPost(renderer, scene, camera) {
  const P = { q: null };
  P.build = q => {
    P.q = q; if (P.composer) P.composer.dispose?.();
    renderer.setPixelRatio(Math.min(devicePixelRatio, q.dpr * (P.dyn || 1)));
    const w = innerWidth, h = innerHeight, pr = renderer.getPixelRatio();
    const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: q.msaa });
    const c = new EffectComposer(renderer, rt); c.setPixelRatio(pr); c.setSize(w, h);
    c.addPass(new RenderPass(scene, camera));
    if (q.ao) { const ao = new GTAOPass(scene, camera, w, h); ao.blendIntensity = .9; ao.updateGtaoMaterial({ radius: .6, distanceExponent: 1.5, thickness: 1, scale: 1 }); c.addPass(ao); }
    if (q.bloom) { P.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), .45, .5, .95); c.addPass(P.bloom); }
    c.addPass(new OutputPass());
    P.grade = new ShaderPass(GradeShader); c.addPass(P.grade); P.grade.uniforms.res.value.set(w * pr, h * pr);
    if (q.fxaa) { P.fxaa = new ShaderPass(FXAAShader); P.fxaa.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr)); c.addPass(P.fxaa); } else P.fxaa = null;
    P.composer = c;
  };
  P.resize = () => {
    const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, P.q.dpr * (P.dyn || 1))); const pr = renderer.getPixelRatio();
    renderer.setSize(w, h); P.composer.setPixelRatio(pr); P.composer.setSize(w, h);
    P.grade.uniforms.res.value.set(w * pr, h * pr); if (P.fxaa) P.fxaa.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr));
  };
  P.render = (T) => { P.grade.uniforms.time.value = T; P.composer.render(); };
  return P;
}
