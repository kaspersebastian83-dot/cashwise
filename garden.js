// The pictures under the black and the gold card: a tree for what is invested, glass jars for savings goals.
// The tree's wood is the money paid in, its leaves the possible growth. Both are drawings of a size, not a
// scale to read amounts from: the page writes the amounts next to them.

// How far the tree has grown, 0 to 1, for what was paid in so far. The first payments have to show, and
// twenty years of them must still fit, so it follows the order of magnitude. It does not depend on the plan:
// a new monthly amount never makes the tree shrink.
const SHOOT = .1, FULL = 30000000;
export const woodOf = paid => SHOOT + (1 - SHOOT) * Math.min(1, Math.log1p(Math.max(0, paid) / 10000) / Math.log1p(FULL / 10000));
// The share of the leaves that is out: all of them once the growth is a little more than what was paid in
export const leavesOf = (paid, growth) => paid > 0 && growth > 0 ? Math.min(1, growth / paid / 1.2) ** .8 : 0;
// How many of `most` coins lie in a jar: none only when it is empty, all only when the goal is reached
export const coinsOf = (level, most = COINS.length) => level <= 0 ? 0 : level >= 1 ? most : Math.max(1, Math.min(most - 1, Math.round(level * most)));

// The same random numbers on every device and every day, so it is always the same tree
const dice = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const clamp = v => Math.max(0, Math.min(1, v)), ease = v => v * v * (3 - 2 * v), calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

// ---- the tree
export const WIDE = 360, HIGH = 312, SOIL = 244;
const MID = WIDE / 2, DEEP = 7;
// A branch is {turn, long, bend, born, kids, spots}: it starts to grow when the tree has reached `born`
function branch(r, deep, side) {
  const b = { deep, turn: deep ? side * (.3 + r() * .34) : 0, long: (deep ? 50 : 56) * .83 ** deep * (.82 + r() * .36), bend: (r() - .5) * .3, born: deep * .105 + (deep ? r() * .07 : 0), kids: [], spots: [] };
  if (deep < DEEP) {
    b.kids.push(branch(r, deep + 1, -1), branch(r, deep + 1, 1));
    if (deep && deep < 4 && r() < .45) { const k = branch(r, deep + 2, r() < .5 ? -1 : 1); k.turn *= 1.7; k.from = .55; b.kids.push(k); }
  }
  if (deep > 3) for (let i = deep > 5 ? 4 : 3; i--;) b.spots.push({ along: .25 + r() * .75, turn: (r() - .5) * 2.6, size: 11 + r() * 8, out: r(), tone: r() * 3 | 0 });
  return b;
}
const LEAF = [['#eef3ea', '#9fb5a2', '#5c7864'], ['#dfe9dd', '#86a18c', '#45614e'], ['#c9d6c9', '#6d8a75', '#34493c']];
// A leaf drawn once per tone and then only stamped
const stamp = ([pale, main, dark]) => {
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 96; c.height = 48; x.scale(4, 4);
  const g = x.createLinearGradient(0, 1, 5, 11); g.addColorStop(0, pale); g.addColorStop(.48, main); g.addColorStop(.55, pale); g.addColorStop(1, dark);
  x.fillStyle = g; x.beginPath(); x.moveTo(.5, 6); x.bezierCurveTo(6, -.6, 16, -.2, 23.5, 6); x.bezierCurveTo(16, 12.2, 6, 12.6, .5, 6); x.fill();
  x.strokeStyle = dark; x.globalAlpha = .45; x.lineWidth = .5; x.stroke(); x.beginPath(); x.moveTo(.5, 6); x.lineTo(22, 6); x.stroke();
  return c;
};
const metal = (x, x0, y0, x1, y1, stops) => { const g = x.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, c]) => g.addColorStop(o, c)); return g; };
const WOOD = [[0, '#3a3a41'], [.22, '#c9c9d2'], [.38, '#77777f'], [.7, '#1d1d21'], [.9, '#34343a'], [1, '#6a6a73']];
const POT = [[0, '#2b2b30'], [.1, '#8b8b95'], [.2, '#e8e8ee'], [.28, '#6d6d76'], [.5, '#1b1b1f'], [.78, '#0f0f12'], [.9, '#4b4b53'], [1, '#1f1f23']];

