const AudioEngine = (() => {
  let audioCtx: AudioContext | null = null;
  let masterVolume = 1.0;
  let musicInterval: ReturnType<typeof setInterval> | undefined;

  function playTone(freq: number, type: OscillatorType, duration: number, vol = 0.1) {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);

    gain.gain.setValueAtTime(vol * masterVolume, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  }

  function melody(notes: number[], type: OscillatorType, duration: number, volume: number, period: number) {
    if (!audioCtx || musicInterval !== undefined) return;
    let step = 0;
    musicInterval = setInterval(() => {
      if (masterVolume > 0) playTone(notes[step % notes.length]!, type, duration, volume);
      step++;
    }, period);
  }

  return {
    async init() {
      const Context = window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      audioCtx ??= new Context();
      if (audioCtx.state === "suspended") await audioCtx.resume();
      playTone(200, "sine", 0.01, 0);
      return audioCtx.state === "running";
    },
    setVolume: (val: number) => {
      masterVolume = Math.max(0, Math.min(1, val));
    },
    playBeep: () => {
      playTone(600, 'sine', 0.1, 0.1);
    },
    playGo: () => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(150, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(10, audioCtx.currentTime + 0.4);
      gain.gain.setValueAtTime(0.4 * masterVolume, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.4);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.4);
    },
    playError: () => {
      playTone(150, 'sawtooth', 0.2, 0.1);
    },
    playGunshot: () => {
      if (!audioCtx) return;
      const bufferSize = audioCtx.sampleRate * 0.5;
      const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const noise = audioCtx.createBufferSource();
      noise.buffer = buffer;

      const filter = audioCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1000, audioCtx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(100, audioCtx.currentTime + 0.5);

      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(1 * masterVolume, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.5);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(audioCtx.destination);

      noise.start();
    },
    playPowerUp: () => {
      playTone(400, 'sine', 0.1, 0.1);
      setTimeout(() => playTone(600, 'sine', 0.1, 0.1), 100);
      setTimeout(() => playTone(800, 'sine', 0.2, 0.1), 200);
    },
    playTrip: () => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(300, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(50, audioCtx.currentTime + 0.3);
      gain.gain.setValueAtTime(0.2 * masterVolume, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.3);
    },
    playMusic: () => melody([261.63, 329.63, 392, 523.25, 392, 329.63], "square", 0.1, 0.02, 200),
    playLobbyMusic: () => melody([220, 277.18, 329.63, 277.18], "sine", 0.3, 0.015, 400),
    playResultsMusic: () => melody(
      [523.25, 659.25, 783.99, 1046.50, 1046.50, 1046.50], "triangle", 0.15, 0.025, 150,
    ),
    stopMusic: () => {
      clearInterval(musicInterval);
      musicInterval = undefined;
    },
    playCountdownTick: () => {
      playTone(440, 'square', 0.1, 0.05);
    },
    playCountdownGo: () => {
      playTone(880, 'square', 0.4, 0.05);
    },
    playTypeSound: () => {
      playTone(600, 'sine', 0.02, 0.01);
    },
    playFinishSound: () => {
      playTone(523.25, 'square', 0.1, 0.05);
      setTimeout(() => playTone(659.25, 'square', 0.1, 0.05), 100);
      setTimeout(() => playTone(783.99, 'square', 0.1, 0.05), 200);
      setTimeout(() => playTone(1046.50, 'square', 0.4, 0.05), 300);
    }
  };
})();

export default AudioEngine;
