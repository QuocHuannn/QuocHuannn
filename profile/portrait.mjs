// Redraws avatar.jpg as a grid of palette indexes in data/portrait.json.
// Run by hand after changing the photo; the daily workflow only reads the result.
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const SIZE = 60;
const at = (path) => new URL(path, import.meta.url);
const { portrait } = JSON.parse(await readFile(at('config.json')));
const { left, top, size } = portrait.crop;

const { data, info } = await sharp(await readFile(at('avatar.jpg')))
  .removeAlpha().raw().toBuffer({ resolveWithObject: true });

const inside = (x, y, polygon) => {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};

// K outline, 0-1 cap, a-d skin, e-h hoodie (dark to light), W eye white, "." background
const classify = (r, g, b) => {
  const light = 0.299 * r + 0.587 * g + 0.114 * b;
  if (light < 26) return 'K';
  if (light > 205 && r - b < 50) return 'W';
  if (r - b > 38) return light < 80 ? 'a' : light < 125 ? 'b' : light < 165 ? 'c' : 'd';
  if (b >= g - 1 && light < 75) return light < 44 ? '0' : '1';
  return light < 62 ? 'e' : light < 84 ? 'f' : light < 104 ? 'g' : 'h';
};

const step = size / SIZE;
const rows = [];
for (let row = 0; row < SIZE; row++) {
  let line = '';
  for (let col = 0; col < SIZE; col++) {
    const cx = left + (col + 0.5) * step;
    const cy = top + (row + 0.5) * step;
    if (portrait.background.some((polygon) => inside(cx, cy, polygon))) { line += '.'; continue; }
    // Every source pixel in the square votes, with outlines counting extra so thin lines survive.
    const votes = {};
    for (let y = Math.floor(cy - step / 2); y < cy + step / 2; y++) {
      for (let x = Math.floor(cx - step / 2); x < cx + step / 2; x++) {
        const i = (y * info.width + x) * info.channels;
        const key = classify(data[i], data[i + 1], data[i + 2]);
        votes[key] = (votes[key] ?? 0) + (key === 'K' ? 1.5 : key === 'W' ? 1.6 : 1);
      }
    }
    line += Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0];
  }
  rows.push(line);
}
await writeFile(at('data/portrait.json'), JSON.stringify(rows, null, 1) + '\n');
console.log(rows.join('\n'));
