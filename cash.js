// An amount shown as the euro notes and coins it takes to pay it. The pieces are our own drawings in
// the colours and relative sizes of the real ones, not copies of them.
const NOTES = { // cents: width and height in mm, pale, main and dark ink
  20000: [153, 77, '#f6ecc4', '#d2a93a', '#7d5c12'], 10000: [147, 77, '#dcedd6', '#67a765', '#25592f'],
  5000: [140, 77, '#fbe3c8', '#e58f3c', '#8d4511'], 2000: [133, 72, '#d5e4f4', '#5c94cd', '#1c4a80'],
  1000: [127, 67, '#f8d9d4', '#d9665c', '#86241f'], 500: [120, 62, '#e4e7e2', '#939c94', '#434c46'] };
const GOLD = ['#fdf0b8', '#d8b04a', '#8f6a1a'], SILVER = ['#ffffff', '#c3c5cb', '#74767e'], COPPER = ['#fbd3b4', '#c67b4d', '#7c3f1f'];
const COINS = { // cents: diameter in mm, rim, centre
  200: [25.75, SILVER, GOLD], 100: [23.25, GOLD, SILVER], 50: [24.25, GOLD], 20: [22.25, GOLD], 10: [19.75, GOLD],
  5: [21.25, COPPER], 2: [18.75, COPPER], 1: [16.25, COPPER] };
const NOTE_PX = .88, COIN_PX = 1.35, MOST_NOTES = 12;
export const HEIGHT = 92;

// The fewest pieces that make up the amount, largest first
export function pieces(cents) {
  const out = [];
  for (const v of [...Object.keys(NOTES), ...Object.keys(COINS)].map(Number).sort((a, b) => b - a))
    for (; cents >= v; cents -= v) out.push(v);
  return out;
}

const star = (x, y, r) => `<path d="M${Array.from({ length: 10 }, (_, i) => {
  const a = i * Math.PI / 5, q = i % 2 ? r * .4 : r;
  return (x + q * Math.sin(a)).toFixed(2) + ' ' + (y - q * Math.cos(a)).toFixed(2);
}).join('L')}Z"/>`;
const stars = (x, y, d, r) => Array.from({ length: 12 }, (_, i) => star(x + d * Math.sin(i * Math.PI / 6), y - d * Math.cos(i * Math.PI / 6), r)).join('');

function note(v) {
  const [w, h, pale, main, dark] = NOTES[v], n = v / 100, id = 'cash' + v;
  const wave = Array.from({ length: 13 }, (_, i) => {
    const y = h * (i + .5) / 13, b = i % 2 ? 7 : -7;
    return `M0 ${y}C${w * .2} ${y - b} ${w * .3} ${y + b} ${w * .5} ${y}S${w * .8} ${y + b} ${w} ${y}`;
  }).join('');
  const cx = w * .56, base = h * .86, arch = (r, top) => `M${cx - r} ${base}V${top + r}A${r} ${r} 0 0 1 ${cx + r} ${top + r}V${base}`;
  return `<svg viewBox="0 0 ${w} ${h}" width="${w * NOTE_PX}" height="${h * NOTE_PX}"><defs>
<linearGradient id="${id}" x2="1" y2=".35"><stop stop-color="${pale}"/><stop offset=".45" stop-color="${main}" stop-opacity=".75"/><stop offset=".78" stop-color="${pale}"/><stop offset="1" stop-color="${main}" stop-opacity=".6"/></linearGradient>
<linearGradient id="${id}f" x2=".5" y2="1"><stop stop-color="#f4f4f8"/><stop offset=".3" stop-color="#b4b6c2"/><stop offset=".5" stop-color="#fdfdff"/><stop offset=".72" stop-color="#c9bfdc"/><stop offset="1" stop-color="#dfe9ee"/></linearGradient></defs>
<rect width="${w}" height="${h}" rx="1.5" fill="#fffdf6"/><rect width="${w}" height="${h}" rx="1.5" fill="url(#${id})"/>
<path d="${wave}" fill="none" stroke="${dark}" stroke-opacity=".2" stroke-width=".5"/>
<g fill="none" stroke="${dark}"><path d="${arch(h * .3, h * .1)}" fill="${pale}" fill-opacity=".8" stroke-width="2.4" stroke-opacity=".75"/><path d="${arch(h * .235, h * .18)}" stroke-width=".8" stroke-opacity=".7"/><path d="${arch(h * .17, h * .27)}" fill="${main}" fill-opacity=".4" stroke-width="1.6" stroke-opacity=".7"/><path d="M${cx - h * .38} ${base}H${cx + h * .38}M${cx - h * .42} ${base + 3}H${cx + h * .42}" stroke-width="1.5" stroke-opacity=".7"/></g>
<g fill="#f3c93f" stroke="${dark}" stroke-opacity=".35" stroke-width=".2">${stars(w * .2, h * .3, h * .17, 2.5)}</g>
<rect x="${w * .86}" width="${w * .085}" height="${h}" fill="url(#${id}f)"/>
<g fill="${dark}" font-family="-apple-system,Inter,Arial,sans-serif" font-weight="700"><text x="${w * .05}" y="${h * .91}" font-size="${h * .36}" letter-spacing="-1">${n}</text><text x="${w * .83}" y="${h * .2}" font-size="${h * .17}" text-anchor="end">${n}</text><text x="${w * .83}" y="${h * .93}" font-size="${h * .09}" text-anchor="end" letter-spacing=".6">EURO</text></g>
<rect x=".3" y=".3" width="${w - .6}" height="${h - .6}" rx="1.4" fill="none" stroke="${dark}" stroke-opacity=".4" stroke-width=".6"/></svg>`;
}