export function tree(canvas) {
  const x = canvas.getContext('2d'), sharp = Math.min(3, devicePixelRatio || 1), root = branch(dice(11), 0, 0), leaf = LEAF.map(stamp);
  canvas.width = WIDE * sharp; canvas.height = HIGH * sharp;
  let now = null, goal = null, slow = 90, wind = 0, raf = 0, last = 0, held = false;

  function pot() {
    const y = SOIL;
    const shade = x.createRadialGradient(MID, 0, 4, MID, 0, 74); shade.addColorStop(0, '#0000003d'); shade.addColorStop(1, '#0000');
    x.save(); x.translate(0, y + 62); x.scale(1, .11); x.fillStyle = shade; x.fillRect(MID - 80, -80, 160, 160); x.restore();
    x.fillStyle = metal(x, MID - 46, 0, MID + 46, 0, POT);
    x.beginPath(); x.moveTo(MID - 42, y + 8); x.lineTo(MID - 32, y + 55); x.quadraticCurveTo(MID - 30, y + 62, MID, y + 62); x.quadraticCurveTo(MID + 30, y + 62, MID + 32, y + 55); x.lineTo(MID + 42, y + 8); x.fill();
    x.fillStyle = metal(x, MID - 50, 0, MID + 50, 0, POT);
    x.beginPath(); x.ellipse(MID, y, 49, 9, 0, Math.PI, 0); x.lineTo(MID + 49, y + 8); x.ellipse(MID, y + 8, 49, 9, 0, 0, Math.PI); x.fill();
    x.fillStyle = metal(x, MID - 49, 0, MID + 49, 0, [[0, '#85858f'], [.3, '#f2f2f6'], [.6, '#74747d'], [1, '#c5c5cd']]);
    x.beginPath(); x.ellipse(MID, y, 49, 9, 0, 0, 7); x.fill();
    x.fillStyle = metal(x, 0, y - 7, 0, y + 7, [[0, '#17130f'], [1, '#43382f']]);
    x.beginPath(); x.ellipse(MID, y, 45, 7.2, 0, 0, 7); x.fill();
  }
  function seed(a) {
    x.save(); x.globalAlpha = a; x.translate(MID, SOIL - 9); x.rotate(-.4); x.scale(1.5, 1.5);
    x.fillStyle = metal(x, -6, -7, 6, 8, [[0, '#fff'], [.4, '#b9b9c2'], [.55, '#f6f6f9'], [1, '#55555e']]);
    x.beginPath(); x.moveTo(0, -12); x.bezierCurveTo(8, -5, 8, 7, 0, 8); x.bezierCurveTo(-8, 7, -8, -5, 0, -12); x.fill();
    x.restore();
    // The soil closes over its lower end
    x.fillStyle = '#43382f'; x.globalAlpha = a; x.beginPath(); x.ellipse(MID, SOIL + 3, 19, 4, 0, 0, 7); x.fill(); x.globalAlpha = 1;
  }
  const put = (px, py, turn, size, tone) => { if (size < .6) return; x.save(); x.translate(px, py); x.rotate(turn); x.drawImage(leaf[tone], 0, -size / 4, size, size / 2); x.restore(); };

  function draw(t) {
    const { wood, out } = now, behind = [], front = [], limbs = [];
    x.setTransform(sharp, 0, 0, sharp, 0, 0); x.clearRect(0, 0, WIDE, HIGH); pot();
    const s = Math.max(0, wood), thick = 1.6 + 15 * s ** 1.35;
    const walk = (b, px, py, dir, w) => {
      const l = b.deep ? ease(clamp((s - b.born) / .42)) : clamp(s / .42) ** .8; if (l <= 0) return 0;
      const sway = wind * Math.sin(t / 260 + b.deep * .7) * .012 * (b.deep + 1), a = dir + b.turn * (.55 + .45 * l) + sway, long = b.long * l * (.72 + .28 * s);
      const mx = px + Math.cos(a - b.bend) * long * .5, my = py + Math.sin(a - b.bend) * long * .5, ex = px + Math.cos(a) * long, ey = py + Math.sin(a) * long, we = w * (.5 + .2 * (1 - l));
      limbs.push([px, py, mx, my, ex, ey, w, we]);
      const at = f => { const q = 1 - f; return [q * q * px + 2 * q * f * mx + f * f * ex, q * q * py + 2 * q * f * my + f * f * ey]; };
      let next = 0;
      for (const k of b.kids) { const [kx, ky] = at(k.from || 1); next = Math.max(next, walk(k, kx, ky, a, k.from ? we * .7 : we)); }
      for (const p of b.spots) {
        const size = p.size * ease(clamp((out - p.out * .86) / .14)) * l; if (size < .6) continue;
        const [lx, ly] = at(p.along); (p.out < .45 ? behind : front).push([lx, ly, a + p.turn + sway * 4, size, p.out < .45 ? 2 : p.tone]);
      }
      // The ends always carry two leaves: large on the shoot, buds on a grown tree. They go as the next branches come
      const size = (25 - 19 * clamp((s - .3) * 2.7)) * clamp(l * 3) * (1 - clamp((next - .1) * 3)); if (size > .6) { front.push([ex, ey, a - .75 + sway * 3, size, 0], [ex, ey, a + .75 + sway * 3, size, 1]); }
      return l;
    };
    if (s > .002) walk(root, MID, SOIL + 2, -Math.PI / 2, thick);
    for (const p of behind) put(...p);
    for (const [px, py, mx, my, ex, ey, w, we] of limbs) {
      if (w < 2.4) { x.strokeStyle = '#3c3c43'; x.lineCap = 'round'; x.lineWidth = Math.max(.7, (w + we) / 2); x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(mx, my, ex, ey); x.stroke(); continue; }
      const d = Math.atan2(ey - py, ex - px) + Math.PI / 2, nx = Math.cos(d), ny = Math.sin(d), side = nx < 0 ? -1 : 1, r = w / 2, q = we / 2;
      // The light comes from the left, whichever way the branch points
      x.fillStyle = metal(x, mx - nx * r * side, my - ny * r * side, mx + nx * r * side, my + ny * r * side, WOOD);
      x.beginPath(); x.moveTo(px - nx * r, py - ny * r); x.quadraticCurveTo(mx - nx * (r + q) / 2, my - ny * (r + q) / 2, ex - nx * q, ey - ny * q);
      x.arc(ex, ey, q, d + Math.PI, d, false); x.quadraticCurveTo(mx + nx * (r + q) / 2, my + ny * (r + q) / 2, px + nx * r, py + ny * r); x.fill();
    }
    // A little soil in front of the trunk
    if (s > .02) { x.fillStyle = '#43382f'; x.beginPath(); x.ellipse(MID, SOIL + 3.4, 6 + thick * .9, 2.6, 0, 0, 7); x.fill(); }
    for (const p of front) put(...p);
    if (s < .03) seed(1 - s / .03);
  }
  function step(t) {
    raf = 0; const dt = Math.min(50, t - last || 16); last = t;
    // What changes while a window is open waits until it can be seen
    if (held || document.querySelector('dialog[open]')) { raf = requestAnimationFrame(step); return; }
    const k = 1 - Math.exp(-dt / slow); let far = 0;
    for (const p of ['wood', 'out']) { const d = goal[p] - now[p]; far = Math.max(far, Math.abs(d)); now[p] += d * k; }
    wind *= Math.exp(-dt / 700); if (far < .0008) now = { ...goal }; draw(t);
    if (far >= .0008 || wind > .02) raf = requestAnimationFrame(step); else wind = 0;
  }
  const run = () => { if (!raf) { last = 0; raf = requestAnimationFrame(step); } };
  return {
    // `quick` follows a finger; otherwise it grows slowly enough to watch
    show(wood, out, quick) {
      const was = goal; goal = { wood, out }; if (was && was.wood === wood && was.out === out) return;
      if (!was || calm()) { now = { ...goal }; draw(0); return; }
      slow = quick ? 90 : 420; if (!quick) wind = Math.max(wind, .8); run();
    },
    hold(on) { held = on; if (!on && goal) run(); } };
}

