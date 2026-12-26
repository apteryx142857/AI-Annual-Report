import score from './art/orbit.mp3';
import thrust from './art/thrust.mp3';

// Crossfade the last seconds into the opening of the same recording. The
// first play retains its intro. Subsequent cycles pick up after that overlap.
function loopPoint(buffer) {
  const overlap = Math.min(Math.round(1.8 * buffer.sampleRate), Math.floor(buffer.length / 5));
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const pcm = buffer.getChannelData(ch);
    for (let i = 0; i < overlap; i++) {
      const end = pcm.length - overlap + i;
      const a = (Math.PI * i) / (2 * (overlap - 1));
      pcm[end] = pcm[end] * Math.cos(a) + pcm[i] * Math.sin(a);
    }
  }
  return overlap / buffer.sampleRate;
}

export function soundtrack(musicButton, engineButton) {
  let ctx,
    onCover = true;
  let foreground = !document.hidden && document.hasFocus();

  function channel(button, label, src, music) {
    let enabled = false,
      revision = 0,
      loaded,
      offset = 0;
    let voice;

    function show(error = false) {
      button.setAttribute('aria-pressed', String(enabled));
      button.title = error ? label + '暂时无法播放，点击重试' : (enabled ? '关闭' : '打开') + label;
      button.querySelector('b').textContent = error ? '!' : enabled ? '开' : '关';
    }
    function decode() {
      const binary = atob(src.slice(src.indexOf(',') + 1));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
      return ctx.decodeAudioData(bytes.buffer).then((buffer) => ({
        buffer,
        start: music ? loopPoint(buffer) : 0,
      }));
    }
    function release() {
      if (voice) {
        voice.source.disconnect();
        voice.volume.disconnect();
        voice = null;
      }
      if (!music) button.hidden = !onCover;
    }
    function stop() {
      // Invalidate pending decodes and disconnect immediately, including on blur.
      revision++;
      if (voice) {
        const { source, epoch } = voice;
        if (music) {
          const end = source.buffer.duration;
          offset = ctx.currentTime - epoch;
          if (offset >= end) offset = source.loopStart + ((offset - end) % (end - source.loopStart));
        }
        source.onended = null;
        source.stop();
      }
      release();
    }
    function startVoice({ buffer, start }) {
      const now = ctx.currentTime;
      const source = ctx.createBufferSource(),
        volume = ctx.createGain();
      voice = { source, volume, epoch: now - offset };
      source.buffer = buffer;
      source.connect(volume).connect(ctx.destination);
      source.onended = release;
      if (music) {
        source.loop = true;
        source.loopStart = start;
        source.loopEnd = buffer.duration;
        volume.gain.setValueAtTime(0, now);
        volume.gain.linearRampToValueAtTime(0.52, now + 0.48);
      } else {
        volume.gain.value = 0.62;
      }
      source.start(now, offset);
    }
    async function play() {
      if (voice) return;
      if (!enabled || !foreground) return release();
      const ticket = ++revision;
      try {
        ctx ??= new AudioContext();
        const ready = ctx.resume();
        loaded ??= decode();
        const [clip] = await Promise.all([loaded, ready]);
        if (enabled && foreground && ticket === revision) startVoice(clip);
      } catch {
        if (ticket !== revision) return;
        loaded = null;
        enabled = false;
        stop();
        show(true);
      }
    }
    button.onclick = () => {
      enabled = !enabled;
      show();
      if (!enabled) stop();
      else if (music) play();
    };
    show();
    return { play, stop };
  }
  const music = channel(musicButton, '背景音乐', score, true);
  const engine = channel(engineButton, '开场点火音效', thrust, false);
  function focus(active) {
    if (active === foreground) return;
    foreground = active;
    if (!active) {
      music.stop();
      engine.stop();
    } else music.play();
  }
  const sync = () => focus(!document.hidden && document.hasFocus());
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('focus', sync);
  window.addEventListener('pageshow', sync);
  window.addEventListener('blur', () => focus(false));
  window.addEventListener('pagehide', () => focus(false));
  // One short ignition when leaving the cover. No switch preview or chapter cues.
  return (from, to) => {
    onCover = to === 0;
    if (from === to && onCover) return;
    if (from === 0 && to === 1) engine.play();
    else engine.stop();
  };
}