function coin(v) {
  const [d, rim, mid = rim] = COINS[v], id = 'cash' + v, px = d * COIN_PX;
  const metal = (k, [a, b, c]) => `<linearGradient id="${id}${k}" x1=".15" y1=".05" x2=".85" y2=".95"><stop stop-color="${a}"/><stop offset=".45" stop-color="${b}"/><stop offset=".62" stop-color="${a}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
  const two = v >= 100, n = two ? v / 100 : v, ink = mid[2];
  return `<svg viewBox="0 0 40 40" width="${px}" height="${px}"><defs>${metal('r', rim)}${metal('m', mid)}</defs>
<circle cx="20" cy="20" r="19.6" fill="url(#${id}r)" stroke="${rim[2]}" stroke-width=".8"/><circle cx="20" cy="20" r="17.6" fill="none" stroke="${rim[2]}" stroke-opacity=".45" stroke-width=".6"/>
${two ? `<g fill="${rim[2]}" fill-opacity=".7">${stars(20, 20, 15.8, 1.5)}</g><circle cx="20" cy="20" r="13.2" fill="url(#${id}m)" stroke="${ink}" stroke-opacity=".55" stroke-width=".7"/>` : ''}
<g text-anchor="middle" font-family="-apple-system,Inter,Arial,sans-serif" font-weight="700"><text x="20" y="${two ? 25 : 24}" font-size="${two ? 19 : 18}" fill="#fff" fill-opacity=".7" dx=".5" dy=".6">${n}</text><text x="20" y="${two ? 25 : 24}" font-size="${two ? 19 : 18}" fill="${ink}">${n}</text><text x="20" y="${two ? 30.6 : 31.5}" font-size="${two ? 4.6 : 5.6}" fill="${ink}">${two ? 'EURO' : 'CENT'}</text></g></svg>`;
}

// The largest pieces of an amount as single drawings, to let them fall: {svg, w, h} in px
export const drawings = (cents, most) => pieces(cents).slice(0, most).map(v => NOTES[v] ? { note: true, svg: note(v), w: NOTES[v][0] * NOTE_PX, h: NOTES[v][1] * NOTE_PX } : { svg: coin(v), w: COINS[v][0] * COIN_PX, h: COINS[v][0] * COIN_PX });

// Shows a list of {v, x, y, turn} in `box`, drawn at `scale` or at a piece's own `size`. Pieces that were already lying there stay, so only what was
// added drops in. With `takeOut`, what is gone is lifted out instead of disappearing.
function show(box, list, scale, takeOut) {
  const old = new Map([...box.children].filter(n => n.dataset.key).map(n => [n.dataset.key, n])), seen = {};
  const keep = list.map(({ v, x, y, turn, size = scale }) => {
    const key = v + '-' + (seen[v] = (seen[v] || 0) + 1);
    let n = old.get(key);
    if (!n) { n = document.createElement('i'); n.dataset.key = key; n.className = NOTES[v] ? 'bill' : 'coin'; n.innerHTML = NOTES[v] ? note(v) : coin(v); }
    n.style.transform = `translate(${(x * size).toFixed(1)}px,${(y * size).toFixed(1)}px) scale(${size.toFixed(3)})`;
    n.firstElementChild.style.rotate = turn.toFixed(1) + 'deg';
    return n;
  });
  for (const n of old.values()) if (!keep.includes(n)) {
    if (!takeOut || matchMedia('(prefers-reduced-motion:reduce)').matches) { n.remove(); continue; }
    delete n.dataset.key;
    n.firstElementChild.style.animation = 'none';
    box.append(n);
    n.animate([{ translate: '0 0', opacity: 1 }, { translate: '0 -44px', opacity: 0 }], { duration: 420, easing: 'ease-in', fill: 'forwards' }).onfinish = () => n.remove();
  }
  // Only moved when the order changed: moving a node would make it drop in again
  keep.forEach((n, i) => { if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null); });
}

// A typed amount: notes fanned behind, coins in front. `room` is the height there is;
// with too little of it nothing is shown. Very large amounts show their first dozen notes.
export function lay(box, cents, room) {
  const scale = Math.min(1, room / HEIGHT), all = scale < .4 ? [] : pieces(cents), notes = all.filter(v => NOTES[v]).slice(0, MOST_NOTES), coins = all.filter(v => COINS[v]);
  const width = box.clientWidth / scale, list = [];
  box.style.height = all.length ? HEIGHT * scale + 'px' : '0px';
  const row = (vs, size, share, place) => {
    if (!vs.length) return;
    const last = size(vs.at(-1)), step = vs.length > 1 ? Math.min(size(vs[0]) * share, (width - 12 - last) / (vs.length - 1)) : 0;
    const from = (width - step * (vs.length - 1) - last) / 2;
    vs.forEach((v, i) => list.push({ v, x: from + step * i, ...place(v, i) }));
  };
  row(notes, v => NOTES[v][0] * NOTE_PX, .5, (v, i) => ({
    y: (coins.length ? 2 : 10) + (77 - NOTES[v][1]) * NOTE_PX / 2,
    turn: notes.length > 1 ? (i - (notes.length - 1) / 2) * Math.min(3, 10 / notes.length) : -2 }));
  row(coins, v => COINS[v][0] * COIN_PX, .8, (v, i) => ({
    y: notes.length ? HEIGHT - 2 - COINS[v][0] * COIN_PX : (HEIGHT - COINS[v][0] * COIN_PX) / 2, turn: (i % 3 - 1) * 9 }));
  show(box, list, scale);
}

// The money in an envelope: notes behind each other, the largest at the back, and coins resting in the
// opening. `level` is the share of the budget that is left: the lower it is, the deeper the notes sit.
// The opening runs from EDGE at the sides down to EDGE + DIP in the middle, as .front does in index.html.
const EDGE = 76, DIP = 32;
export function fill(box, cents, level, takeOut) {
  const all = pieces(cents), notes = all.filter(v => NOTES[v]).slice(0, MOST_NOTES), coins = all.filter(v => COINS[v]);
  const wide = box.clientWidth, size = Math.min(1.2, wide * .9 / (153 * NOTE_PX)), small = Math.min(.95, size), list = [];
  const top = 9 + (1 - level) * 30, step = notes.length > 1 ? Math.min(19, (EDGE - 8 - top) / (notes.length - 1)) : 0;
  notes.forEach((v, i) => {
    const [w, h] = NOTES[v].map(n => n * NOTE_PX * size);
    // Never so high that a lower edge shows: the front note has to reach the middle of the opening, the others its sides
    const y = Math.max(top + step * i, EDGE + (i === notes.length - 1 ? DIP + 5 : 14) - h);
    list.push({ v, size, x: ((wide - w) / 2 + [-4, 4, 0][i % 3]) / size, y: y / size, turn: [-2, 1.6, -1][i % 3] });
  });
  const gap = coins.length > 1 ? Math.min(24, (wide * .72 - 30) / (coins.length - 1)) : 0;
  coins.forEach((v, i) => {
    const d = COINS[v][0] * COIN_PX * small, mid = (i - (coins.length - 1) / 2) * gap;
    const opening = EDGE + DIP * (1 - Math.abs(mid) / (wide / 2));
    list.push({ v, size: small, x: (wide / 2 + mid - d / 2) / small, y: (opening - d * .78) / small, turn: (i % 3 - 1) * 9 });
  });
  show(box, list, size, takeOut);
}

// The same money while its envelope is open: it stands behind the top edge of the purchase window, which is `edge`
// below the top of `box`, side by side so that every note shows its number. `wide` is the width there is.
export function peek(box, cents, edge, wide, takeOut) {
  const all = pieces(cents), notes = all.filter(v => NOTES[v]).slice(0, MOST_NOTES), coins = all.filter(v => COINS[v]), list = [];
  const d = v => COINS[v][0] * COIN_PX, w = v => NOTES[v][0] * NOTE_PX;
  const few = coins.length > 1 ? Math.min(20, 80 / (coins.length - 1)) : 0, left = coins.length ? few * (coins.length - 1) + d(coins[0]) + (notes.length ? 6 : 0) : 0;
  const step = notes.length > 1 ? Math.min(44, (wide - left - w(notes[0])) / (notes.length - 1)) : 0;
  const from = (box.clientWidth - left - (notes.length ? step * (notes.length - 1) + w(notes[0]) : 0)) / 2;
  // The largest is at the back and furthest right, so what lies in front leaves its number free
  notes.forEach((v, i) => list.push({ v, x: from + left + step * (notes.length - 1 - i) + w(notes[0]) - w(v), y: 3 + [0, 5, 2][i % 3], turn: [1.2, -1.6, .6][i % 3] }));
  coins.forEach((v, i) => list.push({ v, x: from + few * (coins.length - 1 - i), y: Math.max(2, edge - d(v) * .72), turn: (i % 3 - 1) * 9 }));
  show(box, list, 1, takeOut);
}