// ---- coins: the same piece falls into the soil and into the jars
const PIECE = { gold: ['#fff3c4', '#dcb655', '#9a7220', '#6f4f10'], silver: ['#ffffff', '#c6c8cf', '#85878f', '#5b5d65'] };
// Every picture carries its own inks: one that is hidden must not lend them to another
let made = 0;
const inks = id => Object.entries(PIECE).map(([k, [a, b, c]]) => `<linearGradient id="${id}-${k}" x1=".1" y1="0" x2=".9" y2="1"><stop stop-color="${a}"/><stop offset=".42" stop-color="${b}"/><stop offset=".58" stop-color="${a}"/><stop offset="1" stop-color="${c}"/></linearGradient>`).join('');
// `flat` is how far it is tipped over: 1 is seen from the front, close to 0 from the side
function piece(id, kind, r, flat) {
  const [, , edge, dark] = PIECE[kind], h = r * flat, side = 3.4 * Math.sqrt(1 - flat * flat) + .6, n = v => v.toFixed(1);
  return `<path d="M${-r} 0V${n(side)}A${r} ${n(h)} 0 0 0 ${r} ${n(side)}V0Z" fill="${edge}" stroke="${dark}" stroke-width=".6"/><ellipse rx="${r}" ry="${n(h)}" fill="url(#${id}-${kind})" stroke="${dark}" stroke-opacity=".7" stroke-width=".6"/><ellipse rx="${n(r * .74)}" ry="${n(h * .74)}" fill="none" stroke="${dark}" stroke-opacity=".45" stroke-width=".7"/>`;
}
// A few coins slide out from under the card's lower edge and sink into the soil. `box` lies over the page from
// that edge down to the soil and cuts off what is above and below it. Resolves when the last one is in.
export async function water(box, drop) {
  if (calm()) return;
  const mid = box.clientWidth / 2;
  await Promise.all([[-27, 0], [25, 150], [-19, 300]].map(([dx, wait], i) => {
    const e = document.createElement('i'), id = 'gd' + ++made, high = drop - 11;
    e.innerHTML = `<svg viewBox="-20 -20 40 40" width="40" height="40"><defs>${inks(id)}</defs>${piece(id, i === 1 ? 'gold' : 'silver', 15, .96)}</svg>`; box.append(e);
    const at = (y, turn, flat = 1) => `translate(${mid + dx - 20}px,${y - 20}px) rotate(${turn}deg) scaleX(${flat})`;
    return e.animate([{ transform: at(-20, 0), easing: 'cubic-bezier(.3,0,.5,1)' }, { transform: at(13, 0), offset: .36, easing: 'cubic-bezier(.55,0,.85,.5)' }, { transform: at(high * .62, 70 * (i % 2 ? 1 : -1), .35), offset: .74, easing: 'linear' }, { transform: at(high + 30, 150 * (i % 2 ? 1 : -1), .9) }], { duration: 1050, delay: wait, fill: 'both' }).finished.catch(() => {});
  }));
}

