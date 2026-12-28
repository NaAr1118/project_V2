// 효과음: 소리 파일 없이 Web Audio 로 그때그때 만들어 냅니다.
// 브라우저는 화면을 한 번 누른 뒤에만 소리를 허용하므로, 입력이 있을 때마다 unlockSound 를 부릅니다.

let audio = null; // { ac, out, noise }
let soundOn = true;

export function setSound(on) { soundOn = on; }

export function unlockSound() {
  const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!soundOn || !AC) return;
  try {
    if (!audio) {
      const ac = new AC();
      const out = ac.createGain();
      out.gain.value = 0.32;
      const limit = ac.createDynamicsCompressor(); // 여러 소리가 겹쳐도 찢어지지 않게
      out.connect(limit);
      limit.connect(ac.destination);
      const noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      audio = { ac, out, noise };
    }
    if (audio.ac.state !== 'running') audio.ac.resume()?.catch?.(() => {});
  } catch { audio = null; }
}

/** 크기가 vol 에서 0 으로 줄어드는 통로 */
function fade(at, ms, vol) {
  const g = audio.ac.createGain();
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + ms / 1000);
  g.connect(audio.out);
  return g;
}
/** 음: from → to Hz 로 미끄러짐 */
function tone(type, from, to, ms, vol, delay = 0) {
  const at = audio.ac.currentTime + delay / 1000;
  const o = audio.ac.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, at);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + ms / 1000);
  o.connect(fade(at, ms, vol));
  o.start(at);
  o.stop(at + ms / 1000);
}
/** 바람·폭발 소리: 잡음을 from → to Hz 로 거른 것 */
function hiss(filter, from, to, ms, vol, delay = 0) {
  const at = audio.ac.currentTime + delay / 1000;
  const src = audio.ac.createBufferSource();
  src.buffer = audio.noise;
  const f = audio.ac.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + ms / 1000);
  src.connect(f);
  f.connect(fade(at, ms, vol));
  src.start(at, Math.random() * 0.4);
  src.stop(at + ms / 1000);
}

const SOUNDS = {
  clock: () => tone('square', 1100, 700, 28, 0.07),
  tick: () => { tone('square', 1500, 900, 35, 0.12); tone('square', 900, 600, 40, 0.1, 70); },
  step: () => { tone('triangle', 190, 90, 70, 0.35); hiss('lowpass', 700, 200, 60, 0.2); },
  leap: () => hiss('bandpass', 400, 1800, 260, 0.35),
  shell: () => { hiss('lowpass', 3200, 200, 260, 0.9); tone('sine', 150, 45, 200, 0.8); },
  spark: () => { tone('sawtooth', 500, 1700, 150, 0.12); hiss('highpass', 2500, 5000, 170, 0.2); },
  bolt: () => { tone('sawtooth', 1800, 220, 170, 0.2); hiss('highpass', 4000, 1500, 150, 0.3); },
  shot: () => { hiss('bandpass', 2600, 500, 130, 0.8); },
  swing: () => hiss('bandpass', 500, 1500, 150, 0.4),
  lob: () => tone('triangle', 320, 620, 170, 0.25),
  hit: (p) => { tone('sine', 170, 48, 130 + p * 10, 0.55 + p * 0.04); hiss('lowpass', 1800, 250, 90 + p * 8, 0.45 + p * 0.03); },
  boom: () => { tone('sine', 120, 30, 420, 1); hiss('lowpass', 2200, 90, 480, 1); },
  clang: () => { for (const [f, v] of [[640, 0.25], [1013, 0.18], [1571, 0.12]]) tone('triangle', f, f * 0.97, 320, v); hiss('highpass', 3000, 2000, 60, 0.3); },
  miss: () => hiss('bandpass', 1500, 500, 170, 0.22),
  heal: () => [523, 659, 784].forEach((f, i) => tone('sine', f, f, 200, 0.22, i * 65)),
  charge: () => { hiss('bandpass', 500, 3500, 320, 0.3); tone('sawtooth', 110, 330, 320, 0.12); },
  whistle: () => { for (const f of [740, 932]) tone('triangle', f, f * 1.04, 520, 0.2); hiss('highpass', 2500, 4500, 520, 0.22); },
  note: () => tone('sine', 700, 900, 110, 0.18),
  fall: () => { hiss('lowpass', 1500, 100, 480, 0.6); [900, 700, 520, 380].forEach((f, i) => tone('triangle', f, f * 0.9, 90, 0.16, 60 + i * 70)); },
  win: () => [392, 523, 659, 784].forEach((f, i) => tone('triangle', f, f, i === 3 ? 700 : 170, 0.3, i * 130)),
  lose: () => [392, 330, 262].forEach((f, i) => tone('triangle', f, f * 0.98, i === 2 ? 800 : 260, 0.3, i * 220)),
};

/** power: 피해량처럼 세기를 정하는 값 */
export function playSound(name, power = 0) {
  if (!soundOn || audio?.ac.state !== 'running') return;
  SOUNDS[name]?.(Math.min(12, power));
}
