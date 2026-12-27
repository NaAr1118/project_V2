// 효과음: 소리 파일 없이 Web Audio 로 만듭니다. 브라우저는 화면을 누른 뒤에만 소리를 허용합니다.

let audio = null; // { ac, out, noise }

export function unlockSound() {
  const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!AC) return;
  try {
    if (!audio) {
      const ac = new AC({ latencyHint: 'interactive' });
      const out = ac.createGain();
      out.gain.value = 0.32;
      const limit = ac.createDynamicsCompressor();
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

function fade(at, ms, vol) {
  const g = audio.ac.createGain();
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + ms / 1000);
  g.connect(audio.out);
  return g;
}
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

const PITCH = { leg: 294, arm: 370, body: 440, head: 659 };
const SOUNDS = {
  rush: () => hiss('bandpass', 400, 1800, 320, 0.4),
  /** 고리가 나타남: 부위마다 높이가 다름 */
  ring: (part) => tone('triangle', PITCH[part], PITCH[part], 110, 0.22),
  shot: () => { hiss('bandpass', 2600, 420, 150, 0.9); tone('square', 210, 60, 80, 0.25); },
  hit: (damage) => { tone('sine', 170, 45, 130 + damage * 9, 0.5 + damage * 0.025); hiss('lowpass', 2000, 250, 100 + damage * 8, 0.5 + damage * 0.02); if (damage >= 14) for (const f of [640, 1013, 1571]) tone('triangle', f, f * 0.97, 300, 0.014 * damage); },
  miss: () => hiss('bandpass', 1500, 500, 200, 0.3),
  hurt: () => { tone('sine', 120, 40, 260, 0.9); hiss('lowpass', 1500, 120, 260, 0.8); },
  fall: () => { tone('sine', 110, 28, 520, 1); hiss('lowpass', 2200, 80, 620, 1); [900, 700, 520, 380].forEach((f, i) => tone('triangle', f, f * 0.9, 90, 0.18, 80 + i * 75)); },
  win: () => [392, 523, 659, 784].forEach((f, i) => tone('triangle', f, f, i === 3 ? 700 : 170, 0.3, 500 + i * 130)),
  lose: () => [392, 330, 262].forEach((f, i) => tone('triangle', f, f * 0.98, i === 2 ? 800 : 260, 0.3, 500 + i * 220)),
};

export function playSound(name, arg) {
  if (audio?.ac.state === 'running') SOUNDS[name]?.(arg);
}
