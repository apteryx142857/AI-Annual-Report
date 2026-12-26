import { dateText, fmt, pad } from './stats.js';

export const palette = ['#1c3448', '#294f65', '#387988', '#71bcc2', '#f5ca93', '#fc925d'];
const level = (n) => (n < 1 ? 0 : n < 6 ? 1 : n < 20 ? 2 : n < 60 ? 3 : n < 130 ? 4 : 5);

// Dates were already converted to local time during collection. Use UTC only
// for calendar arithmetic, so a viewer's time zone cannot shift the weekday.
const yearStart = (year) => Date.UTC(year, 0, 1);
const firstWeekday = (year) => (new Date(yearStart(year)).getUTCDay() + 6) % 7;
const yearLength = (year) => (yearStart(year + 1) - yearStart(year)) / 86400000;
export const calendarColumns = (year) => Math.ceil((yearLength(year) + firstWeekday(year)) / 7);

function renderGrid(daily, selected, overview, year) {
  const counts = new Map(daily);
  const offset = firstWeekday(year);
  let run = 0,
    streak = 0;
  const cells = Array.from({ length: yearLength(year) }, (_, i) => {
    const d = new Date(Date.UTC(year, 0, i + 1));
    const month = d.getUTCMonth(),
      day = d.getUTCDate();
    const key = pad(month + 1) + pad(day);
    const row = ((i + offset) % 7) + 2,
      col = Math.floor((i + offset) / 7) + 1;
    const n = counts.get(key) || 0;
    run = n ? run + 1 : 0;
    streak = Math.max(streak, run);
    const current = selected < 0 || month === selected;
    const attrs = overview ? '' : ` data-month="${month}"${current ? ' class="is-current"' : ''}`;
    const title =
      day === 1 ? `<span${attrs} style="grid-row:1;grid-column:${col}/span 3">${key.slice(0, 2)}</span>` : '';
    const note = overview
      ? `${dateText(key)} · ${current ? fmt(n) + ' 条' : '筛选范围外'}`
      : `${month + 1}月${day}日 · ${fmt(n)} 条消息`;
    const cell = overview ? ' data-readout="day"' : `${attrs} data-day="${key}"`;
    const fade = overview ? `;opacity:${current ? 1 : 0.32}` : '';
    return `${title}<i${cell} data-note="${note}" style="grid-row:${row};grid-column:${col};background:${palette[level(n)]}${fade}"></i>`;
  }).join('');
  return { cells, streak };
}

// The story keeps the entire year's data visible and highlights a zero-based month.
export function rhythmGrid(daily, month, year) {
  return renderGrid(daily, month, false, year).cells;
}

// The explorer has already filtered its counts. An empty select means all months.
export function overviewGrid(daily, month, year) {
  return renderGrid(daily, Number(month) - 1, true, year);
}
