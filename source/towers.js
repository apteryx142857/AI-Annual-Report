import * as T from 'three';

// Rendering and ray picking must use the same layout.
export function towerLayout(areas) {
  const streets = Math.max(10, Math.ceil(areas.length / 17));
  return areas.map((area, i) => {
    const row = Math.floor(i / 17);
    const col = row ? (i * 13) % 17 : [8, 10, 6, 12, 4, 2, 14, 3, 5, 7, 9, 11, 13, 0, 1, 15, 16][i];
    const x = (col - 8) * 0.78 + (row % 2) * 0.115;
    const street = (row + 3 + (col % 2) * 2) % streets;
    const z = 0.36 - street * (7.29 / (streets - 1)) + (street === 0 ? 0.23 * Math.sin(i * 2.87) : 0);
    const h = 0.48 + 6.2 * Math.sqrt(area[1] / areas[0][1]);
    const w = [0.66, 0.58, 0.62, 0.53][i % 4];
    return { x, z, h, w };
  });
}

// Intersect solid tower volumes in station space. Choosing the nearest entry
// keeps occluded towers from swallowing clicks on foreground buildings.
export function towerPicker(areas, camera, city) {
  const ray = new T.Raycaster(),
    local = new T.Matrix4(),
    point = new T.Vector3();
  const boxes = towerLayout(areas).map(({ x, z, h, w }) => {
    const r = w / 2 + 0.02;
    return new T.Box3(new T.Vector3(x - r, 0, z - r), new T.Vector3(x + r, h + 0.115, z + r));
  });
  return (x, y) => {
    ray.setFromCamera({ x: x * 2 - 1, y: 1 - y * 2 }, camera);
    ray.ray.applyMatrix4(local.copy(city.matrixWorld).invert());
    let nearest = Infinity,
      hit = -1;
    for (let i = 0; i < boxes.length; i++) {
      if (!ray.ray.intersectBox(boxes[i], point)) continue;
      const distance = point.distanceToSquared(ray.ray.origin);
      if (distance < nearest) {
        nearest = distance;
        hit = i;
      }
    }
    return hit;
  };
}

// Preview and selection are separate. Moving off a tower restores the last
// deliberate choice, including the destination of the conversation link.
export function bindTowers(root, areas, enabled, renderer, select) {
  const tip = document.getElementById('tower-tip');
  let preview = -1,
    press;
  function show(i, x, y) {
    if (i !== preview) {
      preview = i;
      root.classList.toggle('tower-hover', i >= 0);
      root.querySelectorAll('#page .ports button').forEach((el, n) => el.classList.toggle('lit', i === n));
      tip.hidden = i < 0;
      if (i >= 0) {
        const [name, days] = areas[i];
        tip.firstElementChild.textContent = name;
        tip.lastElementChild.textContent = '活跃 ' + days + ' 天';
      }
      renderer()?.render();
    }
    if (i < 0) return;
    const left = Math.max(12, Math.min(x - tip.offsetWidth / 2, innerWidth - tip.offsetWidth - 12));
    const top = y - tip.offsetHeight - 19;
    tip.style.transform =
      'translate(' + Math.round(left) + 'px,' + Math.round(top < 54 ? y + 22 : top) + 'px)';
  }
  function clear() {
    press = null;
    show(-1);
  }
  function row(el) {
    const rect = el.getBoundingClientRect();
    const wide = innerWidth / innerHeight >= 1.08;
    show(+el.dataset.n, wide ? rect.right + 98 : rect.left + rect.width / 2, wide ? rect.bottom : rect.top);
  }
  function hit(e) {
    if (!enabled() || e.target !== root) return -1;
    const x = e.clientX / innerWidth,
      y = e.clientY / innerHeight;
    return renderer()?.towerAt(x, y) ?? -1;
  }
  root.addEventListener('pointermove', (e) => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) clear();
    if (e.pointerType === 'touch' || !enabled() || e.buttons) return;
    const button = e.target.closest('#page .ports button');
    if (button) return row(button);
    show(hit(e), e.clientX, e.clientY);
  });
  root.addEventListener('focusin', (e) => {
    if (!enabled()) return;
    if (e.target.matches('#page .ports button')) row(e.target);
    else clear();
  });
  root.addEventListener('focusout', (e) => {
    if (e.target.matches('#page .ports button') && !press) show(-1);
  });
  root.addEventListener('pointerdown', (e) => {
    if (!enabled()) return;
    if (!e.isPrimary || e.button !== 0) return clear();
    const i = hit(e);
    if (i < 0) return clear();
    press = { i, x: e.clientX, y: e.clientY };
  });
  root.addEventListener('pointerup', (e) => {
    const start = press;
    press = null;
    if (!start || !enabled() || Math.hypot(start.x - e.clientX, start.y - e.clientY) > 10) return;
    select(start.i);
    show(start.i, e.clientX, e.clientY);
  });
  root.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'touch') clear();
  });
  root.addEventListener('pointercancel', clear);
  window.addEventListener('resize', clear);
  window.addEventListener('blur', clear);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') clear();
  });
  document.addEventListener('visibilitychange', clear);
  return {
    clear,
    row,
    get preview() {
      return preview;
    },
  };
}
