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

// Lays the pieces out in `box`, notes fanned behind and coins in front. `room` is the height there is;
// with too little of it nothing is shown. Very large amounts show their first dozen notes.
// Pieces that were already lying there stay, so only what was added drops in.
export function lay(box, cents, room) {
  const scale = Math.min(1, room / HEIGHT), all = scale < .4 ? [] : pieces(cents), notes = all.filter(v => NOTES[v]).slice(0, MOST_NOTES), coins = all.filter(v => COINS[v]);
  const width = box.clientWidth / scale;
  box.style.height = all.length ? HEIGHT * scale + 'px' : '0px';
  const old = new Map([...box.children].map(n => [n.dataset.key, n])), seen = {}, keep = [];
  const put = (v, x, y, turn) => {
    const key = v + '-' + (seen[v] = (seen[v] || 0) + 1);
    let n = old.get(key);
    if (!n) { n = document.createElement('i'); n.dataset.key = key; n.className = NOTES[v] ? 'bill' : 'coin'; n.innerHTML = NOTES[v] ? note(v) : coin(v); }
    n.style.transform = `scale(${scale}) translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${turn.toFixed(1)}deg)`;
    keep.push(n);
  };
  const row = (list, size, share, place) => {
    if (!list.length) return;
    const last = size(list.at(-1)), step = list.length > 1 ? Math.min(size(list[0]) * share, (width - 12 - last) / (list.length - 1)) : 0;
    const from = (width - step * (list.length - 1) - last) / 2;
    list.forEach((v, i) => place(v, from + step * i, i));
  };
  row(notes, v => NOTES[v][0] * NOTE_PX, .5, (v, x, i) => {
    const mid = i - (notes.length - 1) / 2;
    put(v, x, (coins.length ? 2 : 10) + (77 - NOTES[v][1]) * NOTE_PX / 2, notes.length > 1 ? mid * Math.min(3, 10 / notes.length) : -2);
  });
  row(coins, v => COINS[v][0] * COIN_PX, .8, (v, x, i) => {
    const px = COINS[v][0] * COIN_PX;
    put(v, x, notes.length ? HEIGHT - 2 - px : (HEIGHT - px) / 2, (i % 3 - 1) * 9);
  });
  for (const n of old.values()) if (!keep.includes(n)) n.remove();
  // Only moved when the order changed: moving a node would make it drop in again
  keep.forEach((n, i) => { if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null); });
}
