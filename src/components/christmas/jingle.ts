/**
 * Cascabeles sintetizados con Web Audio (no hace falta ningún archivo):
 * el arranque de "Jingle Bells" con un timbre de campanita.
 */

type TWindowWithAudio = Window & { webkitAudioContext?: typeof AudioContext };

let ctx: AudioContext | null = null;

function audio() {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || (window as TWindowWithAudio).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  return ctx;
}

function bell(ac: AudioContext, freq: number, at: number, length = 0.5) {
  const master = ac.createGain();
  master.gain.setValueAtTime(0.0001, at);
  master.gain.exponentialRampToValueAtTime(0.22, at + 0.01);
  master.gain.exponentialRampToValueAtTime(0.0001, at + length);
  master.connect(ac.destination);

  // Parciales inarmónicos: suena a campanita y no a "beep".
  [1, 2.76, 5.4].forEach((mult, i) => {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = "sine";
    osc.frequency.value = freq * mult;
    g.gain.value = [1, 0.35, 0.15][i];
    osc.connect(g).connect(master);
    osc.start(at);
    osc.stop(at + length + 0.05);
  });
}

// E E E · E E E · E G C D E
const E = 659.25;
const G = 783.99;
const C = 523.25;
const D = 587.33;
const MELODY: [number, number][] = [
  [E, 0.18], [E, 0.18], [E, 0.36],
  [E, 0.18], [E, 0.18], [E, 0.36],
  [E, 0.18], [G, 0.18], [C, 0.27], [D, 0.09], [E, 0.6],
];

export function playJingle() {
  const ac = audio();
  if (!ac) return;
  void ac.resume();
  let t = ac.currentTime + 0.05;
  for (const [freq, dur] of MELODY) {
    bell(ac, freq, t, Math.max(0.35, dur * 2));
    t += dur;
  }
}
