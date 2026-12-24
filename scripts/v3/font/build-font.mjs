// Writes Apice as a font file. glyphs.mjs draws the letters; this packs them
// into TrueType tables, compresses those as WOFF, and saves both weights as
// text the game can import, so the lettering never loads late or from elsewhere.
//
//   node scripts/v3/font/build-font.mjs
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, gzipSync } from 'node:zlib';
import { CAP, drawAlphabet } from './glyphs.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** Drawn on a 1000 grid, stored on a 2000 grid so curves keep their shape. */
const SCALE = 2;
const EM = 1000 * SCALE;
// Equal room above and below the capitals, so they centre in a line of text
const ASCENT = CAP + 150;
const DESCENT = 150;

const WEIGHTS = [
  { name: 'Bold', value: 700, stem: 142, level: 124, slant: 136, small: 0.9, side: { upright: 56, round: 26, open: 26, lean: 4 } },
  { name: 'Regular', value: 400, stem: 86, level: 77, slant: 83, small: 0.95, side: { upright: 74, round: 42, open: 36, lean: 12 } },
];

/** Collects big-endian numbers. */
class Bytes {
  constructor() { this.data = []; }
  get length() { return this.data.length; }
  u8(...v) { v.forEach((x) => this.data.push(x & 255)); return this; }
  u16(...v) { v.forEach((x) => this.data.push((x >> 8) & 255, x & 255)); return this; }
  u32(...v) { v.forEach((x) => this.data.push((x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255)); return this; }
  text(s) { return this.u8(...[...s].map((c) => c.charCodeAt(0))); }
  raw(bytes) { for (const b of bytes) this.data.push(b); return this; }
  pad(n = 4) { while (this.data.length % n) this.data.push(0); return this; }
  done() { return Uint8Array.from(this.data); }
}

/** One outline in TrueType form, with the points its curves imply left out. */
function packGlyph(contours) {
  if (contours.length === 0) return { bytes: new Uint8Array(0), box: null, points: 0 };
  const rounded = contours.map((contour) => {
    const points = contour.map(([x, y, on]) => [Math.round(x * SCALE), Math.round(y * SCALE), on])
      .filter((p, i, all) => {
        const q = all[(i + all.length - 1) % all.length];
        return p[0] !== q[0] || p[1] !== q[1];
      });
    return points.filter(([x, y, on], i) => {
      const a = points[(i + points.length - 1) % points.length], b = points[(i + 1) % points.length];
      return !(on && !a[2] && !b[2] && Math.abs((a[0] + b[0]) / 2 - x) <= 1 && Math.abs((a[1] + b[1]) / 2 - y) <= 1);
    });
  });
  const all = rounded.flat();
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const out = new Bytes().u16(rounded.length, ...box);
  let last = -1;
  rounded.forEach((c) => out.u16((last += c.length)));
  out.u16(0);
  const flags = [], dx = new Bytes(), dy = new Bytes();
  let px = 0, py = 0;
  all.forEach(([x, y, on], i) => {
    // The first flag also says the contours overlap, so macOS joins them cleanly
    let flag = (on ? 1 : 0) | (i === 0 ? 0x40 : 0);
    for (const [delta, bytes, short, same] of [[x - px, dx, 2, 16], [y - py, dy, 4, 32]]) {
      if (delta === 0) flag |= same;
      else if (Math.abs(delta) < 256) { flag |= short | (delta > 0 ? same : 0); bytes.u8(Math.abs(delta)); }
      else bytes.u16(delta);
    }
    flags.push(flag);
    px = x; py = y;
  });
  for (let i = 0; i < flags.length;) {
    let run = 1;
    while (i + run < flags.length && flags[i + run] === flags[i] && run < 256) run++;
    if (run > 2) out.u8(flags[i] | 8, run - 1);
    else { out.u8(flags[i]); run = 1; }
    i += run;
  }
  return { bytes: out.raw(dx.done()).raw(dy.done()).pad(2).done(), box, points: all.length };
}

/** The header TrueType puts before binary-searched lists. */
function searchHeader(count, size) {
  const power = 2 ** Math.floor(Math.log2(count));
  return [power * size, Math.log2(power), (count - power) * size];
}

function characterMap(codes) {
  const runs = [];
  for (const [code, glyph] of codes) {
    const run = runs.at(-1);
    if (run && code === run.end + 1 && glyph - code === run.delta) run.end = code;
    else runs.push({ start: code, end: code, delta: glyph - code });
  }
  runs.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const table = new Bytes().u16(4, 16 + runs.length * 8, 0, runs.length * 2, ...searchHeader(runs.length, 2));
  runs.forEach((r) => table.u16(r.end));
  table.u16(0);
  runs.forEach((r) => table.u16(r.start));
  runs.forEach((r) => table.u16(r.delta));
  runs.forEach(() => table.u16(0));
  const header = new Bytes().u16(0, 2).u16(0, 3).u32(20).u16(3, 1).u32(20);
  return header.raw(table.done()).done();
}

function kerningTable(pairs) {
  const sorted = [...pairs].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = new Bytes().u16(0, 1, 0, 14 + sorted.length * 6, 1, sorted.length, ...searchHeader(sorted.length, 6));
  sorted.forEach(([left, right, amount]) => out.u16(left, right, Math.round(amount * SCALE)));
  return out.done();
}

function nameTable(style) {
  const names = [[1, 'Apice'], [2, style], [3, `Apice ${style} 1.0`], [4, `Apice ${style}`], [5, 'Version 1.0'], [6, `Apice-${style}`]];
  const out = new Bytes().u16(0, names.length, 6 + names.length * 12);
  let offset = 0;
  names.forEach(([id, s]) => { out.u16(3, 1, 0x409, id, s.length * 2, offset); offset += s.length * 2; });
  names.forEach(([, s]) => [...s].forEach((c) => out.u16(c.charCodeAt(0))));
  return out.done();
}

function buildTables({ name, value, ...pen }) {
  const { glyphs, kerning } = drawAlphabet(pen);
  // Glyph 0 stands in for anything the font does not have
  const notdef = { chars: '', advance: 500, contours: [
    [[60, 0, true], [60, CAP, true], [440, CAP, true], [440, 0, true]],
    [[110, 50, true], [390, 50, true], [390, CAP - 50, true], [110, CAP - 50, true]],
  ] };
  const all = [notdef, ...glyphs];
  const indexOf = new Map();
  all.forEach((g, i) => [...g.chars].forEach((c) => indexOf.set(c, i)));
  const packed = all.map((g) => packGlyph(g.contours));
  const boxes = packed.filter((p) => p.box);
  const box = [0, 1, 2, 3].map((k) => (k < 2 ? Math.min : Math.max)(...boxes.map((p) => p.box[k])));

  const glyf = new Bytes(), loca = new Bytes();
  packed.forEach((p) => { loca.u16(glyf.length / 2); glyf.raw(p.bytes); });
  loca.u16(glyf.length / 2);
  const hmtx = new Bytes();
  all.forEach((g, i) => hmtx.u16(Math.round(g.advance * SCALE), packed[i].box?.[0] ?? 0));

  const codes = [...indexOf].map(([c, i]) => [c.codePointAt(0), i]).sort((a, b) => a[0] - b[0]);
  const bold = value >= 600;
  const [asc, desc] = [ASCENT * SCALE, DESCENT * SCALE];
  const advances = all.map((g) => Math.round(g.advance * SCALE));
  return {
    'OS/2': new Bytes()
      .u16(4, Math.round(advances.reduce((a, b) => a + b) / advances.length), value, 5, 0)
      .u16(1300, 1300, 0, 280, 1300, 1300, 0, 960, 100, 700, 0)
      .u8(...Array(10).fill(0)).u32(1, 0, 0, 0).text('APEX')
      .u16((bold ? 0x20 : 0x40) | 0x80, codes[0][0], codes.at(-1)[0], asc, -desc, 0, asc, desc)
      .u32(1, 0).u16(CAP * SCALE, CAP * SCALE, 0, 32, 2).done(),
    cmap: characterMap(codes),
    glyf: glyf.done(),
    head: new Bytes().u32(0x10000, 0x10000, 0, 0x5f0f3cf5).u16(3, EM).u32(0, 0xc4000000, 0, 0xc4000000)
      .u16(...box, bold ? 1 : 0, 8, 2, 0, 0).done(),
    hhea: new Bytes().u32(0x10000).u16(asc, -desc, 0, Math.max(...advances), box[0], 0, box[2], 1, 0, 0, 0, 0, 0, 0, 0, all.length).done(),
    hmtx: hmtx.done(),
    kern: kerningTable(kerning.map(([a, b, amount]) => [indexOf.get(a), indexOf.get(b), amount])),
    loca: loca.done(),
    maxp: new Bytes().u32(0x10000).u16(all.length, Math.max(...packed.map((p) => p.points)), Math.max(...all.map((g) => g.contours.length)),
      0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0).done(),
    name: nameTable(name),
    post: new Bytes().u32(0x30000, 0).u16(-200, 100).u32(0, 0, 0, 0, 0).done(),
  };
}

function checksum(bytes) {
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 4) {
    sum = (sum + (((bytes[i] << 24) | ((bytes[i + 1] ?? 0) << 16) | ((bytes[i + 2] ?? 0) << 8) | (bytes[i + 3] ?? 0)) >>> 0)) >>> 0;
  }
  return sum;
}

