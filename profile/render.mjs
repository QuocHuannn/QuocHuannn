// Draws every card in a light and a dark version into cards/ and writes ../README.md.
import { readFile, writeFile, readdir, unlink } from 'node:fs/promises';
import * as icons from 'simple-icons';
import subsetFont from 'subset-font';
import { glyphs, letters } from './glyphs.mjs';

const at = (path) => new URL(path, import.meta.url);
const readJson = async (path) => JSON.parse(await readFile(at(path)));
const [config, github, portrait] = await Promise.all(['config.json', 'data/github.json', 'data/portrait.json'].map(readJson));
const fonts = {
  400: await readFile(at('fonts/JetBrainsMono-Regular.ttf')),
  700: await readFile(at('fonts/JetBrainsMono-Bold.ttf')),
};

// Amber comes from the wood in the avatar, sage from the hoodie.
const themes = {
  dark: {
    card: '#10120E', border: '#2A2E24', text: '#ECEDE4', muted: '#A0A492', empty: '#1D2019',
    amber: ['#54340A', '#94590E', '#DB8A14', '#FFBC42'], sage: ['#2C3226', '#434B3A', '#66715A', '#8F9B7E'],
    accent: '#FFBC42', outline: '#050604', cap: ['#2F332C', '#3D423A'],
  },
  light: {
    card: '#FCFCFA', border: '#DBDDD2', text: '#1B1E16', muted: '#5C6152', empty: '#ECEEE7',
    amber: ['#FBDDA6', '#F3B24C', '#D8820E', '#A65C00'], sage: ['#DCE0D2', '#BFC7B0', '#96A285', '#6B775C'],
    accent: '#D8820E', outline: '#171913', cap: ['#30342D', '#444A40'],
  },
};
const skin = ['#84501F', '#BD7A35', '#DE9A50', '#F6BE7C'];
const hoodie = ['#39402F', '#525B45', '#6E785E', '#8B9579'];

const xml = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const number = (value) => value.toLocaleString('en-US');
const round = (value) => Math.round(value * 100) / 100;
const CHAR = 0.6; // JetBrains Mono advance width, in em

// Many squares of one colour become one path, so a card animates dozens of nodes, not thousands.
const squares = (cells, size, color, attributes = '') => {
  if (!cells.length) return '';
  const r = round(size * 0.18);
  const side = round(size - 2 * r);
  const d = cells.map(([x, y]) => `M${round(x + r)} ${round(y + r)}h${side}v${side}h-${side}z`).join('');
  return `<path d="${d}" fill="${color}" stroke="${color}" stroke-width="${2 * r}" stroke-linejoin="round"${attributes}/>`;
};
const groupBy = (items, key) => [...items.reduce((map, item) => {
  const k = key(item);
  return map.set(k, [...(map.get(k) ?? []), item]);
}, new Map())];
const pop = (delay) => ` class="pop" style="animation-delay:${round(delay)}s"`;

