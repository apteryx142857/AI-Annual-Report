import { esc, fmt } from './stats';

const icon = (path, size = 18) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" width="${size}" height="${size}"><path d="${path}"/></svg>`;
const stack = icon('M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5');
const screen = icon('M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM12 17v4m-5 0h10');
const check = icon('M4 12l5 5L20 6', 16);
const chevron = icon('M5 9l7 7 7-7', 16);

export function devicePicker(logs, source) {
  if (logs.length <= 4) {
    const buttons = logs.map(
      ([name], i) =>
        `<button data-fn="source" data-n="${i}" aria-pressed="${source === i}" title="${esc(name)}"><span>${esc(name)}</span></button>`,
    );
    return `<div class="months sourceSwitch" role="group" aria-label="设备日志">${buttons.join('')}</div>`;
  }
  // Keep the original indices for the satellites. Only the menu puts the combined view first.
  const all = logs.length - 1;
  const label = (i) => `${i === all ? stack : screen}<span class="device-name">${esc(logs[i][0])}</span>`;
  const options = [all, ...logs.slice(0, all).keys()].map((i) => {
    const count = logs[i][2].reduce((a, b) => a + b, 0);
    return `<button role="menuitemradio" tabindex="-1" aria-checked="${source === i}"
      data-fn="source" data-n="${i}" title="${esc(logs[i][0])}">
      ${label(i)}<span class="device-count">${fmt(count)} 条消息</span>
      <span class="device-check">${source === i ? check : ''}</span></button>`;
  });
  return `<div class="device-picker">
    <button class="device-trigger" data-fn="devices" aria-haspopup="menu" aria-controls="device-options"
      aria-expanded="false" aria-label="选择设备，当前为${esc(logs[source][0])}">
      ${label(source)}${source === all ? `<span class="device-count">${all} 台设备</span>` : ''}${chevron}
    </button>
    <div id="device-options" class="device-menu" role="menu" aria-label="选择设备" hidden>${options.join('')}</div>
  </div>`;
}

export function bindDevicePicker(page) {
  function close() {
    const trigger = page.querySelector('.device-trigger[aria-expanded="true"]');
    if (!trigger) return;
    trigger.setAttribute('aria-expanded', 'false');
    trigger.nextElementSibling.hidden = true;
    return trigger;
  }
  function dismiss(event) {
    if (!event.target.closest('.device-picker')) close();
  }
  document.addEventListener('pointerdown', dismiss);
  document.addEventListener('focusin', dismiss);
  window.addEventListener('resize', close);
  page.addEventListener('keydown', (event) => {
    const picker = event.target.closest('.device-picker');
    if (!picker || event.altKey || event.metaKey || event.ctrlKey) return;
    const menu = picker.querySelector('.device-menu');
    const { key } = event;
    if (menu.hidden) {
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        event.preventDefault();
        picker.querySelector('.device-trigger').click();
      }
      return;
    }
    if (key === 'Tab' || key === 'Escape') {
      if (key === 'Escape') event.preventDefault();
      close().focus({ preventScroll: true });
      return;
    }
    const items = [...menu.children];
    const i = items.indexOf(event.target);
    const next = {
      ArrowDown: (i + 1) % items.length,
      ArrowUp: (i + items.length - 1) % items.length,
      ArrowLeft: i,
      ArrowRight: i,
      Home: 0,
      End: items.length - 1,
      PageUp: 0,
      PageDown: items.length - 1,
    }[key];
    if (!Number.isInteger(next)) return;
    event.preventDefault();
    items[next].focus();
  });
  return function toggle(trigger) {
    if (close()) return;
    const menu = trigger.nextElementSibling;
    trigger.setAttribute('aria-expanded', 'true');
    // Leave the footer accessible even on a short landscape screen.
    const room =
      document.querySelector('#voyage footer').getBoundingClientRect().top -
      trigger.getBoundingClientRect().bottom;
    menu.style.maxHeight = Math.max(90, room - 18) + 'px';
    menu.hidden = false;
    const checked = menu.querySelector('[aria-checked="true"]');
    checked.focus({ preventScroll: true });
    checked.scrollIntoView({ block: 'nearest' });
  };
}
