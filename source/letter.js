import { stationery } from './stationery';
import { openFolds } from './fold';

export function unfoldLetter(text, year, simulated = false, anchor = null) {
  const dialog = document.createElement('dialog');
  dialog.className = 'correspondence';
  dialog.setAttribute('aria-label', '岁末来信');
  dialog.innerHTML = `<div class="post-controls">
    <button type="button" class="show-ink">显示全文</button>
    <button type="button" class="close-note" aria-label="收起信纸">收起 <span aria-hidden="true">×</span></button>
  </div>
  <div class="folio"><div class="paper-fibre"></div>
    <div class="post-scroll" tabindex="0" role="region" aria-label="信纸，向下滚动阅读全文">
      <div class="paper-creases" aria-hidden="true"></div>
      <div class="letterhead" aria-hidden="true"></div>
      <div class="ink"></div><div class="letter-end" aria-hidden="true">✧</div>
    </div>
  </div>
  <div class="read-progress" aria-hidden="true"><i></i></div>`;
  const get = (q) => dialog.querySelector(q);
  const ink = get('.ink'),
    sheet = get('.post-scroll'),
    frame = get('.folio'),
    button = get('.show-ink');
  const paragraphs = text
    .trim()
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  paragraphs.forEach((s, i) => {
    const p = document.createElement('p');
    p.className = !i ? 'salutation' : i === paragraphs.length - 1 ? 'sign' : 'prose';
    p.textContent = s;
    ink.appendChild(p);
  });
  document.body.appendChild(dialog);
  dialog.showModal();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let stopFold,
    reveal,
    previousWidth,
    previousHeight,
    foldHeight,
    closed = false;
  const progress = () => {
    const edge = sheet.scrollHeight - sheet.clientHeight;
    sheet.classList.toggle('continued', edge - sheet.scrollTop > 2);
    sheet.classList.toggle('scrolled', sheet.scrollTop > 2);
    get('.read-progress i').style.transform =
      'scaleX(' + (edge > 1 ? Math.min(1, sheet.scrollTop / edge) : 1) + ')';
  };
  function layOut() {
    const w = frame.clientWidth,
      h = frame.clientHeight;
    // Hiding the mobile address bar changes the viewport, not the fold lines.
    if (w !== previousWidth) foldHeight = h;
    previousWidth = w;
    previousHeight = h;
    const tilt = -Math.min(0.039, ((innerWidth - w - 10) / h) * 0.59, ((innerHeight - h - 28) / w) * 0.36);
    frame.style.setProperty('--tilt', tilt + 'rad');
    frame.style.setProperty('--gutter', Math.round(Math.min(w * 0.108, 74)) + 'px');
    frame.style.setProperty('--rule', Math.round(Math.min(39, Math.max(30, w * 0.061))) + 'px');
    frame.style.setProperty('--head', Math.max(78, Math.min(126, Math.round(w * 0.2))) + 'px');
    return { paper: stationery(frame, year, simulated, foldHeight), tilt };
  }
  // Measure line breaks in the sheet's own coordinate system. A projected
  // bounding box in the middle of the fold does not describe a printed line.
  function write() {
    const height = parseFloat(getComputedStyle(ink).lineHeight);
    const lines = Math.round(ink.offsetHeight / height);
    if (!lines || !ink.animate) return finish();
    const frames = [];
    for (let i = 0; i < lines; i++) {
      for (const [t, pos] of [
        [0, i],
        [0.79, i + 1],
      ]) {
        const y = pos * height;
        frames.push({
          offset: (i + t) / lines,
          maskImage: `linear-gradient(to bottom,black ${y - 13}px,transparent ${y}px)`,
        });
      }
    }
    reveal = ink.animate(frames, { duration: lines * 845, fill: 'both', easing: 'linear' });
    reveal.onfinish = finish;
  }
  function flatten() {
    stopFold?.();
    stopFold = null;
    dialog.classList.remove('opening');
  }
  function finish() {
    flatten();
    if (reveal) {
      reveal.onfinish = null;
      reveal.cancel();
      reveal = null;
    }
    button.hidden = true;
  }
  sheet.addEventListener('scroll', progress, { passive: true });
  dialog.addEventListener('wheel', finish, { once: true, passive: true });
  dialog.addEventListener('touchmove', finish, { once: true, passive: true });
  dialog.addEventListener('keydown', (e) => {
    if (['ArrowDown', 'PageDown', 'End', ' '].includes(e.key)) finish();
  });
  get('.close-note').onclick = () => dialog.close();
  button.onclick = () => {
    finish();
    sheet.focus({ preventScroll: true });
  };
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };
  const watcher = new ResizeObserver(() => {
    if (closed) return;
    if (frame.clientWidth !== previousWidth || frame.clientHeight !== previousHeight) {
      finish();
      layOut();
    }
    progress();
  });
  dialog.addEventListener(
    'close',
    () => {
      closed = true;
      watcher.disconnect();
      finish();
      dialog.remove();
    },
    { once: true },
  );
  sheet.focus({ preventScroll: true });
  try {
    const { paper, tilt } = layOut();
    if (reduce || !ink.animate) finish();
    else {
      dialog.classList.add('opening');
      stopFold = openFolds(dialog, frame, paper, tilt, anchor, () => {
        flatten();
        write();
      });
    }
  } catch {
    // Even a browser with canvas disabled must leave the letter accessible.
    dialog.querySelector('.fold-view')?.remove();
    finish();
  }
  watcher.observe(frame);
  progress();
  return dialog;
}
