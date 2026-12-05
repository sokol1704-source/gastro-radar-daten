import { R } from './util.js';
let AC = null, MST, REV, NB;
export const AU = { vol: .8 };
export function audioInit() {
  if (AC) { AC.resume?.(); return; }
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  MST = AC.createGain(); MST.gain.value = AU.vol; MST.connect(AC.destination);
  NB = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate); const d = NB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const ir = AC.createBuffer(2, AC.sampleRate * 2.2 | 0, AC.sampleRate);
  for (let c = 0; c < 2; c++) { const x = ir.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / x.length, 3.4); }
  REV = AC.createConvolver(); REV.buffer = ir; const rg = AC.createGain(); rg.gain.value = .45; REV.connect(rg); rg.connect(MST);
  const w = AC.createBufferSource(); w.buffer = NB; w.loop = true; const wf = AC.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 300; wf.Q.value = .5;
  const wg = AC.createGain(); wg.gain.value = .05; w.connect(wf); wf.connect(wg); wg.connect(MST); w.start();
  const sea = AC.createBufferSource(); sea.buffer = NB; sea.loop = true; sea.playbackRate.value = .5; const sf = AC.createBiquadFilter(); sf.type = 'lowpass'; sf.frequency.value = 500;
  const sg = AC.createGain(); sg.gain.value = .035; sea.connect(sf); sf.connect(sg); sg.connect(MST); sea.start();
}
export function setVolume(v) { AU.vol = v; if (MST) MST.gain.value = v; }
function noise({ vol = 1, lp = 5000, hp = 0, dur = .25, thump = 120, tv = .8, rev = .5, delay = 0, rate = 1 }) {
  if (!AC) return; const t = AC.currentTime + delay;
  const n = AC.createBufferSource(); n.buffer = NB; n.playbackRate.value = rate * R(.88, 1.1);
  const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(lp, t); f.frequency.exponentialRampToValueAtTime(Math.max(120, lp * .12), t + dur);
  let last = f; if (hp) { const h = AC.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = hp; f.connect(h); last = h; }
  const g = AC.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .003); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  n.connect(f); last.connect(g); g.connect(MST); if (rev) { const s = AC.createGain(); s.gain.value = rev; g.connect(s); s.connect(REV); }
  n.start(t, R(0, 1.4)); n.stop(t + dur + .05);
  if (thump) { const o = AC.createOscillator(); o.frequency.setValueAtTime(thump, t); o.frequency.exponentialRampToValueAtTime(30, t + dur * .6); const og = AC.createGain(); og.gain.setValueAtTime(tv * vol, t); og.gain.exponentialRampToValueAtTime(.001, t + dur * .7); o.connect(og); og.connect(MST); o.start(t); o.stop(t + dur); }
}
function tone(f, dur, vol = .12, type = 'sine', delay = 0, f2) {
  if (!AC) return; const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g); g.connect(MST); o.start(t); o.stop(t + dur + .02);
}
export const SND = {
  ar: () => { noise({ vol: .55, lp: 8000, dur: .2, thump: 160, tv: 1, rev: .6 }); noise({ vol: .25, lp: 9000, hp: 2500, dur: .05, thump: 0, rev: 0 }); },
  smg: () => { noise({ vol: .4, lp: 3500, dur: .14, thump: 120, tv: .7, rev: .35 }); noise({ vol: .18, lp: 7000, hp: 3000, dur: .04, thump: 0, rev: 0 }); },
  eshot: v => noise({ vol: .45 * v, lp: 2400, dur: .32, thump: 90, tv: .5, rev: .95 }),
  boom: () => { noise({ vol: 1, lp: 1600, dur: 1.9, thump: 60, tv: 1.4, rev: 1 }); noise({ vol: .5, lp: 6000, dur: .3, thump: 0, rev: .5 }); },
  hit: () => tone(2100, .035, .06, 'square'), head: () => { tone(2400, .04, .07, 'square'); tone(3200, .05, .05, 'square', .03); },
  kill: () => { tone(880, .06, .1); tone(1320, .12, .1, 'sine', .06); },
  click: (d = 0) => noise({ vol: .32, lp: 5000, hp: 800, dur: .05, thump: 0, rev: .1, delay: d }),
  magOut: (d = 0) => { noise({ vol: .3, lp: 3000, dur: .08, thump: 0, rev: .05, delay: d }); },
  radio: () => { tone(1250, .06, .05); tone(1650, .07, .05, 'sine', .08); noise({ vol: .05, lp: 4000, hp: 1500, dur: .12, thump: 0, rev: 0 }); },
  pain: () => noise({ vol: .3, lp: 500, dur: .2, thump: 55, tv: .6, rev: 0 }),
  pick: () => { tone(660, .08, .1); tone(990, .12, .1, 'sine', .08); },
  step: () => noise({ vol: .05, lp: 900, dur: .07, thump: 0, rev: 0, rate: .6 }),
  ui: () => tone(900, .05, .06, 'triangle'),
  level: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, .18, .08, 'triangle', i * .09)); },
  whiz: () => tone(R(1800, 2600), .12, .03, 'sine', 0, R(500, 800)),
};