// The same with real money, for a stock that was bought: `list` are its notes and coins (drawings() in cash.js). A note
// slides out flat, sways down like paper, turns upright over the pot and is planted
const NOTE = .62;
export async function plant(box, drop, list) {
  if (calm()) return;
  const mid = box.clientWidth / 2, gap = Math.min(230, 1500 / list.length);
  await Promise.all(list.map(({ note, svg, w, h }, i) => {
    const e = document.createElement('i'), way = i % 2 ? 1 : -1, size = note ? NOTE : .95, dx = [-9, 11, -2, 17, -16, 5, -20, 22, 0][i % 9];
    e.style.cssText = `width:${w}px;height:${h}px`; e.innerHTML = svg; box.append(e);
    const at = (x, y, turn, s = size) => `translate(${(mid + x - w / 2).toFixed(1)}px,${(y - h / 2).toFixed(1)}px) rotate(${turn}deg) scale(${s})`;
    const frames = note
      ? [{ transform: at(dx * 1.6, -h * size / 2, 0), easing: 'cubic-bezier(.3,0,.5,1)' }, { transform: at(dx * 1.6, h * size * .42, way * 2), offset: .26, easing: 'ease-in-out' }, { transform: at(way * 46, drop * .4, way * -16), offset: .5, easing: 'ease-in-out' }, { transform: at(way * -12 + dx, drop - w * size * .72, way * 78), offset: .76, easing: 'cubic-bezier(.4,0,.8,.6)' }, { transform: at(dx * .8, drop + w * size * .6, way * 90, size * .92) }]
      : [{ transform: at(dx, -20, 0), easing: 'cubic-bezier(.3,0,.5,1)' }, { transform: at(dx, 13, 0), offset: .36, easing: 'cubic-bezier(.55,0,.85,.5)' }, { transform: at(dx, drop + 24, 200 * way) }];
    return e.animate(frames, { duration: note ? 1500 : 950, delay: i * gap, fill: 'both' }).finished.catch(() => {});
  }));
}

