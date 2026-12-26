// The letter stays as real, selectable text. Reveal the lines the browser
// actually laid out, including when text wraps on a narrow display.
export function unfoldLetter(text, year, simulated = false) {
  const dialog = document.createElement('dialog');
  dialog.className = 'correspondence';
  dialog.setAttribute('aria-label', '岁末来信');
  dialog.innerHTML = `<div class="post-controls">
    <button type="button" class="show-ink">显示全文</button>
    <button type="button" class="close-note" aria-label="收起信纸">收起 <span aria-hidden="true">×</span></button>
  </div>
  <div class="folio"><div class="post-scroll" tabindex="0" role="region" aria-label="信纸，向下滚动阅读全文">
    <div class="stationery">
      <div class="letterhead" aria-hidden="true"><span>✧　年度飞行日志　 /　 ${year}${simulated ? '　·　模拟数据' : ''}</span>
        <svg viewBox="0 0 156 76" fill="none" stroke="currentColor" stroke-width="1.2">
         <g transform="translate(116 38) rotate(-14)">
           <circle r="35"/><circle r="31.5" stroke-dasharray="1 2"/><circle r="27.5"/>
           <ellipse rx="21" ry="6.2" transform="rotate(-12)"/>
           <path d="M-13 0a13 13 0 1 0 26 0M-13 0a13 13 0 0 1 26 0M0-24v6M0 18v6M-24 0h5M19 0h5"/>
           <path fill="currentColor" stroke="none" d="M0-11Q1-1 9 0Q1 1 0 11Q-1 1-9 0Q-1-1 0-11Z"/>
         </g>
         <path d="M2 35q11-6 22 0t22 0t22 0t21 0 M2 40q11-6 22 0t22 0t22 0t21 0 M2 45q11-6 22 0t22 0t22 0t21 0 M2 50q11-6 22 0t22 0t22 0t21 0"/>
       </svg>
      </div>
      <div class="ink"></div><div class="letter-end" aria-hidden="true">✦</div>
    </div>
  </div><div class="fold fold-top"></div><div class="fold fold-bottom"></div></div>
  <div class="read-progress" aria-hidden="true"><i></i></div>`;
  const get = (q) => dialog.querySelector(q);
  const ink = get('.ink'), sheet = get('.post-scroll'), button = get('.show-ink');
  const paragraphs = text.trim().split(/\n+/).map((s) => s.trim()).filter(Boolean);
  paragraphs.forEach((s, i) => {
    const p = document.createElement('p');
    p.className = !i ? 'salutation' : i === paragraphs.length - 1 ? 'sign' : 'prose';
    p.textContent = s;
    ink.appendChild(p);
  });
  document.body.appendChild(dialog);
  dialog.showModal();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let stopped = false, timer = 0, animation, previousWidth = sheet.clientWidth;
  const progress = () => {
    const edge = sheet.scrollHeight - sheet.clientHeight;
    get('.read-progress i').style.transform = 'scaleX(' + (edge > 1 ? Math.min(1, sheet.scrollTop / edge) : 1) + ')';
  };
  function finish() {
    stopped = true;
    clearTimeout(timer);
    animation?.cancel();
    ink.style.clipPath = '';
    button.hidden = true;
  }
  function write() {
    if (stopped) return;
    const origin = ink.getBoundingClientRect().top;
    const cuts = [0];
    for (const p of ink.children) {
      const range = document.createRange();
      range.selectNodeContents(p);
      const lineHeight = parseFloat(getComputedStyle(p).lineHeight);
      for (const rect of range.getClientRects()) {
        const boundary = Math.round(rect.bottom - origin + (lineHeight - rect.height) * .46);
        if (boundary > cuts.at(-1) + 5) cuts.push(boundary);
      }
    }
    const step = 880;
    const frames = [];
    const point = (i, t) => ({
      offset: t / (cuts.length - 1),
      clipPath: 'inset(0 0 calc(100% - ' + cuts[i] + 'px) 0)',
    });
    for (let i = 1; i < cuts.length; i++) {
      frames.push(point(i-1, i-1), point(i, i-.38));
    }
    if (!frames.length) return finish();
    animation = ink.animate(frames, { duration: (cuts.length-1)*step, fill:'both', delay: 790 });
    animation.onfinish = finish;
  }
  sheet.addEventListener('scroll', progress, { passive:true });
  // Scrolling is a request to read at one's own speed.
  sheet.addEventListener('wheel', finish, {once:true, passive:true});
  sheet.addEventListener('touchmove', finish, {once:true, passive:true});
  sheet.addEventListener('keydown', e => {
    if (['ArrowDown', 'PageDown', 'End', ' '].includes(e.key)) finish();
  });
  get('.close-note').onclick = () => dialog.close();
  button.onclick = () => { finish(); sheet.focus({preventScroll:true}); };
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  const watcher = new ResizeObserver(() => {
    if (sheet.clientWidth !== previousWidth) finish();
    previousWidth = sheet.clientWidth;
    progress();
  });
  watcher.observe(sheet);
  dialog.addEventListener('close', () => {
    finish();
    watcher.disconnect();
    dialog.remove();
  }, {once:true});
  sheet.focus({preventScroll:true});
  if (reduce || !ink.animate) finish();
  else {
    ink.style.clipPath = 'inset(0 0 100% 0)';
    timer = setTimeout(write, 20);
  }
  progress();
  return dialog;
}