class Card {
  // gutter: empty space under cards that sit in rows and stack on phones
  constructor(width, height, theme, gutter = 0) {
    Object.assign(this, { width, height, theme, gutter, body: [], used: { 400: new Set(), 700: new Set() } });
  }
  add(...parts) { this.body.push(...parts); return this; }
  text(x, y, value, { size = 24, weight = 400, color = this.theme.text, anchor = 'start' } = {}) {
    for (const char of value) this.used[weight].add(char);
    const reach = [...value].length * size * CHAR;
    const start = anchor === 'end' ? x - reach : anchor === 'middle' ? x - reach / 2 : x;
    if (start < 0 || start + reach > this.width) throw new Error(`"${value}" does not fit its ${this.width}px card`);
    return this.add(`<text x="${round(x)}" y="${round(y)}" font-size="${size}" font-weight="${weight}" fill="${color}"${anchor === 'start' ? '' : ` text-anchor="${anchor}"`}>${xml(value)}</text>`);
  }
  async toString() {
    const faces = await Promise.all(Object.entries(this.used).filter(([, chars]) => chars.size).map(async ([weight, chars]) => {
      const font = await subsetFont(fonts[weight], [...chars].sort().join(''), { targetFormat: 'woff2' });
      return `@font-face{font-family:P;font-weight:${weight};src:url(data:font/woff2;base64,${font.toString('base64')})}`;
    }));
    const { width, height, theme, gutter } = this;
    // The finished card is the default state. Motion only exists for people who allow it.
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height + gutter}" viewBox="0 0 ${width} ${height + gutter}"><style>${faces.join('')}
text{font-family:P,ui-monospace,monospace;white-space:pre}
@media(prefers-reduced-motion:no-preference){.pop{animation:pop 16s linear infinite backwards}.glow{animation:glow 16s linear infinite backwards}}
@keyframes pop{0%{opacity:.14}1.5%,94%{opacity:1}96%,100%{opacity:.14}}
@keyframes glow{0%,5%,100%{opacity:0}1.5%{opacity:1}}
</style><rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="14" fill="${theme.card}" stroke="${theme.border}" stroke-width="2"/>${this.body.join('')}</svg>\n`;
  }
}

const wrap = (text, limit) => text.split(' ').reduce((lines, word) => {
  const next = lines.length ? `${lines.at(-1)} ${word}` : word;
  if (lines.length && next.length <= limit) lines[lines.length - 1] = next;
  else lines.push(word);
  return lines;
}, []);

// Stable pseudo-random numbers: the same card renders the same way every day.
const noise = (seed) => { const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

const drawPortrait = (card, x, y, size) => {
  const { theme } = card;
  const step = size / portrait.length;
  const colors = { '.': theme.empty, K: theme.outline, W: '#FFF6E6', 0: theme.cap[0], 1: theme.cap[1] };
  [...'abcd'].forEach((key, i) => { colors[key] = skin[i]; });
  [...'efgh'].forEach((key, i) => { colors[key] = hoodie[i]; });
  const cells = portrait.flatMap((line, row) => [...line].map((key, col) => ({ key, row, col, at: [x + col * step, y + row * step] })));
  const side = step - 1;
  card.add(squares(cells.map((cell) => cell.at), side, theme.empty));
  const drawn = cells.filter((cell) => cell.key !== '.');
  for (const [band, members] of groupBy(drawn, (cell) => Math.floor(((1 - cell.row / portrait.length + (cell.col / portrait.length) * 0.5) * 1.1 + noise(cell.row * 97 + cell.col) * 0.2) * 9))) {
    for (const [key, same] of groupBy(members, (cell) => cell.key)) card.add(squares(same.map((cell) => cell.at), side, colors[key], pop(band * 0.1)));
  }
};

const drawName = (card, x, y, step, columns) => {
  const { theme } = card;
  const name = [...config.pixelName].map((char) => letters[char] ?? (() => { throw new Error(`Add "${char}" to letters in glyphs.mjs`); })());
  const nameWidth = name.length * 6 - 1;
  const rows = 12;
  const left = Math.floor((columns - nameWidth) / 2);
  const lit = new Set();
  name.forEach((letter, i) => letter.forEach((line, row) => [...line].forEach((c, col) => { if (c === '#') lit.add(`${left + i * 6 + col},${row + 1}`); })));
  const side = step * 0.84;
  const cells = Array.from({ length: rows * columns }, (_, i) => {
    const col = i % columns;
    const row = Math.floor(i / columns);
    const n = noise(i + 3);
    return { col, row, level: n > 0.93 ? 2 : n > 0.8 ? 1 : n > 0.6 ? 0 : -1, at: [x + col * step, y + row * step] };
  });
  for (const [level, same] of groupBy(cells, (cell) => cell.level)) card.add(squares(same.map((cell) => cell.at), side, level < 0 ? theme.empty : theme.sage[level === 2 ? 1 : 0]));
  const letterCells = cells.filter((cell) => lit.has(`${cell.col},${cell.row}`));
  card.add(squares(letterCells.map((cell) => cell.at), side, theme.amber[0]));
  for (const [col, same] of groupBy(letterCells, (cell) => cell.col)) card.add(squares(same.map((cell) => cell.at), side, theme.accent, pop(0.6 + (col - left) * 0.07)));
};

const header = (theme, mobile) => {
  if (mobile) {
    const card = new Card(640, 580, theme);
    drawPortrait(card, 40, 40, 240);
    config.name.split(/ (.*)/s).filter(Boolean).forEach((line, i) => card.text(312, 98 + i * 46, line, { size: 38, weight: 700 }));
    [...wrap(config.role, 19), ...wrap(config.location, 19)].forEach((line, i) => card.text(312, 188 + i * 32, line, { color: theme.muted }));
    drawName(card, 40, 324, 560 / 32, 32);
    return card;
  }
  const card = new Card(1280, 460, theme);
  drawPortrait(card, 40, 40, 380);
  drawName(card, 460, 40, 780 / 32, 32);
  card.text(460, 384, config.name, { size: 32, weight: 700 });
  card.text(460, 418, `${config.role}, ${config.location.split(',')[0]}`, { size: 22, color: theme.muted });
  return card;
};

const shortHash = (text) => {
  let h = 0x811c9dc5;
  for (const char of text) h = Math.imul(h ^ char.codePointAt(0), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0').slice(0, 7);
};

const about = (theme, mobile) => {
  const width = mobile ? 640 : 1280;
  const rows = config.about.map((entry) => ({ ...entry, lines: mobile ? wrap(entry.message, 36) : [entry.message] }));
  const heights = rows.map((row) => (mobile ? 58 + row.lines.length * 33 : 52));
  const card = new Card(width, 104 + heights.reduce((a, b) => a + b, 0), theme);
  card.text(40, 62, 'git log --graph', { size: 28, weight: 700 });
  const dot = 16;
  let y = 114;
  rows.forEach((row, i) => {
    const next = y + heights[i];
    const color = theme.accent;
    if (i < rows.length - 1) {
      const line = [];
      for (let cy = y + 16; cy <= next - 16; cy += 10) line.push([45, cy - 3]);
      card.add(squares(line, 6, theme.sage[1]));
      card.add(squares(line, 6, color, ` class="glow" style="animation-delay:${round(0.45 * i + 0.25)}s"`));
    }
    card.add(squares([[40, y - dot / 2]], dot, i ? theme.sage[2] : color));
    card.add(squares([[40, y - dot / 2]], dot, color, ` class="glow" style="animation-delay:${round(0.45 * i)}s"`));
    const base = y + 8;
    const hash = shortHash(row.message);
    if (mobile) {
      card.text(80, base, hash, { color: theme.muted });
      if (!i) card.text(196, base, 'HEAD', { color: theme.amber[3], weight: 700 });
      card.text(600, base, row.date, { anchor: 'end', color: theme.muted });
      row.lines.forEach((line, n) => card.text(80, base + 35 + n * 33, line));
    } else {
      card.text(80, base, hash, { size: 22, color: theme.muted });
      if (!i) card.text(194, base, 'HEAD', { size: 22, color: theme.amber[3], weight: 700 });
      card.text(i ? 194 : 262, base, row.message, { size: 22 });
      card.text(1240, base, row.date, { size: 22, anchor: 'end', color: theme.muted });
    }
    y = next;
  });
  return card;
};

const days = github.weeks.flatMap((week, w) => week.map(([date, count]) => ({ date, count, week: w, weekday: new Date(`${date}T00:00:00Z`).getUTCDay() })));
const longest = days.reduce(({ run, best }, day) => {
  const next = day.count ? [...run, day] : [];
  return { run: next, best: next.length > best.length ? next : best };
}, { run: [], best: [] }).best;
const activeDays = days.filter((day) => day.count).length;
const busiest = days.reduce((a, b) => (b.count > a.count ? b : a));
const shortDate = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
// Log scale: one 572-contribution day would otherwise flatten every other day to the same shade.
const level = (count) => Math.min(3, Math.floor((Math.log(count) / Math.log(busiest.count)) * 4));

const year = (theme, mobile) => {
  const weeks = github.weeks.length;
  const perRow = mobile ? Math.ceil(weeks / 2) : weeks;
  const step = (mobile ? 560 : 1200) / perRow;
  const side = step * 0.84;
  const gridTop = mobile ? 152 : 134;
  const blockHeight = step * 7 + 48;
  const gridBottom = gridTop + (mobile ? 2 : 1) * blockHeight - 48;
  const card = new Card(mobile ? 640 : 1280, round(gridBottom + (mobile ? 280 : 122)), theme);
  card.text(40, 62, `${number(github.total)} contributions in the last year`, { size: mobile ? 26 : 28, weight: 700 });
  const place = (day) => [40 + (day.week % perRow) * step, gridTop + Math.floor(day.week / perRow) * blockHeight + day.weekday * step];
  for (const day of days.filter(({ date }) => date.endsWith('-01'))) {
    const x = place(day)[0];
    if (x < card.width - 76) card.text(x, gridTop + Math.floor(day.week / perRow) * blockHeight - 12, shortDate(day.date).split(' ')[0], { size: 20, color: theme.muted });
  }
  const sageFor = (day) => (day.count ? theme.sage[level(day.count)] : theme.empty);
  for (const [color, same] of groupBy(days, sageFor)) card.add(squares(same.map(place), side, color));
  longest.forEach((day, i) => card.add(squares([place(day)], side, theme.amber[level(day.count)], pop(0.4 + i * (2.4 / longest.length)))));
  const stats = [
    [`${longest.length} days`, longest.length ? `longest streak, ${shortDate(longest[0].date)} to ${shortDate(longest.at(-1).date)}` : 'longest streak', true],
    [`${activeDays} days`, 'with a contribution', false],
    [number(busiest.count), `on the busiest day, ${shortDate(busiest.date)}`, false],
  ];
  if (mobile) {
    stats.forEach(([value, label, accent], i) => {
      const y = gridBottom + 56 + i * 78;
      card.text(40, y, value, { size: 28, weight: 700, color: accent ? theme.amber[3] : theme.text });
      card.text(40, y + 30, label, { size: 22, color: theme.muted });
    });
  } else {
    [40, 600, 900].forEach((x, i) => {
      const [value, label, accent] = stats[i];
      card.text(x, gridBottom + 52, value, { size: 28, weight: 700, color: accent ? theme.amber[3] : theme.text });
      card.text(x, gridBottom + 82, label, { size: 20, color: theme.muted });
    });
  }
  return card;
};

const growth = (theme, mobile) => {
  const unit = config.growth.squareValue;
  const entries = Object.entries(github.years).slice(-6);
  const width = mobile ? 640 : 1280;
  const step = mobile ? 12 : 14;
  const across = mobile ? 7 : 13;
  const column = (width - 80 - across * step) / (entries.length - 1);
  const tallest = Math.ceil(Math.max(...entries.map(([, count]) => count)) / unit / across);
  const top = mobile ? 172 : 140;
  const floor = top + tallest * step;
  const card = new Card(width, floor + 72, theme);
  card.text(40, 62, 'Contributions per year', { size: 28, weight: 700 });
  wrap(`One square is ${unit} contributions, private work included.`, mobile ? 40 : 80).forEach((line, i) => card.text(40, 98 + i * 30, line, { size: 22, color: theme.muted }));
  entries.forEach(([label, count], i) => {
    const x = 40 + i * column;
    const total = Math.max(1, Math.round(count / unit));
    const cells = Array.from({ length: total }, (_, n) => ({ row: Math.floor(n / across), at: [x + (n % across) * step, floor - (Math.floor(n / across) + 1) * step] }));
    const newest = i === entries.length - 1;
    const color = count < unit / 2 ? theme.sage[0] : newest ? theme.accent : theme.sage[2];
    for (const [row, same] of groupBy(cells, (cell) => cell.row)) card.add(squares(same.map((cell) => cell.at), step * 0.84, color, pop(0.2 + i * 0.12 + row * 0.07)));
    const height = Math.ceil(total / across) * step;
    const anchor = newest ? 'end' : 'start';
    const labelX = newest ? width - 40 : x;
    card.text(labelX, floor - height - 14, number(count), { size: mobile ? 24 : 26, weight: 700, anchor });
    card.text(labelX, floor + 34, label, { size: 22, color: theme.muted, anchor });
  });
  return card;
};

const stack = (theme, mobile) => {
  const perRow = mobile ? 4 : 8;
  const width = mobile ? 640 : 1280;
  const gap = 12;
  const tile = (width - 80 - gap * (perRow - 1)) / perRow;
  const height = 124;
  const rows = Math.ceil(config.stack.length / perRow);
  const card = new Card(width, 96 + rows * (height + gap) - gap + 40, theme);
  card.text(40, 62, 'Stack', { size: 28, weight: 700 });
  config.stack.forEach(([name, key], i) => {
    if (!icons[key]) throw new Error(`simple-icons has no "${key}"`);
    const col = i % perRow;
    const row = Math.floor(i / perRow);
    const x = round(40 + col * (tile + gap));
    const y = 96 + row * (height + gap);
    const box = `x="${x}" y="${y}" width="${round(tile)}" height="${height}" rx="12"`;
    card.add(`<rect ${box} fill="${theme.empty}"/>`, `<rect ${box} fill="${theme.amber[0]}" class="glow" opacity="0" style="animation-delay:${round((col + row) * 0.14)}s"/>`);
    card.add(`<path transform="translate(${round(x + tile / 2 - 22)} ${y + 22}) scale(${round(44 / 24)})" fill="${theme.text}" d="${icons[key].path}"/>`);
    card.text(x + tile / 2, y + 100, name, { size: 20, anchor: 'middle', color: theme.muted });
  });
  return card;
};

const drawGlyph = (card, name, x, y, step, animate) => {
  const { theme } = card;
  const cells = glyphs[name].flatMap((line, row) => [...line].map((c, col) => ({ c, row, col, at: [x + col * step, y + row * step] })));
  const colors = { '#': theme.accent, o: theme.sage[3] };
  card.add(squares(cells.map((cell) => cell.at), step * 0.84, theme.empty));
  for (const [key, same] of groupBy(cells.filter((cell) => cell.c !== '.'), (cell) => `${cell.c}${animate ? cell.row + cell.col : ''}`)) {
    card.add(squares(same.map((cell) => cell.at), step * 0.84, colors[key[0]], animate ? pop(Number(key.slice(1)) * 0.09) : ''));
  }
};

const project = (item) => (theme) => {
  const card = new Card(630, 284, theme, 14);
  drawGlyph(card, item.glyph, 491, 32, 11.5, true);
  card.text(36, 70, item.name, { size: 34, weight: 700 });
  const { host, pathname } = item.link ? new URL(item.link) : {};
  card.text(36, 104, item.status ?? (host === 'github.com' ? pathname.slice(1) : host), { size: 21, color: theme.amber[3] });
  wrap(item.description, 40).forEach((line, i) => card.text(36, 174 + i * 31, line, { size: 23 }));
  card.text(36, 254, item.tags.join(' / '), { size: 20, color: theme.muted });
  return card;
};

const link = (item) => (theme) => {
  const card = new Card(410, 92, theme, 14);
  drawGlyph(card, item.glyph, 26, 22, 7, false);
  card.text(96, 55, item.label, { size: 26, weight: 700 });
  return card;
};

const footer = (theme, mobile) => {
  const width = mobile ? 640 : 1280;
  const card = new Card(width, mobile ? 196 : 124, theme);
  const count = mobile ? 28 : 24;
  const step = mobile ? 20 : 18;
  const [x, y] = mobile ? [40, 88] : [424, 54];
  card.text(40, mobile ? 60 : 70, 'git push origin main', { size: mobile ? 26 : 24, weight: 700 });
  const cells = Array.from({ length: count }, (_, i) => [x + i * step, y]);
  card.add(squares(cells, step * 0.84, theme.empty));
  cells.forEach((cell, i) => card.add(squares([cell], step * 0.84, theme.amber[Math.min(3, Math.floor((i / count) * 4))], pop(0.3 + i * 0.08))));
  if (mobile) card.text(40, 152, 'Everything up-to-date', { color: theme.muted });
  else card.text(1240, 70, 'Everything up-to-date', { anchor: 'end', color: theme.muted });
  return card;
};

const years = Object.entries(github.years);
const cards = [
  { slug: 'header', draw: header, mobile: true, alt: `${config.name}. ${config.role}, ${config.location}.` },
  { slug: 'about', draw: about, mobile: true, alt: `About me as a git log. ${config.about.map((entry) => `${entry.date}: ${entry.message}.`).join(' ')}` },
  ...config.projects.map((item) => ({ slug: `project-${item.slug}`, group: 'projects', draw: project(item), width: 420, link: item.link, alt: `${item.name}: ${item.description}` })),
  { slug: 'growth', draw: growth, mobile: true, alt: `Contributions per year: ${years.map(([label, count]) => `${label}, ${number(count)}`).join('; ')}.` },
  { slug: 'year', draw: year, mobile: true, alt: `${number(github.total)} contributions in the last year, longest streak ${longest.length} days.` },
  { slug: 'stack', draw: stack, mobile: true, alt: `Stack: ${config.stack.map(([name]) => name).join(', ')}.` },
  ...config.links.map((item) => ({ slug: `link-${item.slug}`, group: 'links', draw: link(item), width: 278, link: item.link, alt: item.label })),
  { slug: 'footer', draw: footer, mobile: true, alt: 'git push origin main. Everything up-to-date.' },
];

const files = new Map();
for (const { slug, draw, mobile } of cards) {
  for (const [name, theme] of Object.entries(themes)) {
    files.set(`${slug}-${name}.svg`, await draw(theme, false).toString());
    if (mobile) files.set(`${slug}-mobile-${name}.svg`, await draw(theme, true).toString());
  }
}
for (const old of await readdir(at('cards/'))) if (!files.has(old)) await unlink(at(`cards/${old}`));
await Promise.all([...files].map(([name, svg]) => writeFile(at(`cards/${name}`), svg)));

const base = `https://raw.githubusercontent.com/${config.username}/${config.username}/main/profile/cards`;
const picture = ({ slug, mobile, width = '100%', link: href, alt }) => {
  // The desktop dark source must stay first: when a visitor forces a theme, GitHub drops the
  // width condition from every dark source and the first one wins.
  const sources = mobile
    ? [['(min-width: 641px) and (prefers-color-scheme: dark)', 'dark'], ['(max-width: 640px) and (prefers-color-scheme: dark)', 'mobile-dark'], ['(max-width: 640px)', 'mobile-light']]
    : [['(prefers-color-scheme: dark)', 'dark']];
  const image = `<picture>${sources.map(([media, file]) => `<source media="${media}" srcset="${base}/${slug}-${file}.svg">`).join('')}<img src="${base}/${slug}-light.svg" width="${width}" alt="${xml(alt)}"></picture>`;
  return href ? `<a href="${xml(href)}">${image}</a>` : image;
};
const rows = [];
for (const card of cards) {
  if (card.group && rows.at(-1)?.group === card.group) rows.at(-1).items.push(picture(card));
  else rows.push({ group: card.group, items: [picture(card)] });
}
const readme = `<!-- Generated by profile/render.mjs. Edit profile/config.json instead. -->\n${rows.map((row) => `<p align="center">\n${row.items.join('\n')}\n</p>`).join('\n')}\n`;
await writeFile(at('../README.md'), readme);

// Local check at GitHub's README width; not committed.
await writeFile(at('preview.html'), `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Profile preview</title><style>
body{margin:0;background:#fff}main{max-width:846px;margin:auto;padding:24px 16px}img{max-width:100%;vertical-align:middle}p{margin:0 0 16px}@media(prefers-color-scheme:dark){body{background:#0d1117}}</style><main>${readme.replaceAll(base, 'cards')}</main>`);
console.log(`Wrote ${files.size} cards, ${Math.round([...files.values()].reduce((sum, svg) => sum + svg.length, 0) / 1024)} KB in total.`);