function packWoff(tables) {
  const tags = Object.keys(tables).sort();
  // The font's own checksum is taken over the uncompressed file
  const directory = new Bytes().u32(0x10000).u16(tags.length, ...searchHeader(tags.length, 16));
  let at = 12 + tags.length * 16;
  let sum = 0;
  for (const tag of tags) {
    const bytes = tables[tag];
    directory.text(tag).u32(checksum(bytes), at, bytes.length);
    at += Math.ceil(bytes.length / 4) * 4;
    sum = (sum + checksum(bytes)) >>> 0;
  }
  const adjust = (0xb1b0afba - ((sum + checksum(directory.done())) >>> 0)) >>> 0;
  const head = tables.head.slice();
  new DataView(head.buffer).setUint32(8, adjust);

  const entries = new Bytes(), body = new Bytes();
  const start = 44 + tags.length * 20;
  for (const tag of tags) {
    const bytes = tag === 'head' ? head : tables[tag];
    const squeezed = deflateSync(bytes, { level: 9 });
    const stored = squeezed.length < bytes.length ? squeezed : bytes;
    entries.text(tag).u32(start + body.length, stored.length, bytes.length, checksum(tables[tag]));
    body.raw(stored).pad();
  }
  return new Bytes().text('wOFF').u32(0x10000, start + body.length).u16(tags.length, 0).u32(at).u16(1, 0).u32(0, 0, 0, 0, 0)
    .raw(entries.done()).raw(body.done()).done();
}

const files = WEIGHTS.map((weight) => ({ ...weight, woff: packWoff(buildTables(weight)) }));
const source = `// Generated by scripts/v3/font/build-font.mjs from scripts/v3/font/glyphs.mjs. Do not edit.
${files.map((f) => `export const APICE_${f.name.toUpperCase()}_WOFF =\n  '${Buffer.from(f.woff).toString('base64')}';`).join('\n')}
`;
writeFileSync(path.join(root, 'src/v3/type/apiceData.ts'), source);
files.forEach((f) => console.log(`Apice ${f.name}: ${f.woff.length} bytes`));
console.log(`apiceData.ts: ${source.length} bytes, ${gzipSync(source, { level: 9 }).length} gzipped`);