// ---- a glass jar
// Where the coins lie, from the bottom up and in each row from the middle outwards, so that the heap is always a heap
const COINS = (() => {
  const r = dice(5), list = [];
  for (let row = 0; row < 9; row++) {
    const many = row % 2 ? 6 : 5, gap = row % 2 ? 15 : 17, line = [];
    for (let i = 0; i < many; i++) { const x = 80 + (i - (many - 1) / 2) * gap; line.push({ x: x + (r() - .5) * 3, y: 147 - row * 11.2 + (r() - .5) * 4, turn: (r() - .5) * 30, flat: .34 + r() * .42, kind: r() < .8 ? 'gold' : 'silver' }); }
    list.push(...line.sort((a, b) => Math.abs(a.x - 80) - Math.abs(b.x - 80)));
  }
  return list;
})();
const BODY = 'M52 26C52 36 28 36 26 56V142Q26 162 46 162H114Q134 162 134 142V56C132 36 108 36 108 26Z';
export function jar(box) {
  const id = 'gd' + ++made;
  box.innerHTML = `<svg viewBox="0 0 160 172"><defs>${inks(id)}<radialGradient id="${id}-floor"><stop stop-opacity=".24"/><stop offset="1" stop-opacity="0"/></radialGradient>
<linearGradient id="${id}-glass" x2="1"><stop stop-color="#a9b4bd" stop-opacity=".5"/><stop offset=".12" stop-color="#eef2f5" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity=".12"/><stop offset=".86" stop-color="#dfe5ea" stop-opacity=".35"/><stop offset="1" stop-color="#97a3ad" stop-opacity=".55"/></linearGradient>
<linearGradient id="${id}-rim" x2="1"><stop stop-color="#9aa4ad"/><stop offset=".25" stop-color="#fff"/><stop offset=".6" stop-color="#b9c1c8"/><stop offset="1" stop-color="#8d979f"/></linearGradient></defs>
<ellipse cx="80" cy="163" rx="66" ry="7" fill="url(#${id}-floor)"/><path d="${BODY}" fill="#f4f6f7"/><ellipse cx="80" cy="21" rx="30" ry="5" fill="#dfe4e8"/>
<g class="heap"></g><path d="${BODY}" fill="url(#${id}-glass)" stroke="#8f9aa3" stroke-width="1.3"/>
<path d="M36 62V138" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".75"/><path d="M47 60V92" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".7"/><path d="M125 66V140" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".6"/>
<path d="M48 21A32 6 0 0 0 112 21V25A32 6 0 0 1 48 25Z" fill="url(#${id}-rim)" stroke="#8f9aa3" stroke-width=".8"/><ellipse cx="80" cy="21" rx="32" ry="6" fill="none" stroke="#a5afb7" stroke-width="1.4"/></svg>`;
  const heap = box.querySelector('.heap'); let lie = [], want = null, waiting = false;
  const settle = moving => {
    const n = coinsOf(want), from = lie.length, most = Math.max(1, n - from), gap = Math.min(90, 900 / most);
    for (const g of lie.splice(n)) { if (!moving) { g.remove(); continue; } g.animate([{ translate: '0 0', opacity: 1 }, { translate: '0 -40px', opacity: 0 }], { duration: 420, easing: 'ease-in', fill: 'forwards' }).onfinish = () => g.remove(); }
    for (let i = from; i < n; i++) {
      const c = COINS[i], g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.innerHTML = `<g transform="translate(${c.x.toFixed(1)} ${c.y.toFixed(1)}) rotate(${c.turn.toFixed(0)})">${piece(id, c.kind, 13.5, c.flat)}</g>`; heap.append(g); lie.push(g);
      // Through the mouth of the jar, one after the other
      if (moving) g.animate([{ translate: `${(80 - c.x) * .8}px ${-c.y - 20}px`, easing: 'cubic-bezier(.5,0,.9,.6)' }, { translate: '0 0', offset: .8, easing: 'ease-out' }, { translate: '0 -4px', offset: .9, easing: 'ease-in' }, { translate: '0 0' }], { duration: 560, delay: (i - from) * gap, fill: 'backwards' });
    }
  };
  // What changes while a window is open waits until it can be seen
  const look = () => { if (document.querySelector('dialog[open]')) { requestAnimationFrame(look); return; } waiting = false; settle(true); };
  return (level, moving) => { const first = want === null; if (want === level) return; want = level; if (first || !moving || calm()) settle(false); else if (!waiting) { waiting = true; look(); } };
}
