// Every sound is synthesised with the Web Audio API, so the game ships no audio files: a piston
// engine whose note follows the RPM, wind that rises with airspeed, the stall horn, chimes for
// rings and checkpoints, tyre chirps, gear clunks and the crash.

export function createAudio() {
  let context = null;
  let master = null;
  let engine = null;
  let wind = null;
  let horn = null;
  let muted = false;

  /** A second of white noise to loop or burst from. */
  function noiseBuffer() {
    const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
    return buffer;
  }

  /** Start the audio graph; must be called from a user gesture. */
  function start() {
    if (context) {
      if (context.state === 'suspended') context.resume();
      return;
    }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    context = new AudioContextClass();
    master = context.createGain();
    master.gain.value = 0.55;
    master.connect(context.destination);

    // Engine: two detuned saws and a sub sine through a low-pass, pulsed by a firing-rate LFO.
    const engineGain = context.createGain();
    engineGain.gain.value = 0;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;
    filter.connect(engineGain);
    engineGain.connect(master);
    const saws = [0, 7].map((detune) => {
      const oscillator = context.createOscillator();
      oscillator.type = 'sawtooth';
      oscillator.detune.value = detune;
      oscillator.connect(filter);
      oscillator.start();
      return oscillator;
    });
    const sub = context.createOscillator();
    sub.type = 'sine';
    const subGain = context.createGain();
    subGain.gain.value = 0.6;
    sub.connect(subGain);
    subGain.connect(filter);
    sub.start();
    engine = { gain: engineGain, filter, saws, sub };

    const windSource = context.createBufferSource();
    windSource.buffer = noiseBuffer();
    windSource.loop = true;
    const windFilter = context.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 500;
    windFilter.Q.value = 0.6;
    const windGain = context.createGain();
    windGain.gain.value = 0;
    windSource.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSource.start();
    wind = { gain: windGain, filter: windFilter };

    const hornOscillator = context.createOscillator();
    hornOscillator.type = 'square';
    hornOscillator.frequency.value = 520;
    const hornGain = context.createGain();
    hornGain.gain.value = 0;
    hornOscillator.connect(hornGain);
    hornGain.connect(master);
    hornOscillator.start();
    horn = { gain: hornGain };
  }

  /** A short enveloped tone. */
  function tone(frequency, delay, length, type = 'sine', volume = 0.25) {
    if (!context || muted) return;
    const at = context.currentTime + delay;
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(at);
    oscillator.stop(at + length + 0.05);
  }

  /** A filtered noise burst (tyres, impacts, splashes). */
  function burst(length, frequency, volume, q = 1) {
    if (!context || muted) return;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer();
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + length);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start();
    source.stop(context.currentTime + length);
  }

  return {
    start,
    /** Follow the aircraft: engine note from RPM, wind from airspeed, horn while stalled. */
    update(state, active) {
      if (!context) return;
      const now = context.currentTime;
      const running = active && !state.crashed && state.engineRpm > 200;
      const fire = (state.engineRpm / 60) * 2;
      for (const saw of engine.saws) saw.frequency.setTargetAtTime(Math.max(20, fire), now, 0.08);
      engine.sub.frequency.setTargetAtTime(Math.max(15, fire / 2), now, 0.08);
      engine.filter.frequency.setTargetAtTime(300 + state.throttle * 1400, now, 0.1);
      engine.gain.gain.setTargetAtTime(running && !muted ? 0.08 + state.throttle * 0.12 : 0, now, 0.15);
      const speed = active ? state.airspeed : 0;
      wind.gain.gain.setTargetAtTime(muted ? 0 : Math.min(0.35, (speed / 90) ** 2 * 0.35), now, 0.2);
      wind.filter.frequency.setTargetAtTime(300 + speed * 12, now, 0.2);
      horn.gain.gain.setTargetAtTime(active && state.stalled && !muted ? 0.05 : 0, now, 0.03);
    },
    ring() {
      tone(784, 0, 0.18);
      tone(1175, 0.08, 0.3);
    },
    checkpoint() {
      tone(659, 0, 0.2);
      tone(880, 0.12, 0.2);
      tone(1319, 0.24, 0.45);
    },
    touchdown(sink) {
      burst(0.25 + sink * 0.05, 1800, Math.min(0.5, 0.12 + sink * 0.06), 2);
      if (sink > 2.4) burst(0.3, 120, 0.5, 0.7);
    },
    gear() {
      burst(0.12, 260, 0.25, 3);
      tone(90, 0.05, 0.15, 'triangle', 0.2);
    },
    crash(water) {
      burst(water ? 1.6 : 2.2, water ? 900 : 140, 0.9, 0.5);
      if (!water) tone(55, 0, 1.4, 'sawtooth', 0.4);
    },
    fail() {
      tone(392, 0, 0.3, 'triangle');
      tone(311, 0.25, 0.6, 'triangle');
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
  };
}
